// Pure changes to a frame. Each returns a new frame and leaves the old one alone.
import {
  isBetween,
  nodeName,
  type Frame,
  type FrameBar,
  type FrameJoint,
  type FrameLoad,
  type FrameSupport,
  type MemberGroup,
} from '../solver'
import { jointAt, type Part, type Point } from './trussEdits'

export type JointLoad = Extract<FrameLoad, { type: 'joint' }>
export type PointLoad = Extract<FrameLoad, { type: 'point' }>
export type UniformLoad = Extract<FrameLoad, { type: 'uniform' }>
export type PartLoad = Extract<FrameLoad, { type: 'part' }>
export type MomentLoad = Extract<FrameLoad, { type: 'moment' }>
export type MemberLoad = Exclude<FrameLoad, JointLoad>

export const emptyFrame = (): Frame => ({
  joints: [],
  members: [],
  groups: [{ name: 'Main', E: 200, A: 0.01, I: 1e-4 }],
  cases: [{ name: 'Case 1', loads: [] }],
  combinations: [],
})

export const jointNamed = (frame: Frame, name: string): FrameJoint | undefined =>
  frame.joints.find((joint) => joint.name === name)

const joins = (bar: { from: string; to: string }, a: string, b: string) =>
  (bar.from === a && bar.to === b) || (bar.from === b && bar.to === a)

export const hasPart = (frame: Frame, part: Part): boolean =>
  part.kind === 'joint'
    ? jointNamed(frame, part.name) !== undefined
    : frame.members.some((bar) => joins(bar, part.from, part.to))

/** Whether a load is on this member. Loads name it in the member's own order. */
export const isOn = (load: FrameLoad, from: string, to: string): load is MemberLoad =>
  load.type !== 'joint' && load.from === from && load.to === to

const lengthBetween = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

/** Six decimals is finer than any drawing, but must not pass the member's end. */
const along = (at: number, length: number) => Math.min(Math.round(at * 1e6) / 1e6, length)

export function memberLength(frame: Frame, from: string, to: string): number {
  return lengthBetween(jointNamed(frame, from)!, jointNamed(frame, to)!)
}

const inEveryCase = (frame: Frame, change: (loads: FrameLoad[]) => FrameLoad[]) =>
  frame.cases.map((loadCase) => ({ ...loadCase, loads: change(loadCase.loads) }))

/** The first letter not in use: A, B, C… */
function nextName(frame: Frame): string {
  let n = 0
  while (jointNamed(frame, nodeName(n))) n++
  return nodeName(n)
}

/** Adds a joint. If it lands on a member, it splits that member and its loads in two. */
export function addJoint(frame: Frame, { x, y }: Point): { frame: Frame; name: string } {
  const name = nextName(frame)
  const joint: FrameJoint = { name, x, y, support: null }
  const split = frame.members.filter((bar) =>
    isBetween(joint, jointNamed(frame, bar.from)!, jointNamed(frame, bar.to)!),
  )
  // The outer ends keep their releases. The new ends are rigid. A member's own
  // name stays with its first part, as no two members may share one.
  const members = frame.members.flatMap((bar): FrameBar[] => {
    if (!split.includes(bar)) return [bar]
    const { name: _, ...unnamed } = bar
    return [
      { ...bar, to: name, releaseTo: false },
      { ...unnamed, from: name, releaseFrom: false },
    ]
  })
  const cases = inEveryCase(frame, (loads) =>
    split.reduce((all, bar) => {
      const start = jointNamed(frame, bar.from)!
      const first = lengthBetween(start, joint)
      const second = lengthBetween(joint, jointNamed(frame, bar.to)!)
      return splitLoads(all, bar, name, first, second)
    }, loads),
  )
  return { frame: { ...frame, joints: [...frame.joints, joint], members, cases }, name }
}

/** Moves a member's loads onto the two halves made by a new joint. */
function splitLoads(loads: FrameLoad[], { from, to }: FrameBar, name: string, first: number, second: number) {
  const atJoint: (PointLoad | MomentLoad)[] = []
  const split = loads.flatMap((load): FrameLoad[] => {
    if (!isOn(load, from, to)) return [load]
    if (load.type === 'uniform') return [{ ...load, to: name }, { ...load, from: name }]
    if (load.type === 'part') return splitPart(load, name, first, second)
    if (Math.abs(load.at - first) < 1e-6) {
      atJoint.push(load)
      return []
    }
    return load.at < first
      ? [{ ...load, to: name, at: along(load.at, first) }]
      : [{ ...load, from: name, at: along(load.at - first, second) }]
  })
  return atJoint.reduce(
    (all, load) =>
      load.type === 'moment'
        ? addToJoint(all, name, 0, 0, load.moment)
        : addToJoint(all, name, load.right, load.down),
    split,
  )
}

/** The stretches of a load on part of a member that fall on each half. */
function splitPart(load: PartLoad, name: string, first: number, second: number): PartLoad[] {
  const { start, end } = load
  // One typed the wrong way round stays whole, so the app can still say so.
  const isBackwards = !(end > start)
  const halves: PartLoad[] = []
  if (isBackwards ? start < first : start < first - 1e-6) {
    halves.push({ ...load, to: name, start: along(start, first), end: end > first - 1e-6 ? first : along(end, first) })
  }
  if (isBackwards ? start >= first : end > first + 1e-6) {
    halves.push({
      ...load,
      from: name,
      start: start < first + 1e-6 ? 0 : along(start - first, second),
      // Rounding must not leave a sliver of member beyond the load.
      end: end - first > second - 1e-6 ? second : along(end - first, second),
    })
  }
  return halves
}

/** Adds forces to a joint's load, which is one per case. */
function addToJoint(loads: FrameLoad[], joint: string, right: number, down: number, moment = 0): FrameLoad[] {
  const old = loads.find((load): load is JointLoad => load.type === 'joint' && load.joint === joint)
  return withJointLoad(loads, {
    type: 'joint',
    joint,
    right: (old?.right ?? 0) + right,
    down: (old?.down ?? 0) + down,
    moment: (old?.moment ?? 0) + moment,
  })
}

/** Connects two joints, stopping at any joints on the way between them. */
export function addMember(frame: Frame, from: string, to: string, group: string): Frame {
  const start = jointNamed(frame, from)!
  const end = jointNamed(frame, to)!
  const stops = [
    start,
    ...frame.joints
      .filter((joint) => isBetween(joint, start, end))
      .sort((a, b) => lengthBetween(start, a) - lengthBetween(start, b)),
    end,
  ]
  const added = stops
    .slice(1)
    .map((stop, n): FrameBar => ({ from: stops[n]!.name, to: stop.name, group, releaseFrom: false, releaseTo: false }))
    .filter((bar) => !frame.members.some((old) => joins(old, bar.from, bar.to)))
  return added.length === 0 ? frame : { ...frame, members: [...frame.members, ...added] }
}

/**
 * Sets a typed position. Loads placed along members that change length keep
 * their share of the length.
 */
export function setJointPlace(frame: Frame, name: string, changes: Partial<Point>): Frame {
  const joints = frame.joints.map((joint) => (joint.name === name ? { ...joint, ...changes } : joint))
  const moved: Frame = { ...frame, joints }
  const touching = frame.members.filter((bar) => bar.from === name || bar.to === name)
  const cases = inEveryCase(frame, (loads) =>
    loads.map((load) => {
      if (load.type === 'joint' || load.type === 'uniform') return load
      if (!touching.some((bar) => isOn(load, bar.from, bar.to))) return load
      const before = memberLength(frame, load.from, load.to)
      const after = memberLength(moved, load.from, load.to)
      if (Math.abs(after - before) < 1e-9 || after < 1e-9) return load
      // A member typed to no length on the way has lost its share, so keep the distance.
      const scaled = (at: number) => along(before < 1e-9 ? at : (at * after) / before, after)
      return load.type === 'part'
        ? { ...load, start: scaled(load.start), end: scaled(load.end) }
        : { ...load, at: scaled(load.at) }
    }),
  )
  return { ...moved, cases }
}

/** Moves a joint, unless another one is already there. */
export function moveJoint(frame: Frame, name: string, to: Point): Frame {
  // A joint deleted or undone mid-drag must not count as a change, which would lose redo.
  if (!jointNamed(frame, name) || jointAt(frame, to)) return frame
  return setJointPlace(frame, name, { x: to.x, y: to.y })
}

export const setSupport = (frame: Frame, name: string, support: FrameSupport | null): Frame => ({
  ...frame,
  joints: frame.joints.map((joint) => (joint.name === name ? { ...joint, support } : joint)),
})

/** Gives a joint this support, or takes it away if it already has it. */
export function toggleSupport(frame: Frame, name: string, type: FrameSupport): Frame {
  return setSupport(frame, name, jointNamed(frame, name)?.support === type ? null : type)
}

export const setMember = (
  frame: Frame,
  from: string,
  to: string,
  changes: Partial<Pick<FrameBar, 'group' | 'releaseFrom' | 'releaseTo'>>,
): Frame => ({
  ...frame,
  members: frame.members.map((bar) => (joins(bar, from, to) ? { ...bar, ...changes } : bar)),
})

/** Deleting a joint also deletes the members that end there. Their loads go too. */
export function removePart(frame: Frame, part: Part): Frame {
  const isGone = (bar: FrameBar) =>
    part.kind === 'member' ? joins(bar, part.from, part.to) : bar.from === part.name || bar.to === part.name
  const gone = frame.members.filter(isGone)
  return {
    ...frame,
    joints: part.kind === 'joint' ? frame.joints.filter((joint) => joint.name !== part.name) : frame.joints,
    members: frame.members.filter((bar) => !isGone(bar)),
    cases: inEveryCase(frame, (loads) =>
      loads.filter((load) =>
        load.type === 'joint'
          ? !(part.kind === 'joint' && load.joint === part.name)
          : !gone.some((bar) => isOn(load, bar.from, bar.to)),
      ),
    ),
  }
}

/** Changes the loads of one case. */
function inCase(frame: Frame, caseIndex: number, change: (loads: FrameLoad[]) => FrameLoad[]): Frame {
  const cases = frame.cases.map((loadCase, n) =>
    n === caseIndex ? { ...loadCase, loads: change(loadCase.loads) } : loadCase,
  )
  return { ...frame, cases }
}

/** Puts `next` where the matching load was, or at the end. `null` removes it. */
function replace(loads: FrameLoad[], matches: (load: FrameLoad) => boolean, next: FrameLoad | null): FrameLoad[] {
  const at = loads.findIndex(matches)
  const rest = loads.filter((load) => !matches(load))
  if (next) rest.splice(at < 0 ? rest.length : at, 0, next)
  return rest
}

function withJointLoad(loads: FrameLoad[], load: JointLoad): FrameLoad[] {
  const isEmpty = load.right === 0 && load.down === 0 && load.moment === 0
  return replace(loads, (old) => old.type === 'joint' && old.joint === load.joint, isEmpty ? null : load)
}

/**
 * Adds up loads on the same joint, member or point. In a combination each case
 * brings its own, and drawn one over another only the last could be read.
 */
export function totalLoads(loads: FrameLoad[]): FrameLoad[] {
  const totals: FrameLoad[] = []
  // Where in the totals each joint's or member's loads are, so none is searched for.
  const at = new Map<string, number[]>()
  for (const load of loads) {
    const key = load.type === 'joint' ? `joint ${load.joint}` : `${load.type} ${load.from} ${load.to}`
    const same = at.get(key) ?? []
    at.set(key, same)
    const found = same.find((n) => isSamePlace(totals[n]!, load))
    if (found === undefined) {
      same.push(totals.push(load) - 1)
      continue
    }
    totals[found] = added(totals[found]!, load)
  }
  return totals
}

const isNear = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** For two loads of one type on one joint or member: whether they act in one place. */
function isSamePlace(a: FrameLoad, b: FrameLoad): boolean {
  if (a.type === 'point' || a.type === 'moment') return 'at' in b && isNear(a.at, b.at)
  if (a.type === 'part') return b.type === 'part' && isNear(a.start, b.start) && isNear(a.end, b.end)
  return true
}

/** The first load with the second's size added to it. */
function added(old: FrameLoad, load: FrameLoad): FrameLoad {
  if (old.type === 'moment') return load.type === 'moment' ? { ...old, moment: old.moment + load.moment } : old
  if (load.type === 'moment') return old
  const sum = { ...old, right: old.right + load.right, down: old.down + load.down }
  return sum.type === 'joint' && load.type === 'joint' ? { ...sum, moment: sum.moment + load.moment } : sum
}

export const jointLoad = (loads: FrameLoad[], name: string): JointLoad | undefined =>
  loads.find((load): load is JointLoad => load.type === 'joint' && load.joint === name)

export const uniformLoad = (loads: FrameLoad[], from: string, to: string): UniformLoad | undefined =>
  loads.find((load): load is UniformLoad => load.type === 'uniform' && load.from === from && load.to === to)

export function setJointLoad(
  frame: Frame,
  caseIndex: number,
  name: string,
  changes: Partial<Pick<JointLoad, 'right' | 'down' | 'moment'>>,
): Frame {
  return inCase(frame, caseIndex, (loads) =>
    withJointLoad(loads, {
      type: 'joint',
      joint: name,
      right: 0,
      down: 0,
      moment: 0,
      ...jointLoad(loads, name),
      ...changes,
    }),
  )
}

/** Gives a joint 10 kN down, unless it already carries a load in this case. */
export function addJointLoad(frame: Frame, caseIndex: number, name: string): Frame {
  return jointLoad(frame.cases[caseIndex]!.loads, name) ? frame : setJointLoad(frame, caseIndex, name, { down: 10 })
}

export function setUniform(
  frame: Frame,
  caseIndex: number,
  from: string,
  to: string,
  changes: Partial<Pick<UniformLoad, 'right' | 'down'>>,
): Frame {
  return inCase(frame, caseIndex, (loads) => {
    const next: UniformLoad = {
      type: 'uniform',
      from,
      to,
      right: 0,
      down: 0,
      ...uniformLoad(loads, from, to),
      ...changes,
    }
    const isEmpty = next.right === 0 && next.down === 0
    return replace(loads, (old) => old.type === 'uniform' && isOn(old, from, to), isEmpty ? null : next)
  })
}

/** Gives a member 10 kN/m down, unless it already has a uniform load in this case. */
export function addUniform(frame: Frame, caseIndex: number, from: string, to: string): Frame {
  return uniformLoad(frame.cases[caseIndex]!.loads, from, to)
    ? frame
    : setUniform(frame, caseIndex, from, to, { down: 10 })
}

export function addPointLoad(frame: Frame, caseIndex: number, from: string, to: string): Frame {
  const length = memberLength(frame, from, to)
  const load: PointLoad = { type: 'point', from, to, at: along(length / 2, length), right: 0, down: 10 }
  return inCase(frame, caseIndex, (loads) => [...loads, load])
}

/** `loadIndex` counts every load in the case. */
export const setLoad = (frame: Frame, caseIndex: number, loadIndex: number, load: FrameLoad): Frame =>
  inCase(frame, caseIndex, (loads) => loads.map((old, n) => (n === loadIndex ? load : old)))

export const removeLoad = (frame: Frame, caseIndex: number, loadIndex: number): Frame =>
  inCase(frame, caseIndex, (loads) => loads.filter((_, n) => n !== loadIndex))

/** The first numbered name not in use, such as Case 2. */
function numbered(prefix: string, from: number, used: string[]): string {
  let n = from
  while (used.includes(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

/** A typed name, trimmed, or null if it is empty or taken. */
function freeName(typed: string, used: string[]): string | null {
  const name = typed.trim()
  return name && !used.includes(name) ? name : null
}

/** Cases and combinations appear in one list, so they share their names. */
const loadingNames = ({ cases, combinations }: Frame) => [...cases, ...combinations].map(({ name }) => name)

const changeAt = <T>(list: T[], index: number, changes: Partial<NoInfer<T>>): T[] =>
  list.map((item, n) => (n === index ? { ...item, ...changes } : item))

/** A new case is left out of every combination until a factor is typed. */
export const addCase = (frame: Frame): Frame => ({
  ...frame,
  cases: [...frame.cases, { name: numbered('Case', 1, loadingNames(frame)), loads: [] }],
  combinations: frame.combinations.map((old) => ({ ...old, factors: [...old.factors, 0] })),
})

export function renameCase(frame: Frame, index: number, typed: string): Frame {
  const name = freeName(typed, loadingNames(frame))
  return name ? { ...frame, cases: changeAt(frame.cases, index, { name }) } : frame
}

/** The last case stays, so there is always somewhere to put a load. */
export function removeCase(frame: Frame, index: number): Frame {
  if (frame.cases.length <= 1) return frame
  return {
    ...frame,
    cases: frame.cases.filter((_, n) => n !== index),
    combinations: frame.combinations.map((old) => ({ ...old, factors: old.factors.filter((_, n) => n !== index) })),
  }
}

/** Starts as a plain sum. Factors are for the engineer to type. */
export const addCombination = (frame: Frame): Frame => ({
  ...frame,
  combinations: [
    ...frame.combinations,
    { name: numbered('Combination', 1, loadingNames(frame)), factors: frame.cases.map(() => 1) },
  ],
})

export function renameCombination(frame: Frame, index: number, typed: string): Frame {
  const name = freeName(typed, loadingNames(frame))
  return name ? { ...frame, combinations: changeAt(frame.combinations, index, { name }) } : frame
}

export const removeCombination = (frame: Frame, index: number): Frame => ({
  ...frame,
  combinations: frame.combinations.filter((_, n) => n !== index),
})

export function setFactor(frame: Frame, index: number, caseIndex: number, factor: number): Frame {
  const factors = frame.combinations[index]!.factors.map((old, n) => (n === caseIndex ? factor : old))
  return { ...frame, combinations: changeAt(frame.combinations, index, { factors }) }
}

/** New members carry on in the group of the last one. */
export const nextGroup = (frame: Frame): string => frame.members.at(-1)?.group ?? frame.groups[0]!.name

export function addGroup(frame: Frame): Frame {
  const name = numbered('Group', 2, frame.groups.map((group) => group.name))
  return { ...frame, groups: [...frame.groups, { ...frame.groups.at(-1)!, name }] }
}

export function renameGroup(frame: Frame, index: number, typed: string): Frame {
  const name = freeName(typed, frame.groups.map((group) => group.name))
  if (!name) return frame
  const old = frame.groups[index]!.name
  return {
    ...frame,
    groups: changeAt(frame.groups, index, { name }),
    members: frame.members.map((bar) => (bar.group === old ? { ...bar, group: name } : bar)),
  }
}

/** E, A and I must be greater than zero, so anything else is ignored. */
export function setGroup(frame: Frame, index: number, changes: Partial<Omit<MemberGroup, 'name'>>): Frame {
  return Object.values(changes).every((value) => value > 0)
    ? { ...frame, groups: changeAt(frame.groups, index, changes) }
    : frame
}

export function removeGroup(frame: Frame, index: number): Frame {
  if (frame.groups.length <= 1) return frame
  const gone = frame.groups[index]!.name
  const groups = frame.groups.filter((_, n) => n !== index)
  return {
    ...frame,
    groups,
    members: frame.members.map((bar) => (bar.group === gone ? { ...bar, group: groups[0]!.name } : bar)),
  }
}
