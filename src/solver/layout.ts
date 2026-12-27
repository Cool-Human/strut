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
  const twinOf = twinFinder(joints)
  for (const [n, a] of joints.entries()) {
    if (![a.x, a.y].every(Number.isFinite)) return `Joint ${a.name} has no position. Enter a number.`
    const problem = checkJoint(a)
    if (problem) return problem
    const twin = twinOf(n)
    if (twin) return `Joints ${a.name} and ${twin.name} are in the same place. Move or delete one.`
  }

  const passedBy = passedFinder(joints, members, byName)
  const seen = new Set<string>()
  for (const { from, to } of members) {
    const a = byName.get(from)
    const b = byName.get(to)
    if (!a || !b || a === b) return 'A member is not connected at both ends.'
    const key = [from, to].sort().join(' ')
    if (seen.has(key)) return `Joints ${from} and ${to} are connected twice. Delete one of the members.`
    seen.add(key)
    const passed = passedBy(a, b)
    if (passed) {
      return `Member ${from}${to} runs through joint ${passed.name} without connecting to it. Move ${passed.name}, or delete ${from}${to} and connect it to ${passed.name}.`
    }
  }

  const joined = new Set(members.flatMap((member) => [member.from, member.to]))
  const loose = joints.filter((joint) => !joined.has(joint.name)).map((joint) => joint.name)
  if (loose.length > 0) {
    const [are, them] =
      loose.length === 1
        ? ['Joint', 'is not connected to anything. Connect it, or delete it.']
        : ['Joints', 'are not connected to anything. Connect them, or delete them.']
    return `${are} ${list(loose)} ${them}`
  }
  return null
}

/**
 * Sorts joints into square cells, so only near neighbours need comparing. A
 * joint with no position is left out, since nothing is ever near it.
 */
function cellsOf(joints: Point[], side: number): Map<string, number[]> {
  const cells = new Map<string, number[]>()
  joints.forEach(({ x, y }, n) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const key = `${Math.floor(x / side)} ${Math.floor(y / side)}`
    const cell = cells.get(key)
    if (cell) cell.push(n)
    else cells.set(key, [n])
  })
  return cells
}

/** The first joint after joint n that is in the same place as it. */
function twinFinder<J extends Point>(joints: J[]): (n: number) => J | undefined {
  // Wider than the 1e-6 that counts as the same place.
  const side = 2e-6
  const cells = cellsOf(joints, side)
  return (n) => {
    const a = joints[n]!
    const [column, row] = [Math.floor(a.x / side), Math.floor(a.y / side)]
    let twin = Infinity
    for (const i of [column - 1, column, column + 1]) {
      for (const j of [row - 1, row, row + 1]) {
        // Each cell is in joint order.
        const found = cells.get(`${i} ${j}`)?.find((m) => m > n && Math.hypot(joints[m]!.x - a.x, joints[m]!.y - a.y) < 1e-6)
        if (found !== undefined && found < twin) twin = found
      }
    }
    return joints[twin]
  }
}

/** The first joint that a member from a to b runs through. */
function passedFinder<J extends Point>(joints: J[], members: Ends[], byName: Map<string, J>) {
  // Cells about as long as a typical member keep each search short.
  const lengths = members
    .flatMap(({ from, to }) => {
      const [a, b] = [byName.get(from), byName.get(to)]
      const length = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0
      return length > 0 && Number.isFinite(length) ? [length] : []
    })
    .sort((a, b) => a - b)
  const side = lengths[lengths.length >> 1] ?? 1
  const cells = cellsOf(joints, side)

  return (a: J, b: J): J | undefined => {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    // Walk along whichever of x and y the member covers more of.
    const steep = Math.abs(b.y - a.y) > Math.abs(b.x - a.x)
    const [p, q] = steep ? [a.y, b.y] : [a.x, b.x]
    const [r, s] = steep ? [a.x, b.x] : [a.y, b.y]
    // Room for the tolerance in isBetween and for rounding.
    const pad = 1e-5 * length
    const first = Math.floor((Math.min(p, q) - pad) / side)
    const last = Math.floor((Math.max(p, q) + pad) / side)
    // Very long members, and positions too large to count cells by, try every joint.
    if (!(last - first <= joints.length && Math.abs(first) < 1e12 && Math.abs(r / side) < 1e12 && Math.abs(s / side) < 1e12)) {
      return joints.find((joint) => isBetween(joint, a, b))
    }
    const slope = q === p ? 0 : (s - r) / (q - p)
    const across = (at: number) => r + (Math.min(Math.max(at, Math.min(p, q)), Math.max(p, q)) - p) * slope
    let passed = Infinity
    for (let i = first; i <= last; i++) {
      const [low, high] = [across(i * side), across((i + 1) * side)]
      const to = Math.floor((Math.max(low, high) + pad) / side)
      for (let j = Math.floor((Math.min(low, high) - pad) / side); j <= to; j++) {
        const found = cells.get(steep ? `${j} ${i}` : `${i} ${j}`)?.find((n) => isBetween(joints[n]!, a, b))
        if (found !== undefined && found < passed) passed = found
      }
    }
    return joints[passed]
  }
}

/** "A", "A and B", "A, B and C" */
export const list = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
