// Geometry and checks on joints and members, shared by trusses and frames.

interface Point {
  name: string
  x: number
  y: number
}

interface Ends {
  from: string
  to: string
}

export function direction(from: Point, to: Point): { length: number; cos: number; sin: number } {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  return { length, cos: (to.x - from.x) / length, sin: (to.y - from.y) / length }
}

/** Whether a joint lies on a member's line, strictly between its ends. */
export function isBetween(joint: Point, from: Point, to: Point): boolean {
  const { length, cos, sin } = direction(from, to)
  const dx = joint.x - from.x
  const dy = joint.y - from.y
  const along = dx * cos + dy * sin
  const aside = Math.abs(dy * cos - dx * sin)
  return aside < 1e-6 * length && along > 1e-6 * length && along < length * (1 - 1e-6)
}

/**
 * Returns a plain-words problem with the drawing, or null. `checkJoint` adds a
 * check on each joint, made after its position is known to be a number.
 */
export function checkLayout<J extends Point>(
  joints: J[],
  members: Ends[],
  checkJoint: (joint: J) => string | null = () => null,
): string | null {
  if (joints.length < 2) return 'Start with at least two joints.'
  if (members.length === 0) return 'No members yet. Connect the joints with members.'

  const byName = new Map(joints.map((joint) => [joint.name, joint]))
  if (byName.size < joints.length) return 'Two joints have the same name.'
  for (const [n, a] of joints.entries()) {
    if (![a.x, a.y].every(Number.isFinite)) return `Joint ${a.name} has no position. Enter a number.`
    const problem = checkJoint(a)
    if (problem) return problem
    const twin = joints.slice(n + 1).find((b) => Math.hypot(b.x - a.x, b.y - a.y) < 1e-6)
    if (twin) return `Joints ${a.name} and ${twin.name} are in the same place. Move or delete one.`
  }

  const seen = new Set<string>()
  for (const { from, to } of members) {
    const a = byName.get(from)
    const b = byName.get(to)
    if (!a || !b || a === b) return 'A member is not connected at both ends.'
    const key = [from, to].sort().join(' ')
    if (seen.has(key)) return `Joints ${from} and ${to} are connected twice. Delete one of the members.`
    seen.add(key)
    const passed = joints.find((joint) => isBetween(joint, a, b))
    if (passed) {
      return `Member ${from}${to} runs through joint ${passed.name} without connecting to it. Move ${passed.name}, or delete ${from}${to} and connect it to ${passed.name}.`
    }
  }

  const isJoined = ({ name }: Point) => members.some((member) => member.from === name || member.to === name)
  const loose = joints.filter((joint) => !isJoined(joint)).map((joint) => joint.name)
  if (loose.length > 0) {
    const [are, them] =
      loose.length === 1
        ? ['Joint', 'is not connected to anything. Connect it, or delete it.']
        : ['Joints', 'are not connected to anything. Connect them, or delete them.']
    return `${are} ${list(loose)} ${them}`
  }
  return null
}

/** "A", "A and B", "A, B and C" */
export const list = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
