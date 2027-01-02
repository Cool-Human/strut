// Reads the text of a .std file into the general model. It never skips
// anything silently: every command ends up as read, left out or not supported.
import { BLOCKS, DESIGN, LEFT_OUT, UNSUPPORTED, UNSUPPORTED_BLOCKS, WORDY, type Pattern } from './commands'
import { idIn, is, itemsOf, numberIn, readLines, wordsOf } from './lines'
import {
  NONE,
  type Axis,
  type Direction,
  type Freedoms,
  type StdCase,
  type StdJoint,
  type StdLoad,
  type StdMember,
  type StdModel,
  type StdSection,
  type StdSupport,
  type Triple,
} from './model'
import { changeUnits, DEFAULT_UNITS, type Units } from './units'

export interface Note {
  /**
   * `left out` does not change the answer. `check` may explain a difference.
   * `unsupported` and `mistake` mean the model must not be solved.
   */
  kind: 'read' | 'left out' | 'check' | 'unsupported' | 'mistake'
  line: number
  /** The command, in capitals, or the words at fault. */
  command: string
  text: string
}

export interface StdFile {
  model: StdModel
  /** In the order of the file. */
  notes: Note[]
  /** Nothing in the file is unsupported or mistaken. */
  isWhole: boolean
}

/** Thrown while reading one data item, to note it and carry on with the next. */
class Refused extends Error {
  kind: 'unsupported' | 'mistake'
  constructor(kind: 'unsupported' | 'mistake', message: string) {
    super(message)
    this.kind = kind
  }
}
const mistake = (message: string): never => {
  throw new Refused('mistake', message)
}
const unsupported = (message: string): never => {
  throw new Refused('unsupported', message)
}

const matches = (pattern: Pattern, words: string[]) =>
  pattern.split(' ').every((names, n) => is(words[n], ...names.split('|')))

/** What the data lines after a command mean. */
type Data = (words: string[], line: number) => void

interface Material {
  E: number | null
  density: number | null
}

const CONSTANTS = ['MATERIAL', 'BETA', 'E', 'DENSITY', 'G', 'POISSON', 'ALPHA', 'DAMPING', 'CDAMPING']
const AXES: Axis[] = ['X', 'Y', 'Z']
const FREEDOMS = ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ']
/** No list in a real file is this long, and a slip such as 1 TO 100000000 must not hang. */
const LONGEST = 1e6

export const readStd = (contents: string): StdFile => new Reader().read(contents)

class Reader {
  #notes: Note[] = []
  #units: Units = DEFAULT_UNITS
  #type = ''
  #title = ''
  #joints = new Map<number, StdJoint>()
  #members = new Map<number, StdMember>()
  #materials = new Map<string, Material>()
  #supports = new Map<number, StdSupport>()
  #cases: StdCase[] = []
  #combinations: { id: number; title: string; line: number; terms: string[] }[] = []
  #leavesOutShear = false

  /** The command that data lines belong to. */
  #data: Data | null = null
  #command = ''
  /** A command that still has nothing under it. */
  #empty: { command: string; line: number } | null = null
  #hasUnits = false
  /** The lines of a plane file where joints first have a z, and first have none. */
  #withZ = 0
  #withoutZ = 0
  /** A command that was left out or is not supported, whose data lines are passed over. */
  #skipped: { note: Note; hasWords: boolean; lines: number } | null = null
  /** Inside a block that runs to its own END line. */
  #block: { command: string; line: number; end: Pattern } | null = null
  #isAnalysed = false
  /** Something after the analysis that would matter if it were run again. */
  #changedSince: { command: string; line: number } | null = null
  #isFinished = false

  read(contents: string): StdFile {
    const lines = readLines(contents)
    for (const { at, text } of lines) {
      if (this.#isFinished) {
        this.#note('left out', at, 'After FINISH', 'The file ends at FINISH.')
        break
      }
      this.#readLine(text, at)
    }
    this.#close()
    const last = lines.at(-1)?.at ?? 1
    if (lines.length === 0) this.#note('mistake', 1, 'File', 'The file is empty.')
    else if (!this.#isFinished) {
      this.#note('mistake', last, 'File', 'The file has no FINISH command, so its end may be missing.')
    }
    const model = this.#finish()
    this.#notes.sort((a, b) => a.line - b.line)
    return { model, notes: this.#notes, isWhole: !this.#notes.some(({ kind }) => kind === 'unsupported' || kind === 'mistake') }
  }

  #note(kind: Note['kind'], line: number, command: string, text: string) {
    this.#notes.push({ kind, line, command, text })
  }

  /** Ends a command. One with nothing under it may have lost its data. */
  #close() {
    if (this.#empty) this.#note('mistake', this.#empty.line, this.#empty.command, 'There is nothing under it.')
    this.#empty = null
    // Lines passed over are counted, so that the report never hides any.
    if (this.#skipped && this.#skipped.lines > 0) {
      const { note, lines } = this.#skipped
      note.text += lines === 1 ? ' The line under it was not read.' : ` The ${lines} lines under it were not read.`
    }
    this.#skipped = null
  }

  /** Runs a step, and notes what it refuses instead of stopping the whole file. */
  #try(line: number, command: string, step: () => void) {
    try {
      step()
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      this.#note(error.kind, line, command, error.message)
    }
  }

  #readLine(text: string, line: number) {
    const words = wordsOf(text)
    if (this.#block) {
      // Another block's END means this one's is missing, and what lay between was not read.
      const isLost = is(words[0], 'FINISH') || (is(words[0], 'END') && !matches(this.#block.end, words))
      if (isLost) this.#note('mistake', this.#block.line, this.#block.command, `This block has no ${this.#block.end} line.`)
      if (is(words[0], 'FINISH')) this.#isFinished = true
      if (is(words[0], 'END')) this.#block = null
      return
    }
    if (this.#type === '') {
      if (is(words[0], 'STAAD')) return this.#start(words, line)
      this.#type = '?'
      this.#note('mistake', line, words.slice(0, 2).join(' ').toUpperCase(), 'The file does not start with STAAD PLANE or STAAD SPACE.')
    }
    const isNumbered = idIn(words[0]) !== null || is(words[0], 'ALL') || words[0]!.startsWith('_')
    // The one command that starts with a number is an earthquake load, 1893 LOAD.
    if ((!isNumbered || is(words[1], 'LOAD')) && this.#isCommand(words, line)) return

    if (this.#data && (isNumbered || this.#takesWords)) {
      this.#empty = null
      for (const item of itemsOf(text)) this.#try(line, this.#command, () => this.#data!(item, line))
      return
    }
    if (this.#skipped && (isNumbered || this.#skipped.hasWords)) {
      this.#skipped.lines++
      return
    }
    const command = words.slice(0, 3).join(' ').toUpperCase()
    if (this.#isAnalysed) {
      this.#skip('left out', line, command, 'It comes after the analysis.')
      this.#changedSince ??= { command, line }
      return
    }
    this.#skip('unsupported', line, command, 'The app does not know this, so it may change the answer.')
  }

  /** The data of this command may start with a word instead of a number. */
  #takesWords = false

  #begin(command: string, line: number, data: Data | null, takesWords = false) {
    this.#close()
    this.#command = command
    this.#data = data
    this.#takesWords = takesWords
    this.#note('read', line, command, '')
  }

  #skip(kind: 'left out' | 'unsupported', line: number, command: string, why: string, hasWords = false) {
    this.#close()
    this.#note(kind, line, command, why)
    this.#data = null
    this.#skipped = { note: this.#notes.at(-1)!, hasWords, lines: 0 }
  }

  #start(words: string[], line: number) {
    const type = words[1]
    this.#type = is(type, 'PLANE') ? 'PLANE' : is(type, 'SPACE') ? 'SPACE' : (type ?? '?').toUpperCase()
    this.#title = words.slice(2).join(' ')
    this.#note('read', line, `STAAD ${this.#type}`, '')
  }

  /** Acts on a command line. False if the line is data, or is not known. */
  #isCommand(words: string[], line: number): boolean {
    const is2 = (pattern: Pattern) => matches(pattern, words)
    const model = (command: string, used: number, data: Data, takesWords = false): boolean => {
      if (this.#isAnalysed) {
        this.#skip('unsupported', line, command, 'It changes the model after the analysis.')
        return true
      }
      this.#begin(command, line, data, takesWords)
      this.#empty = { command, line }
      const extra = words.slice(used)
      if (extra.length > 0) this.#note('unsupported', line, command, `The app does not know "${extra.join(' ')}" here.`)
      return true
    }

    if (is2('FINISH')) {
      this.#note('read', line, 'FINISH', '')
      this.#isFinished = true
      return true
    }
    if (is2('UNIT|UNITS')) {
      this.#note('read', line, 'UNIT', '')
      this.#hasUnits = true
      const next = changeUnits(this.#units, words.slice(1))
      if (typeof next === 'string') this.#note('mistake', line, 'UNIT', `"${next}" is not a unit the app knows.`)
      else this.#units = next
      return true
    }
    if (is2('JOINT COORDINATES')) {
      // Neither word moves a joint.
      const plain = words.filter((word, n) => n < 2 || !is(word, 'NOCHECK', 'NOREDUCE', 'BAND'))
      words = plain
      return model('JOINT COORDINATES', 2, (item, at) => this.#joint(item, at))
    }
    if (is2('MEMBER INCIDENCES')) return model('MEMBER INCIDENCES', 2, (item, at) => this.#member(item, at))
    if (is2('MEMBER PROPERTY|PROPERTIES')) {
      // A country only picks the table that named sections are found in.
      return model('MEMBER PROPERTY', words.length, (item) => this.#property(item))
    }
    if (is2('DEFINE MATERIAL')) {
      return model('DEFINE MATERIAL', is(words[2], 'START') ? 3 : 2, this.#materialReader(), true)
    }
    if (is2('END DEFINE') && this.#command === 'DEFINE MATERIAL') {
      this.#data = null
      return true
    }
    if (is2('CONSTANTS|CONSTANT')) return model('CONSTANTS', 1, (item) => this.#constant(item), true)
    if (is2('SUPPORTS') && words.length === 1) return model('SUPPORTS', 1, (item, at) => this.#support(item, at))
    if (is2('MEMBER RELEASES')) return model('MEMBER RELEASE', 2, (item, at) => this.#release(item, at))
    if (is2('MEMBER TRUSS')) return model('MEMBER TRUSS', 2, (item) => this.#truss(item))
    if (is2('SET SHEAR')) {
      this.#note('read', line, 'SET SHEAR', '')
      this.#leavesOutShear = true
      return true
    }
    if (is2('LOAD|LOADING COMBINATION')) return this.#startCombination(words, line)
    if (is2('LOAD|LOADING') && idIn(words[1]) !== null) return this.#startCase(words, line)
    if (is2('SELFWEIGHT')) {
      model('SELFWEIGHT', words.length, () => mistake('SELFWEIGHT takes one line.'))
      this.#empty = null
      if (!this.#isAnalysed) this.#try(line, 'SELFWEIGHT', () => this.#selfweight(words.slice(1), line))
      return true
    }
    if (is2('JOINT LOADS')) return model('JOINT LOAD', 2, (item, at) => this.#jointLoad(item, at))
    if (is2('MEMBER LOADS')) return model('MEMBER LOAD', 2, (item, at) => this.#memberLoad(item, at))
    if (is2('PERFORM')) return this.#analyse(words, line)

    for (const [list, isSafe] of [
      [BLOCKS, true],
      [UNSUPPORTED_BLOCKS, false],
    ] as const) {
      const block = list.find(([start]) => is2(start))
      if (!block) continue
      const [command, end, why] = block
      this.#skip(isSafe ? 'left out' : 'unsupported', line, command, why)
      this.#block = { command, line, end }
      return true
    }
    const ignored = LEFT_OUT.find(([pattern]) => is2(pattern))
    if (ignored) {
      this.#skip('left out', line, nameOf(ignored[0]), ignored[1])
      return true
    }
    const refused = UNSUPPORTED.find(([pattern]) => is2(pattern))
    if (refused) {
      this.#skip('unsupported', line, nameOf(refused[0]), refused[1], is(words[0], ...WORDY))
      return true
    }
    if (is(words[0], 'DEFINE')) {
      this.#skip('unsupported', line, words.slice(0, 3).join(' ').toUpperCase(), 'The app does not read this definition.', true)
      return true
    }
    const design = DESIGN.find((pattern) => is2(pattern))
    if (design) {
      const command = nameOf(design)
      // Its settings start with words. Before the analysis, such a line could be anything.
      this.#skip('left out', line, command, 'It is design, which uses the results.', this.#isAnalysed)
      if (is(words[0], 'SELECT')) this.#changedSince ??= { command, line }
      return true
    }
    return false
  }

  #analyse(words: string[], line: number): boolean {
    const command = words.slice(0, 3).join(' ').toUpperCase()
    if (!is(words[1], 'ANALYSIS')) {
      this.#skip('unsupported', line, command, 'Only PERFORM ANALYSIS is supported.')
      return true
    }
    this.#begin('PERFORM ANALYSIS', line, null)
    if (this.#isAnalysed && this.#changedSince) {
      const { command: changed, line: where } = this.#changedSince
      this.#note('unsupported', line, 'PERFORM ANALYSIS', `It runs the analysis again after ${changed} on line ${where}.`)
    }
    this.#isAnalysed = true
    return true
  }

  // --- Lists ---

  /**
   * The numbers at the start of some words, and the words after them. Numbers
   * in a range that do not exist are passed over, but one written out must.
   */
  #list(words: string[], known: Map<number, unknown>, what: 'joint' | 'member'): { ids: number[]; rest: string[] } {
    if (is(words[0], 'ALL')) return { ids: [...known.keys()], rest: words.slice(1) }
    const ids: number[] = []
    const missing: number[] = []
    let n = 0
    for (let first = idIn(words[0]); first !== null; first = idIn(words[n])) {
      n++
      if (!is(words[n], 'TO')) {
        if (known.has(first)) ids.push(first)
        else missing.push(first)
        continue
      }
      const last = idIn(words[n + 1]) ?? mistake(`"${words.slice(0, n + 2).join(' ')}" does not say where the range ends.`)
      n += 2
      let step = 1
      if (is(words[n], 'BY')) {
        step = idIn(words[n + 1]) ?? mistake('BY needs a whole number after it.')
        n += 2
      }
      if (last < first) mistake(`The range ${first} TO ${last} runs backwards.`)
      if ((last - first) / step > LONGEST) mistake(`The range ${first} TO ${last} is too long.`)
      const before = ids.length
      for (let id = first; id <= last; id += step) if (known.has(id)) ids.push(id)
      if (ids.length === before) mistake(`There is no ${what} from ${first} to ${last}.`)
    }
    if (missing.length > 0) mistake(`There is no ${what} ${missing.slice(0, 4).join(', ')}.`)
    if (n === 0) {
      if (words[0]?.startsWith('_')) unsupported('Lists by group name are not supported.')
      mistake(`"${words.slice(0, 3).join(' ')}" does not start with a ${what} number.`)
    }
    return { ids: [...new Set(ids)], rest: words.slice(n) }
  }

  #number(word: string | undefined, what: string): number {
    return numberIn(word) ?? mistake(word === undefined ? `${what} is missing.` : `"${word}" is not a number for ${what}.`)
  }

  // --- Geometry ---

  #joint(words: string[], line: number) {
    const isFlat = this.#type === 'PLANE'
    if (words.length === 4) this.#withZ ||= line
    if (words.length === 3 && isFlat) {
      this.#withoutZ ||= line
      words = [...words, '0']
    }
    if (![4, 8, 9].includes(words.length)) {
      mistake(`"${words.join(' ')}" should be a joint number with x, y and z, or two such joints and a step.`)
    }
    const place = (from: number): [number, Triple] => {
      const id = idIn(words[from]) ?? mistake(`"${words[from]}" is not a joint number.`)
      const at = [1, 2, 3].map((n) => this.#number(words[from + n], `joint ${id}`) * this.#units.length)
      return [id, at as Triple]
    }
    const [first, a] = place(0)
    if (words.length === 4) return this.#addJoint(first, a)

    const [last, b] = place(4)
    const step = words.length === 9 ? (idIn(words[8]) ?? mistake(`"${words[8]}" is not a step.`)) : 1
    const count = (last - first) / step
    if (!(count >= 1 && Number.isInteger(count))) mistake(`Joints ${first} to ${last} cannot be reached in steps of ${step}.`)
    if (count > LONGEST) mistake(`Joints ${first} to ${last} are too many.`)
    for (let n = 0; n <= count; n++) {
      // The ends exactly as written, without rounding.
      const at = n === 0 ? a : n === count ? b : (a.map((from, k) => from + ((b[k]! - from) * n) / count) as Triple)
      this.#addJoint(first + n * step, at)
    }
  }

  #addJoint(id: number, at: Triple) {
    if (this.#joints.has(id)) mistake(`Joint ${id} is given twice.`)
    this.#joints.set(id, { id, at })
  }

  #member(words: string[], line: number) {
    if (words.length < 3 || words.length > 6) {
      mistake(`"${words.join(' ')}" should be a member number and its two joints.`)
    }
    const [id, start, end, last = id, step = 1, jointStep = 1] = words.map(
      (word) => idIn(word) ?? mistake(`"${word}" is not a whole number.`),
    ) as [number, number, number, number?, number?, number?]
    const count = (last - id) / step
    if (!(count >= 0 && Number.isInteger(count))) mistake(`Members ${id} to ${last} cannot be reached in steps of ${step}.`)
    if (count > LONGEST) mistake(`Members ${id} to ${last} are too many.`)
    for (let n = 0; n <= count; n++) {
      const member = id + n * step
      if (this.#members.has(member)) mistake(`Member ${member} is given twice.`)
      this.#members.set(member, {
        id: member,
        start: start + n * jointStep,
        end: end + n * jointStep,
        line,
        section: null,
        E: null,
        density: null,
        releaseStart: NONE,
        releaseEnd: NONE,
        releaseLine: 0,
        isTruss: false,
      })
    }
  }

  #change(ids: number[], changes: Partial<StdMember>) {
    for (const id of ids) Object.assign(this.#members.get(id)!, changes)
  }

  // --- Sections and materials ---

  #property(words: string[]) {
    const { ids, rest } = this.#list(words, this.#members, 'member')
    const [kind, ...details] = rest
    if (is(kind, 'PRISMATIC')) return this.#change(ids, { section: this.#prismatic(details) })
    if (is(kind, 'TABLE')) {
      if (details.length < 2) mistake('The section has no name.')
      return this.#change(ids, { section: { kind: 'named', name: this.#nameOf(details) } })
    }
    if (is(kind, 'UPTABLE')) return this.#change(ids, { section: { kind: 'named', name: this.#nameOf(rest) } })
    unsupported(kind === undefined ? 'The section is missing.' : `Sections given by ${kind.toUpperCase()} are not supported.`)
  }

  /** The words of a named section. Sizes such as a gap mean nothing without their unit. */
  #nameOf(words: string[]): string {
    const name = words.join(' ').toUpperCase()
    return words.slice(2).some((word) => numberIn(word) !== null) ? `${name} (in units of ${this.#units.length} m)` : name
  }

  #prismatic(words: string[]): StdSection {
    const given = new Map<string, number>()
    const powers: Record<string, number> = { AX: 2, AY: 2, AZ: 2, IX: 4, IY: 4, IZ: 4, YD: 1, ZD: 1, YB: 1, ZB: 1 }
    for (let n = 0; n < words.length; n += 2) {
      const key = words[n]!.toUpperCase()
      const power = powers[key]
      if (power === undefined) return unsupported(`PRISMATIC with ${key} is not supported.`)
      const value = this.#number(words[n + 1], key)
      if (value < 0) mistake(`${key} is less than zero.`)
      given.set(key, value * this.#units.length ** power)
    }
    // Zero is the same as leaving a size out.
    const size = (key: string) => given.get(key) || null
    const [AX, IY, IZ, YD, ZD] = ['AX', 'IY', 'IZ', 'YD', 'ZD'].map(size) as (number | null)[]
    if ((size('YB') || size('ZB')) && !(AX && IZ)) {
      unsupported('T and trapezium shapes need AX and IZ as well.')
    }
    let computed: { A: number | null; Iy: number | null; Iz: number | null } = { A: null, Iy: null, Iz: null }
    if (YD && ZD && !size('YB') && !size('ZB')) {
      computed = { A: YD * ZD, Iy: (YD * ZD ** 3) / 12, Iz: (ZD * YD ** 3) / 12 }
    } else if (YD && !ZD && !AX && !IZ) {
      const I = (Math.PI * YD ** 4) / 64
      computed = { A: (Math.PI * YD ** 2) / 4, Iy: I, Iz: I }
    }
    return {
      kind: 'sizes',
      A: AX ?? computed.A,
      Iy: IY ?? computed.Iy,
      Iz: IZ ?? computed.Iz,
      hasShearArea: Boolean(size('AY') || YD),
    }
  }

  /** E and density in the units of the file. Null for constants that change nothing here. */
  #constantValue(key: string, word: string | undefined): Partial<Material> | null {
    const { length, force } = this.#units
    if (is(key, 'E')) {
      const E = this.#number(word, 'E') * (force / length ** 2)
      if (!(E > 0)) mistake('E must be greater than zero.')
      return { E }
    }
    if (is(key, 'DENSITY')) return { density: this.#number(word, 'DENSITY') * (force / length ** 3) }
    if (is(key, 'G', 'POISSON', 'ALPHA', 'DAMPING', 'CDAMPING')) {
      this.#number(word, key.toUpperCase())
      return null
    }
    return unsupported(`${key.toUpperCase()} is not supported.`)
  }

  #materialReader(): Data {
    let material: Material | null = null
    return (words) => {
      const [key, value] = words as [string, string?]
      if (is(key, 'ISOTROPIC')) {
        const name = value?.toUpperCase() ?? mistake('The material has no name.')
        this.#materials.set(name, (material = { E: null, density: null }))
        return
      }
      if (is(key, 'ORTHOTROPIC')) unsupported('Only isotropic materials are supported.')
      // Strength and type are for design.
      if (is(key, 'TYPE', 'STRENGTH')) return
      const current = material ?? mistake(`${key.toUpperCase()} comes before the name of its material.`)
      Object.assign(current, this.#constantValue(key, value))
    }
  }

  #constant(words: string[]) {
    const [key, value, ...rest] = words as [string, string?, ...string[]]
    if (!is(key, ...CONSTANTS)) unsupported(`The app does not know ${key.toUpperCase()}, so it may change the answer.`)
    const list = is(rest[0], 'MEMBERS', 'BEAMS', 'LIST') ? rest.slice(1) : rest
    const { ids, rest: extra } = this.#list(list.length === 0 ? ['ALL'] : list, this.#members, 'member')
    if (extra.length > 0) mistake(`"${extra.join(' ')}" was not expected.`)
    if (is(key, 'MATERIAL')) {
      const name = value?.toUpperCase() ?? mistake('The material has no name.')
      const material = this.#materials.get(name) ?? unsupported(`Material ${name} is not defined in the file.`)
      return this.#change(ids, { ...material })
    }
    if (is(key, 'BETA')) {
      const angle = numberIn(value) ?? unsupported(`BETA ${value ?? ''} is not supported.`)
      if (angle !== 0) unsupported('Rotated members come in version 0.4.')
      return
    }
    if (numberIn(value) === null && /^[A-Z]/i.test(value ?? '')) {
      unsupported(`${value!.toUpperCase()} stands for a built-in value. Give ${key.toUpperCase()} as a number.`)
    }
    const changes = this.#constantValue(key, value)
    if (changes) this.#change(ids, changes)
  }

  // --- Supports and releases ---

  #support(words: string[], line: number) {
    const { ids, rest } = this.#list(words, this.#joints, 'joint')
    const [kind, but, ...freed] = rest
    let held: Freedoms
    if (is(kind, 'PINNED')) held = [true, true, true, false, false, false]
    else if (is(kind, 'FIXED')) held = [true, true, true, true, true, true]
    else return unsupported(kind === undefined ? 'The support has no type.' : `${kind.toUpperCase()} supports are not supported.`)
    if (but !== undefined) {
      if (!is(but, 'BUT') || !is(kind, 'FIXED')) mistake(`"${but}" was not expected.`)
      if (freed.length === 0) mistake('FIXED BUT does not say what is free.')
      for (const word of freed) {
        const part = FREEDOMS.indexOf(word.toUpperCase())
        if (part < 0) unsupported(/^K/i.test(word) ? 'Spring supports come in version 0.4.' : `"${word}" is not a direction.`)
        held[part] = false
      }
    }
    for (const joint of ids) this.#supports.set(joint, { joint, line, held })
  }

  #release(words: string[], line: number) {
    const { ids, rest } = this.#list(words, this.#members, 'member')
    if (rest.length === 0) mistake('The release does not say which end.')
    const [START, END] = ['releaseStart', 'releaseEnd'] as const
    let ends: ('releaseStart' | 'releaseEnd')[] = []
    const freed = { releaseStart: [...NONE] as Freedoms, releaseEnd: [...NONE] as Freedoms }
    let count = 0
    for (const word of rest) {
      const next = is(word, 'START') ? [START] : is(word, 'END') ? [END] : is(word, 'BOTH') ? [START, END] : null
      if (next) {
        if (ends.length > 0 && count === 0) mistake('The release does not say what is free.')
        ends = next
        count = 0
        continue
      }
      const part = FREEDOMS.indexOf(word.toUpperCase())
      if (part < 0) unsupported(`Only whole releases are supported, not "${word}".`)
      if (ends.length === 0) mistake('The release does not say which end.')
      for (const end of ends) freed[end][part] = true
      count++
    }
    if (count === 0) mistake('The release does not say what is free.')
    for (const id of ids) {
      const member = this.#members.get(id)!
      member.releaseLine = line
      for (const end of ['releaseStart', 'releaseEnd'] as const) {
        member[end] = member[end].map((was, n) => was || freed[end][n]!) as Freedoms
      }
    }
  }

  #truss(words: string[]) {
    const { ids, rest } = this.#list(words, this.#members, 'member')
    if (rest.length > 0) unsupported(`"${rest.join(' ')}" is not supported for truss members.`)
    this.#change(ids, { isTruss: true })
  }

  // --- Loads ---

  #startCase(words: string[], line: number): boolean {
    if (this.#isAnalysed) {
      this.#skip('unsupported', line, 'LOAD', 'It adds loads after the analysis.')
      return true
    }
    const id = idIn(words[1])!
    this.#begin('LOAD', line, null)
    if (this.#isTaken(id)) this.#note('mistake', line, 'LOAD', `Load ${id} is given twice.`)
    const at = words.findIndex((word, n) => n > 1 && is(word, 'TITLE'))
    const title = is(words[2], 'LOADTYPE') ? (at < 0 ? words.slice(3) : words.slice(at + 1)) : words.slice(at === 2 ? 3 : 2)
    this.#cases.push({ id, title: title.join(' '), line, loads: [] })
    return true
  }

  #isTaken = (id: number) => this.#cases.some((one) => one.id === id) || this.#combinations.some((one) => one.id === id)

  #add(load: StdLoad) {
    const current = this.#cases.at(-1) ?? mistake('This load comes before any LOAD command.')
    current.loads.push(load)
  }

  #selfweight(words: string[], line: number) {
    let [axis, factor]: [Axis, number] = ['Y', -1]
    let rest = words
    if (rest.length > 0 && !is(rest[0], 'LIST', 'ALL')) {
      axis = this.#axis(rest[0]!)
      factor = this.#number(rest[1], 'the SELFWEIGHT factor')
      rest = rest.slice(2)
    }
    const list = is(rest[0], 'LIST') ? rest.slice(1) : rest
    const { ids, rest: extra } = this.#list(list.length === 0 ? ['ALL'] : list, this.#members, 'member')
    if (extra.length > 0) mistake(`"${extra.join(' ')}" was not expected.`)
    this.#add({ type: 'selfweight', line, axis, factor, members: ids })
  }

  #axis(word: string): Axis {
    const axis = word.toUpperCase() as Axis
    return AXES.includes(axis) ? axis : mistake(`"${word}" is not X, Y or Z.`)
  }

  #jointLoad(words: string[], line: number) {
    const { ids, rest } = this.#list(words, this.#joints, 'joint')
    if (rest.length === 0) mistake('The load has no size.')
    const size = [0, 0, 0, 0, 0, 0]
    for (let n = 0; n < rest.length; n += 2) {
      const part = FREEDOMS.indexOf(rest[n]!.toUpperCase())
      if (part < 0) mistake(`"${rest[n]}" is not a direction such as FX or MZ.`)
      const unit = this.#units.force * (part < 3 ? 1 : this.#units.length)
      size[part]! += this.#number(rest[n + 1], rest[n]!.toUpperCase()) * unit
    }
    for (const joint of ids) {
      this.#add({ type: 'joint', line, joint, force: size.slice(0, 3) as Triple, moment: size.slice(3) as Triple })
    }
  }

  #memberLoad(words: string[], line: number) {
    const { ids, rest } = this.#list(words, this.#members, 'member')
    const [kind, way, size, ...places] = rest
    const type = is(kind, 'UNIFORM') ? 'uniform' : is(kind, 'CONCENTRATED') ? 'point' : is(kind, 'CMOMENT') ? 'moment' : null
    if (!type) return unsupported(kind === undefined ? 'The load has no type.' : `${kind.toUpperCase()} loads are not supported.`)
    const direction = this.#direction(way)
    if (type === 'moment' && direction.frame === 'projected') mistake('A moment cannot act along a projected length.')
    const { length, force } = this.#units
    const value = this.#number(size, 'the load') * (type === 'uniform' ? force / length : type === 'point' ? force : force * length)
    const distances = places.map((word) => this.#number(word, 'a distance') * length)
    const most = type === 'uniform' ? 3 : 2
    if (distances.length > most) mistake(`"${places.slice(most).join(' ')}" was not expected.`)
    if (distances.length === most && distances.pop() !== 0) unsupported('Loads beside the middle of the member twist it.')
    if (distances.some((distance) => distance < 0)) mistake('A distance is less than zero.')

    if (type !== 'uniform') {
      for (const member of ids) this.#add({ type, line, member, direction, size: value, at: distances[0] ?? null })
      return
    }
    const [from, to] = distances
    if (from !== undefined && to === undefined) mistake('The load has a start but no end.')
    if (from !== undefined && !(to! > from)) mistake('The load ends where it starts, or before.')
    for (const member of ids) this.#add({ type, line, member, direction, size: value, from: from ?? null, to: to ?? null })
  }

  #direction(word: string | undefined): Direction {
    const [, frame, axis] = /^([GP]?)([XYZ])$/i.exec(word ?? '') ?? mistake(`"${word ?? ''}" is not a direction such as Y, GY or PY.`)
    return {
      axis: axis!.toUpperCase() as Axis,
      frame: frame === '' ? 'local' : frame!.toUpperCase() === 'G' ? 'global' : 'projected',
    }
  }

  #startCombination(words: string[], line: number): boolean {
    if (this.#isAnalysed) {
      // A sum of cases already solved, but the app would not have it.
      this.#skip('unsupported', line, 'LOAD COMBINATION', 'It comes after the analysis.')
      return true
    }
    const id = idIn(words[2])
    if (id === null) {
      this.#skip('unsupported', line, 'LOAD COMBINATION', `Only sums with factors are supported, not "${words[2] ?? ''}".`)
      return true
    }
    if (this.#isTaken(id)) this.#note('mistake', line, 'LOAD COMBINATION', `Load ${id} is given twice.`)
    const combination = { id, title: words.slice(3).join(' '), line, terms: [] as string[] }
    this.#combinations.push(combination)
    this.#begin('LOAD COMBINATION', line, (item) => void combination.terms.push(...item))
    return true
  }

  /** Multiplies out combinations of combinations. */
  #resolve(): StdModel['combinations'] {
    const done = new Map<number, Map<number, number>>(this.#cases.map(({ id }) => [id, new Map([[id, 1]])]))
    return this.#combinations.map(({ id, title, line, terms }) => {
      const sum = new Map<number, number>()
      this.#try(line, 'LOAD COMBINATION', () => {
        if (terms.length === 0) mistake(`Combination ${id} is empty.`)
        if (terms.length % 2 === 1) mistake(`Combination ${id} needs a factor after each load number.`)
        for (let n = 0; n < terms.length; n += 2) {
          const load = idIn(terms[n]) ?? mistake(`"${terms[n]}" in combination ${id} is not a load number.`)
          const factor = this.#number(terms[n + 1], `a factor in combination ${id}`)
          const parts = done.get(load) ?? mistake(`Combination ${id} uses load ${load}, which does not come before it.`)
          for (const [of, share] of parts) sum.set(of, (sum.get(of) ?? 0) + factor * share)
        }
      })
      if (!done.has(id)) done.set(id, sum)
      return { id, title, parts: [...sum].map(([of, factor]) => ({ case: of, factor })) }
    })
  }

  // --- Checks on the whole model ---

  #finish(): StdModel {
    const members = [...this.#members.values()]
    const combinations = this.#resolve()
    if (!this.#hasUnits && this.#joints.size > 0) {
      this.#note('check', 1, 'UNIT', 'The file has no UNIT command, so it was read in feet and kips.')
    }
    if (this.#withZ && this.#withoutZ) {
      this.#note('check', this.#withoutZ, 'JOINT COORDINATES', `Some joints have no z, but those on line ${this.#withZ} do. Check that no number is missing.`)
    }
    if (this.#joints.size > 0 && this.#cases.length === 0) this.#note('check', 1, 'LOAD', 'The file has no load cases.')
    for (const { id, loads, line } of this.#cases) {
      if (loads.length === 0) this.#note('check', line, 'LOAD', `Load ${id} has no loads in it.`)
    }
    const missing = (wrong: (member: StdMember) => boolean, text: string) => {
      const found = members.filter(wrong)
      if (found.length > 0) this.#note('mistake', found[0]!.line, 'MEMBER INCIDENCES', `${nameAll(found.map(({ id }) => id))} ${text}`)
    }
    const isLoose = ({ start, end }: StdMember) => !this.#joints.has(start) || !this.#joints.has(end)
    missing(isLoose, 'starts or ends at a joint that is not in the file.')
    missing(({ start, end }) => start === end, 'starts and ends at the same joint.')
    missing(({ section }) => section === null, 'has no MEMBER PROPERTY.')
    missing(({ section }) => section?.kind === 'sizes' && section.A === null, 'has no area. Give AX.')
    missing(({ section, isTruss }) => section?.kind === 'sizes' && section.Iz === null && !isTruss, 'has no IZ.')
    missing(({ E }) => E === null, 'has no E.')
    const weighed = new Set(this.#cases.flatMap(({ loads }) => loads.flatMap((load) => (load.type === 'selfweight' ? load.members : []))))
    missing(({ id, density }) => density === null && weighed.has(id), 'has no DENSITY, which SELFWEIGHT needs.')
    return {
      type: this.#type,
      title: this.#title,
      joints: [...this.#joints.values()],
      members,
      supports: [...this.#supports.values()],
      cases: this.#cases,
      combinations,
      leavesOutShear: this.#leavesOutShear,
    }
  }
}

const nameOf = (pattern: Pattern) => pattern.replace(/\|\w+/g, '')

/** "Member 3", "Members 3 and 5" or "Members 3, 5, 6 and 12 others: each". */
function nameAll(ids: number[]): string {
  if (ids.length === 1) return `Member ${ids[0]}`
  const shown = ids.slice(0, 3)
  const more = ids.length - shown.length
  const names = more > 0 ? `${shown.join(', ')} and ${more} more` : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
  return `Each of members ${names}`
}
