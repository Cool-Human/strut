// Pure changes to a truss. Each returns a new truss and leaves the old one alone.
import { isBetween, nodeName, type Bar, type Joint, type JointSupport, type Truss } from '../solver'

/** Something that can be selected. */
export type Part = { kind: 'joint'; name: string } | { kind: 'member'; from: string; to: string }

export interface Point {
  x: number
  y: number
}

/** Metres between grid lines. */
export const GRID = 0.5

export const emptyTruss = (): Truss => ({ E: 200, A: 1000, joints: [], members: [] })

export const snapPoint = ({ x, y }: Point): Point => ({ x: snap(x), y: snap(y) })
// Adding zero turns −0 into 0.
const snap = (value: number) => Math.round(value / GRID) * GRID + 0

export const jointNamed = (truss: Truss, name: string): Joint | undefined =>
  truss.joints.find((joint) => joint.name === name)

/** For trusses and frames alike. */
export const jointAt = <J extends Point>({ joints }: { joints: readonly J[] }, { x, y }: Point): J | undefined =>
  joints.find((joint) => Math.hypot(joint.x - x, joint.y - y) < 1e-6)

const joins = (bar: Bar, a: string, b: string) =>
  (bar.from === a && bar.to === b) || (bar.from === b && bar.to === a)

export const hasPart = (truss: Truss, part: Part): boolean =>
  part.kind === 'joint'
    ? jointNamed(truss, part.name) !== undefined
    : truss.members.some((bar) => joins(bar, part.from, part.to))

/** The first letter not in use: A, B, C… */
function nextName(truss: Truss): string {
  let n = 0
  while (jointNamed(truss, nodeName(n))) n++
  return nodeName(n)
}

/** Adds a joint. If it lands on a member, it splits that member in two. */
export function addJoint(truss: Truss, { x, y }: Point): { truss: Truss; name: string } {
  const name = nextName(truss)
  const joint: Joint = { name, x, y, support: null, right: 0, down: 0 }
  const members = truss.members.flatMap((bar): Bar[] => {
    const isOnBar = isBetween(joint, jointNamed(truss, bar.from)!, jointNamed(truss, bar.to)!)
    return isOnBar ? [{ from: bar.from, to: name }, { from: name, to: bar.to }] : [bar]
  })
  return { truss: { ...truss, joints: [...truss.joints, joint], members }, name }
}

/** Connects two joints, stopping at any joints on the way between them. */
export function addMember(truss: Truss, from: string, to: string): Truss {
  const start = jointNamed(truss, from)!
  const end = jointNamed(truss, to)!
  const distance = (joint: Joint) => Math.hypot(joint.x - start.x, joint.y - start.y)
  const stops = [
    start,
    ...truss.joints.filter((joint) => isBetween(joint, start, end)).sort((a, b) => distance(a) - distance(b)),
    end,
  ]
  const added = stops
    .slice(1)
    .map((stop, n): Bar => ({ from: stops[n]!.name, to: stop.name }))
    .filter((bar) => !truss.members.some((old) => joins(old, bar.from, bar.to)))
  return added.length === 0 ? truss : { ...truss, members: [...truss.members, ...added] }
}

export const setJoint = (truss: Truss, name: string, changes: Partial<Omit<Joint, 'name'>>): Truss => ({
  ...truss,
  joints: truss.joints.map((joint) => (joint.name === name ? { ...joint, ...changes } : joint)),
})

/** Moves a joint, unless another one is already there. */
export function moveJoint(truss: Truss, name: string, to: Point): Truss {
  // A joint deleted or undone mid-drag must not count as a change, which would lose redo.
  if (!jointNamed(truss, name) || jointAt(truss, to)) return truss
  return setJoint(truss, name, { x: to.x, y: to.y })
}

/** Gives a joint this support, or takes it away if it already has it. */
export function toggleSupport(truss: Truss, name: string, type: JointSupport): Truss {
  const support = jointNamed(truss, name)?.support === type ? null : type
  return setJoint(truss, name, { support })
}

/** Gives a joint 10 kN down, unless it already carries a load. */
export function addJointLoad(truss: Truss, name: string): Truss {
  const joint = jointNamed(truss, name)!
  return joint.right !== 0 || joint.down !== 0 ? truss : setJoint(truss, name, { down: 10 })
}

/** Deleting a joint also deletes the members that end there. */
export function removePart(truss: Truss, part: Part): Truss {
  if (part.kind === 'member') {
    return { ...truss, members: truss.members.filter((bar) => !joins(bar, part.from, part.to)) }
  }
  return {
    ...truss,
    joints: truss.joints.filter((joint) => joint.name !== part.name),
    members: truss.members.filter((bar) => bar.from !== part.name && bar.to !== part.name),
  }
}
