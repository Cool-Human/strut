// Turns a PLANE model into a frame the app can solve and show.
import type { Frame, FrameBar, FrameJoint, FrameLoad, FrameSupport, MemberGroup } from '../solver'
import type { StdLoad, StdMember, StdModel } from './model'
import type { Note } from './read'

/** Of a section from a table, as typed by the person who opened the file. */
export interface Sizes {
  /** m² */
  A: number
  /** m⁴ */
  I: number
}

/** The sections whose sizes are not in the file, in the order they come. */
export const sectionsToAsk = ({ members }: StdModel): string[] => [
  ...new Set(members.flatMap(({ section }) => (section?.kind === 'named' ? [section.name] : []))),
]

export const jointName = (id: number) => `J${id}`
export const memberName = (id: number) => `M${id}`

/** Kept clear of an end or of each other, metres. */
const CLOSE = 1e-9
/** For a truss member with no I: stiff enough that its own sag is nothing. */
const TRUSS_I = 1e-2

/** A member's own axes in the plane, and whether its z points out of it. */
interface Axes {
  length: number
  x: [number, number]
  y: [number, number]
  z: 1 | -1
}

/**
 * Local x runs from the start to the end. Local y points up, whichever way the
 * member was drawn. For a vertical member local z points out of the plane, as
 * global Z does, and y follows from that.
 */
export function axesOf([x1, y1]: readonly number[], [x2, y2]: readonly number[]): Axes {
  const length = Math.hypot(x2! - x1!, y2! - y1!)
  const c = (x2! - x1!) / length
  const s = (y2! - y1!) / length
  const isVertical = Math.abs(c) < 1e-6
  return c > 0 || isVertical ? { length, x: [c, s], y: [-s, c], z: 1 } : { length, x: [c, s], y: [s, -c], z: -1 }
}

/**
 * The frame, and what was noted on the way. There is no frame if any note is
 * unsupported or a mistake. `sizes` has an entry for each section asked for.
 */
export function toFrame(model: StdModel, sizes: ReadonlyMap<string, Sizes>): { frame: Frame | null; notes: Note[] } {
  const notes: Note[] = []
  const note = (kind: Note['kind'], line: number, command: string, text: string) => notes.push({ kind, line, command, text })

  const used = new Set(model.members.flatMap(({ start, end }) => [start, end]))
  const places = new Map(model.joints.map(({ id, at }) => [id, at]))
  const depths = model.joints.filter(({ id }) => used.has(id)).map(({ at }) => at[2])
  if (depths.some((z) => Math.abs(z - depths[0]!) > 1e-6)) {
    note('unsupported', 1, 'JOINT COORDINATES', 'The joints of a PLANE file must all have the same z.')
  }

  const loose = model.joints.filter(({ id }) => !used.has(id)).map(({ id }) => id)
  if (loose.length > 0) {
    const [are, they] = loose.length === 1 ? ['Joint', 'joins no member, so it was'] : ['Joints', 'join no members, so they were']
    const more = loose.length > 5 ? ` and ${loose.length - 5} more` : ''
    note('check', 1, 'JOINT COORDINATES', `${are} ${loose.slice(0, 5).join(', ')}${more} ${they} left out.`)
  }

  const supports = new Map<number, FrameSupport>()
  for (const { joint, line, held } of model.supports) {
    const [right, up, , , , turn] = held
    if (right && up) supports.set(joint, turn ? 'fixed' : 'pin')
    else if (up && !turn) supports.set(joint, 'roller')
    else if (right || up || turn) {
      note('unsupported', line, 'SUPPORTS', `Joint ${joint} is held in a way the app does not have. It has to be fixed, pinned, or held up and free to slide and turn.`)
    }
  }
  const joints = model.joints
    .filter(({ id }) => used.has(id))
    .map(({ id, at }): FrameJoint => ({ name: jointName(id), x: at[0], y: at[1], support: supports.get(id) ?? null }))

  const { groups, groupOf } = groupMembers(model, sizes)
  const pairs = new Map<string, number>()
  const bars = model.members.map((member): FrameBar => {
    const { id, start, end, line, releaseStart, releaseEnd, releaseLine, isTruss } = member
    const pair = [start, end].sort((a, b) => a - b).join(' ')
    if (pairs.has(pair)) {
      note('unsupported', line, 'MEMBER INCIDENCES', `Members ${pairs.get(pair)} and ${id} join the same two joints.`)
    }
    pairs.set(pair, id)
    // Out of the plane there is nothing to release.
    if ([releaseStart, releaseEnd].some(([along, across]) => along || across)) {
      note('unsupported', releaseLine, 'MEMBER RELEASE', `Member ${id} is released in FX or FY. Only MZ is supported.`)
    }
    return {
      from: jointName(start),
      to: jointName(end),
      group: groupOf(member),
      releaseFrom: isTruss || releaseStart[5],
      releaseTo: isTruss || releaseEnd[5],
      name: memberName(id),
    }
  })

  const members = new Map(model.members.map((member) => [member.id, member]))
  const loader = new Loader(members, places, used, (member) => groups.find(({ name }) => name === groupOf(member))!.A, note)
  const cases = model.cases.map(({ id, title, loads }) => ({
    name: title ? `${id} ${title}` : `Load ${id}`,
    loads: loader.read(loads),
  }))
  const indexOf = new Map(model.cases.map(({ id }, n) => [id, n]))
  const combinations = model.combinations.map(({ id, title, parts }) => {
    const factors = model.cases.map(() => 0)
    for (const part of parts) factors[indexOf.get(part.case)!] = part.factor
    return { name: title ? `${id} ${title}` : `Combination ${id}`, factors }
  })

  noteDifferences(model, note)
  if (joints.length === 0) note('mistake', 1, 'MEMBER INCIDENCES', 'There are no members.')
  const isWhole = !notes.some(({ kind }) => kind === 'unsupported' || kind === 'mistake')
  const frame = { joints, members: bars, groups, cases: cases.length > 0 ? cases : [{ name: 'No loads', loads: [] }], combinations }
  return { frame: isWhole ? frame : null, notes: notes.sort((a, b) => a.line - b.line) }
}

type Noter = (kind: Note['kind'], line: number, command: string, text: string) => void

/** One group for each section and E. */
function groupMembers({ members }: StdModel, sizes: ReadonlyMap<string, Sizes>) {
  const byKey = new Map<string, MemberGroup>()
  const keyOf = ({ section, E, isTruss }: StdMember) =>
    section?.kind === 'named' ? `${section.name}\n${E}` : `${section?.A} ${section?.Iz ?? (isTruss ? TRUSS_I : null)}\n${E}`
  const names = new Set<string>()
  const unique = (wanted: string) => {
    let name = wanted
    for (let n = 2; names.has(name); n++) name = `${wanted} (${n})`
    names.add(name)
    return name
  }
  let count = 0
  for (const member of members) {
    const key = keyOf(member)
    if (byKey.has(key)) continue
    const { section } = member
    const asked = section?.kind === 'named' ? sizes.get(section.name) : undefined
    const given = section?.kind === 'sizes' ? section : null
    byKey.set(key, {
      name: unique(section?.kind === 'named' ? section.name : `Section ${++count}`),
      // kN/m² to GPa
      E: (member.E ?? NaN) / 1e6,
      A: asked?.A ?? given?.A ?? NaN,
      I: asked?.I ?? given?.Iz ?? (member.isTruss ? TRUSS_I : NaN),
    })
  }
  return { groups: [...byKey.values()], groupOf: (member: StdMember) => byKey.get(keyOf(member))!.name }
}

/** Turns the loads of a case into the app's own: right, down and anticlockwise. */
class Loader {
  #members: Map<number, StdMember>
  #places: Map<number, readonly number[]>
  #used: Set<number>
  #areaOf: (member: StdMember) => number
  #note: Noter
  constructor(
    members: Map<number, StdMember>,
    places: Map<number, readonly number[]>,
    used: Set<number>,
    areaOf: (member: StdMember) => number,
    note: Noter,
  ) {
    this.#members = members
    this.#places = places
    this.#used = used
    this.#areaOf = areaOf
    this.#note = note
  }

  read(loads: StdLoad[]): FrameLoad[] {
    const found: FrameLoad[] = []
    // A member has one uniform load over its whole length in the app, so they are added.
    const whole = new Map<number, [right: number, up: number]>()
    const spread = (member: number, right: number, up: number) => {
      const sum = whole.get(member)
      if (sum) {
        sum[0] += right
        sum[1] += up
      } else whole.set(member, [right, up])
    }
    for (const load of loads) {
      if (load.type === 'selfweight') this.#weigh(load, spread)
      else if (load.type === 'joint') found.push(...this.#atJoint(load))
      else found.push(...this.#onMember(load, spread))
    }
    const uniform = [...whole].flatMap(([id, [right, up]]): FrameLoad[] =>
      right === 0 && up === 0 ? [] : [{ type: 'uniform', ...this.#ends(id), right, down: minus(up) }],
    )
    return [...uniform, ...found]
  }

  #ends(id: number) {
    const { start, end } = this.#members.get(id)!
    return { from: jointName(start), to: jointName(end) }
  }

  #outOfPlane(line: number, command: string) {
    this.#note('unsupported', line, command, 'This load acts out of the plane of the frame.')
  }

  #weigh({ axis, factor, members, line }: Extract<StdLoad, { type: 'selfweight' }>, spread: (id: number, right: number, up: number) => void) {
    if (axis === 'Z') return factor === 0 ? undefined : this.#outOfPlane(line, 'SELFWEIGHT')
    for (const id of members) {
      const member = this.#members.get(id)!
      // kN/m³ × m²
      const size = (member.density ?? NaN) * this.#areaOf(member) * factor
      if (axis === 'X') spread(id, size, 0)
      else spread(id, 0, size)
    }
  }

  #atJoint({ joint, force, moment, line }: Extract<StdLoad, { type: 'joint' }>): FrameLoad[] {
    if (force[2] !== 0 || moment[0] !== 0 || moment[1] !== 0) this.#outOfPlane(line, 'JOINT LOAD')
    if (!this.#used.has(joint)) {
      this.#note('mistake', line, 'JOINT LOAD', `Joint ${joint} has a load but joins no member.`)
      return []
    }
    return [{ type: 'joint', joint: jointName(joint), right: force[0], down: minus(force[1]), moment: moment[2] }]
  }

  #onMember(load: Extract<StdLoad, { member: number }>, spread: (id: number, right: number, up: number) => void): FrameLoad[] {
    const { member: id, line, size } = load
    const { start, end } = this.#members.get(id)!
    const { length, x, y, z } = axesOf(this.#places.get(start)!, this.#places.get(end)!)
    const { axis, frame } = load.direction
    if (size === 0) return []

    if (load.type === 'moment') {
      if (axis !== 'Z') {
        this.#outOfPlane(line, 'MEMBER LOAD')
        return []
      }
      const at = this.#place(load.at, length, id, line)
      return at === null ? [] : [{ type: 'moment', ...this.#ends(id), at, moment: frame === 'local' ? size * z : size }]
    }
    if (axis === 'Z') {
      this.#outOfPlane(line, 'MEMBER LOAD')
      return []
    }
    let [right, up] = frame === 'local' ? (axis === 'X' ? x : y) : axis === 'X' ? [1, 0] : [0, 1]
    // Per metre measured across the load, of which a sloping member covers less than its length.
    const share = load.type === 'uniform' && frame === 'projected' ? Math.abs(axis === 'X' ? x[1] : x[0]) : 1
    // Adding zero clears a minus zero, which would print as one.
    right = right * size * share + 0
    up = up * size * share + 0

    if (load.type === 'point') {
      const at = this.#place(load.at, length, id, line)
      return at === null ? [] : [{ type: 'point', ...this.#ends(id), at, right, down: minus(up) }]
    }
    const from = load.from ?? 0
    let to = load.to ?? length
    if (from > length - CLOSE) {
      this.#note('mistake', line, 'MEMBER LOAD', `The load starts beyond the end of member ${id}, which is ${metres(length)} long.`)
      return []
    }
    if (to > length + 1e-6) {
      this.#note('check', line, 'MEMBER LOAD', `The load runs past the end of member ${id}, so it was ended there.`)
    }
    to = Math.min(to, length)
    if (from < CLOSE && to > length - CLOSE) {
      spread(id, right, up)
      return []
    }
    return [{ type: 'part', ...this.#ends(id), start: from, end: to, right, down: minus(up) }]
  }

  /** A distance along a member, the middle if none is given, or null if it is not on it. */
  #place(at: number | null, length: number, id: number, line: number): number | null {
    if (at === null) return length / 2
    // Distances are often rounded in the file.
    if (at <= length + 1e-6) return Math.min(at, length)
    this.#note('mistake', line, 'MEMBER LOAD', `The load is beyond the end of member ${id}, which is ${metres(length)} long.`)
    return null
  }
}

/** Without a minus zero, which would print as one. */
const minus = (value: number) => (value === 0 ? 0 : -value)
const metres = (length: number) => `${Number(length.toPrecision(6))} m`

/** What is solved differently from STAAD, so a difference is not a surprise. */
function noteDifferences({ members, cases, leavesOutShear }: StdModel, note: Noter) {
  const sheared = members.filter(({ section, isTruss }) => !isTruss && (section?.kind === 'named' || section?.hasShearArea))
  if (!leavesOutShear && sheared.length > 0) {
    const all = sheared.length === members.length ? 'all members' : `${sheared.length} of ${members.length} members`
    note(
      'check',
      sheared[0]!.line,
      'Shear deformation',
      `STAAD includes it for ${all} here. The app does not until version 0.4, so deflections will be a little smaller, most of all in short deep members. To compare like for like, put SET SHEAR before JOINT COORDINATES in a copy of the file and run STAAD again.`,
    )
  }
  const trusses = new Set(members.filter(({ isTruss }) => isTruss).map(({ id }) => id))
  const onTruss = cases.flatMap(({ loads }) => loads).find((load) => 'member' in load && trusses.has(load.member))
  if (onTruss) {
    note('check', onTruss.line, 'MEMBER TRUSS', 'A load on a truss member bends it here between its two hinges. STAAD may show no bending in it.')
  }
}
