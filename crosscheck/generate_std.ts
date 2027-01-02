// Writes random plane frames as .std files, in random units, styles and load
// directions, and gives the app's answers from reading each file:
//   node --import ./bench/ts.mjs crosscheck/generate_std.ts 500 > cases.jsonl
// `project` is the frame the file was made from, not the one the app read, so
// comparing with it checks the reader as well as the solver.
import '../tests/setup'
import { frameValuesAt, solveFrame, type Frame, type FrameLoad, type FrameSupport } from '../src/solver'
import { readStd } from '../src/std/read'
import { toFrame } from '../src/std/toFrame'

let seed = Number(process.argv[3] ?? 20270102)
const random = (max: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647) * max
const whole = (from: number, to: number) => from + Math.floor(random(to - from + 1))
const chance = (share: number) => random(1) < share
const pick = <T>(list: readonly T[]): T => list[Math.floor(random(list.length))]!
const round = (value: number, places = 3) => Number(value.toFixed(places))

const LENGTHS: [string, number][] = [['METER', 1], ['MMS', 0.001], ['CM', 0.01], ['FEET', 0.3048], ['INCHES', 0.0254], ['MET', 1]]
const FORCES: [string, number][] = [['KN', 1], ['KNS', 1], ['NEWTON', 0.001], ['KIP', 4.4482216152605], ['MTON', 9.80665], ['KG', 0.00980665], ['POU', 0.0044482216152605]]

class Writer {
  lines: string[] = []
  length = 0.3048
  force = 4.4482216152605
  isLower = chance(0.2)
  add(line: string) {
    if (chance(0.06)) this.lines.push('* A comment, which ends like a continued line -')
    this.lines.push(this.isLower ? line.toLowerCase() : line)
  }
  units() {
    const [length, force] = [pick(LENGTHS), pick(FORCES)]
    ;[this.length, this.force] = [length[1], force[1]]
    this.add(chance(0.5) ? `UNIT ${length[0]} ${force[0]}` : `UNIT ${force[0]} ${length[0]}`)
  }
  /** Written with every digit, as what matters here is how it is read. */
  n = (value: number, lengths = 0, forces = 0) => String(Number((value / this.length ** lengths / this.force ** forces).toPrecision(16)))
  /** Data items, several to a line or one each. */
  items(items: string[]) {
    while (items.length > 0) {
      const some = items.splice(0, whole(1, 3))
      this.add(some.join(' ; ') + (chance(0.5) ? ';' : ''))
    }
  }
  /** Numbers as a list, with ranges where there are any, and sometimes continued. */
  list(ids: number[]): string {
    const words: string[] = []
    for (let n = 0; n < ids.length; ) {
      const step = ids[n + 1] === undefined ? 0 : ids[n + 1]! - ids[n]!
      let last = n
      while (step > 0 && ids[last + 1] === ids[last]! + step) last++
      if (last - n >= 2) {
        words.push(`${ids[n]} TO ${ids[last]}${step > 1 || chance(0.2) ? ` BY ${step}` : ''}`)
        n = last + 1
      } else words.push(String(ids[n++]))
    }
    return words.join(words.length > 2 && chance(0.4) ? ' -\n ' : ' ')
  }
}

interface Column { id: number; x: number; y: number; support: FrameSupport | null }

function make(): { project: Frame; text: string } {
  const w = new Writer()
  const [bays, storeys] = [whole(1, 3), whole(1, 3)]
  const lean = chance(0.6) ? 1 : 0
  const step = whole(1, 4)
  const joints: Column[] = []
  for (let level = 0; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) {
      joints.push({
        id: 1 + joints.length * step,
        x: round(i * 5 + lean * random(1.5)),
        y: round(level * 3.5 + lean * random(1)),
        support: level > 0 ? null : pick(['fixed', 'fixed', 'pin', 'roller']),
      })
    }
  }
  if (!joints.some(({ support }) => support === 'fixed')) joints[0]!.support = 'fixed'
  const at = (i: number, level: number) => joints[level * (bays + 1) + i]!
  const members: { id: number; a: Column; b: Column; section: number; releases: [boolean, boolean]; isTruss: boolean }[] = []
  const connect = (a: Column, b: Column, isTruss = false) => {
    const [p, q] = chance(0.5) ? [a, b] : [b, a]
    members.push({ id: members.length * 2 + 1, a: p, b: q, section: whole(0, 2), releases: [!isTruss && chance(0.1), !isTruss && chance(0.1)], isTruss })
  }
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) connect(at(i, level - 1), at(i, level))
    for (let i = 0; i < bays; i++) {
      connect(at(i, level), at(i + 1, level))
      if (chance(0.3)) connect(at(i, level - 1), at(i + 1, level), chance(0.6))
    }
  }
  const sections = [0, 1, 2].map(() => ({ E: pick([200, 205, 30]), A: round(0.004 + random(0.05), 5), I: round(5e-5 + random(9e-4), 7), density: round(20 + random(60), 2), depth: 0, width: 0 }))
  if (chance(0.5)) {
    const [depth, width] = [round(0.3 + random(0.4), 2), round(0.2 + random(0.3), 2)]
    Object.assign(sections[2]!, { depth, width, A: depth * width, I: (width * depth ** 3) / 12 })
  }

  w.add(`STAAD PLANE ${chance(0.5) ? 'RANDOM FRAME; NUMBER ONE' : ''}`)
  if (chance(0.3)) ['START JOB INFORMATION', 'ENGINEER DATE 01-Jan-27', 'END JOB INFORMATION'].forEach((line) => w.add(line))
  if (chance(0.9)) w.units()
  w.add(pick(['JOINT COORDINATES', 'JOINT COORD', 'JOI COO']))
  const z = chance(0.3) ? ' 0' : chance(0.3) ? '' : ` ${w.n(4.2, 1)}`
  w.items(joints.map(({ id, x, y }) => `${id} ${w.n(x, 1)} ${w.n(y, 1)}${z}`))
  w.add(pick(['MEMBER INCIDENCES', 'MEMB INCI']))
  w.items(members.map(({ id, a, b }) => `${id} ${a.id} ${b.id}`))
  if (chance(0.5)) w.units()
  w.add(pick(['MEMBER PROPERTY INDIAN', 'MEMBER PROPERTIES', 'MEMB PROP']))
  const usedBy = (n: number) => members.filter(({ section }) => section === n).map(({ id }) => id)
  sections.forEach(({ A, I, depth, width }, n) => {
    if (usedBy(n).length === 0) return
    const sizes = depth ? `YD ${w.n(depth, 1)} ZD ${w.n(width, 1)}` : `AX ${w.n(A, 2)} ${chance(0.5) ? `IX ${w.n(I, 4)} IY ${w.n(I / 3, 4)} ` : ''}IZ ${w.n(I, 4)}`
    w.add(`${w.list(usedBy(n))} ${pick(['PRIS', 'PRISMATIC'])} ${sizes}`)
  })
  if (chance(0.5)) w.units()
  const byMaterial = chance(0.5)
  if (byMaterial) {
    w.add('DEFINE MATERIAL START')
    sections.forEach(({ E, density }, n) => {
      w.add(`ISOTROPIC MAT${n}`)
      w.add(`E ${w.n(E * 1e6, -2, 1)}`)
      w.add('POISSON 0.3')
      w.add(`DENSITY ${w.n(density, -3, 1)}`)
    })
    w.add('END DEFINE MATERIAL')
  }
  w.add('CONSTANTS')
  sections.forEach(({ E, density }, n) => {
    if (usedBy(n).length === 0) return
    const list = `MEMB ${w.list(usedBy(n))}`
    if (byMaterial) return w.add(`MATERIAL MAT${n} ${list}`)
    w.add(`E ${w.n(E * 1e6, -2, 1)} ${list}`)
    w.add(`DENSITY ${w.n(density, -3, 1)} ${list}`)
  })
  w.add('SUPPORTS')
  for (const type of ['fixed', 'pin', 'roller'] as const) {
    const ids = joints.filter(({ support }) => support === type).map(({ id }) => id)
    const words = { fixed: ['FIXED'], pin: ['PINNED', 'FIXED BUT MX MY MZ', 'FIXED BUT MZ'], roller: ['FIXED BUT FX MZ', 'FIXED BUT FX MX MY MZ'] }[type]
    if (ids.length > 0) w.add(`${w.list(ids)} ${pick(words)}`)
  }
  const released = members.filter(({ releases }) => releases[0] || releases[1])
  if (released.length > 0) {
    w.add('MEMBER RELEASE')
    for (const { id, releases: [start, end] } of released) {
      if (start && end) w.add(`${id} ${pick(['BOTH MZ', 'START MZ END MZ', 'BOTH MY MZ'])}`)
      else w.add(`${id} ${start ? 'START' : 'END'} MZ`)
    }
  }
  const trusses = members.filter(({ isTruss }) => isTruss).map(({ id }) => id)
  if (trusses.length > 0) ['MEMBER TRUSS', w.list(trusses)].forEach((line) => w.add(line))

  const name = (id: number) => `J${id}`
  const write = (): FrameLoad[] => {
    const loads: FrameLoad[] = []
    if (chance(0.5)) {
      const factor = pick([-1, -1.1, -0.9])
      w.add(factor === -1 && chance(0.5) ? 'SELFWEIGHT' : `SELFWEIGHT Y ${factor}`)
      for (const { a, b, section } of members) {
        const { A, density } = sections[section]!
        loads.push({ type: 'uniform', from: name(a.id), to: name(b.id), right: 0, down: -factor * A * density })
      }
    }
    const rigid = joints.filter(({ id }) => members.some(({ a, b, releases, isTruss }) => !isTruss && ((a.id === id && !releases[0]) || (b.id === id && !releases[1]))))
    const onJoints = rigid.filter(() => chance(0.4))
    if (onJoints.length > 0) {
      w.add('JOINT LOAD')
      for (const { id } of onJoints) {
        const [right, down, moment] = [round(random(40) - 20), round(random(60) - 10), round(random(30) - 15)]
        w.add(`${id} FX ${w.n(right, 0, 1)} FY ${w.n(-down, 0, 1)} MZ ${w.n(moment, 1, 1)}`)
        loads.push({ type: 'joint', joint: name(id), right, down, moment })
      }
    }
    const onMembers = members.filter(({ isTruss }) => !isTruss && chance(0.6))
    if (onMembers.length > 0) w.add(pick(['MEMBER LOAD', 'MEMB LOAD']))
    for (const { id, a, b } of onMembers) {
      const ends = { from: name(a.id), to: name(b.id) }
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      // Square to the member, on its upper side. An upright one is turned a quarter anticlockwise.
      const isLeft = Math.cos(angle) < -1e-9
      const normal = angle + (isLeft ? -1 : 1) * (Math.PI / 2)
      const ways: Record<string, [number, number]> = {
        X: [Math.cos(angle), Math.sin(angle)],
        Y: [Math.cos(normal), Math.sin(normal)],
        GX: [1, 0],
        GY: [0, 1],
        PX: [Math.abs(Math.sin(angle)), 0],
        PY: [0, Math.abs(Math.cos(angle))],
      }
      const way = pick(Object.keys(ways))
      const [right, up] = ways[way]!
      const size = round(random(30) - 20)
      const kind = whole(0, 3)
      if (kind === 0) {
        w.add(`${id} UNI ${way} ${w.n(size, -1, 1)}`)
        loads.push({ type: 'uniform', ...ends, right: size * right, down: -size * up })
      } else if (kind === 1) {
        const start = round(random(length * 0.6))
        const end = round(start + 0.2 + random(length - start - 0.2))
        w.add(`${id} UNI ${way} ${w.n(size, -1, 1)} ${w.n(start, 1)} ${w.n(end, 1)}`)
        loads.push({ type: 'part', ...ends, start, end: Math.min(end, length), right: size * right, down: -size * up })
      } else if (kind === 2) {
        const isMiddle = chance(0.2)
        const at = isMiddle ? length / 2 : round(length * (0.05 + random(0.9)))
        const [x, y] = way.startsWith('P') ? ways[`G${way[1]}`]! : [right, up]
        w.add(`${id} CON ${way} ${w.n(size, 0, 1)}${isMiddle ? '' : ` ${w.n(at, 1)}`}`)
        loads.push({ type: 'point', ...ends, at, right: size * x, down: -size * y })
      } else {
        const at = round(length * (0.05 + random(0.9)))
        const isLocal = chance(0.5)
        w.add(`${id} CMOM ${isLocal ? 'Z' : 'GZ'} ${w.n(size, 1, 1)} ${w.n(at, 1)}`)
        loads.push({ type: 'moment', ...ends, at, moment: isLocal && isLeft ? -size : size })
      }
    }
    if (loads.length === 0) {
      w.add(`JOINT LOAD`)
      w.add(`${joints.at(-1)!.id} FY ${w.n(-5, 0, 1)}`)
      loads.push({ type: 'joint', joint: name(joints.at(-1)!.id), right: 0, down: 5, moment: 0 })
    }
    return loads
  }
  const cases = [1, 2].map((n) => {
    w.add(pick([`LOAD ${n} CASE ${n}`, `LOAD ${n} LOADTYPE Dead TITLE CASE ${n}`, `LOAD ${n}`]))
    if (chance(0.3)) w.units()
    return { name: `Case ${n}`, loads: write() }
  })
  const factors = [1.5, round(random(3) - 1, 2)]
  w.add('LOAD COMB 3 BOTH')
  w.add(`1 ${factors[0]} 2 ${factors[1]}`)
  w.add(pick(['PERFORM ANALYSIS', 'PERF ANAL PRINT STATICS CHECK']))
  w.add('PRINT SUPPORT REACTIONS')
  w.add('FINISH')
  const project: Frame = {
    joints: joints.map(({ id, x, y, support }) => ({ name: name(id), x, y, support })),
    members: members.map(({ a, b, section, releases, isTruss }) => ({ from: name(a.id), to: name(b.id), group: `S${section}`, releaseFrom: isTruss || releases[0], releaseTo: isTruss || releases[1] })),
    groups: sections.map(({ E, A, I }, n) => ({ name: `S${n}`, E, A, I })),
    cases,
    combinations: [{ name: 'Both', factors }],
  }
  return { project, text: w.lines.join(chance(0.5) ? '\r\n' : '\n') }
}

/** Places to compare at, kept off the jumps at loads. */
const stations = (length: number, jumps: number[]) =>
  [0.013, 0.137, 0.271, 0.419, 0.547, 0.683, 0.809, 0.937, 0.991].map((share) => {
    let x = share * length
    while (jumps.some((jump) => Math.abs(jump - x) < 1e-3)) x += 0.0021
    return x
  })

const write = (item: object) => process.stdout.write(`${JSON.stringify(item)}\n`)
for (let n = 0; n < Number(process.argv[2] ?? 500); n++) {
  const { project, text } = make()
  const refused = (message: string) => write({ n, kind: 'frame', project, text, problem: { kind: 'invalid', message } })
  const file = readStd(text)
  if (!file.isWhole) {
    refused(JSON.stringify(file.notes.filter(({ kind }) => kind === 'unsupported' || kind === 'mistake')))
    continue
  }
  const { frame, notes } = toFrame(file.model, new Map())
  if (!frame) {
    refused(JSON.stringify(notes))
    continue
  }
  const isCombined = chance(0.5)
  const result = solveFrame(frame, isCombined ? { kind: 'combination', index: 0 } : { kind: 'case', index: 0 })
  // The loads the file was made from, for the same choice.
  const scaled = (loads: FrameLoad[], factor: number) =>
    loads.map((load) => ({
      ...load,
      ...('right' in load && { right: load.right * factor, down: load.down * factor }),
      ...('moment' in load && { moment: load.moment * factor }),
    }))
  const loads = isCombined ? project.cases.flatMap((one, k) => scaled(one.loads, project.combinations[0]!.factors[k]!)) : project.cases[0]!.loads
  if (!result.ok) {
    write({ n, kind: 'frame', project, loads, text, problem: result })
    continue
  }
  write({
    n,
    kind: 'frame',
    project,
    loads,
    text,
    reactions: result.reactions,
    displacements: result.movements,
    members: result.members.map((member) => ({
      start: member.start,
      end: member.end,
      stations: stations(member.length, member.segments.map((s) => s.x0)).map((x) => ({ x, ...frameValuesAt(member, x).right })),
    })),
  })
}
