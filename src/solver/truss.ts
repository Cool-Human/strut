import { solveLinear } from './linear'
import type { Bar, Joint, JointReaction, SolvedBar, Truss, TrussResult } from './trussTypes'
import type { Problem } from './types'

/** Solves a truss by direct stiffness, or says why it cannot be solved. */
export function solveTruss(truss: Truss): TrussResult {
  const problem = findInvalid(truss) ?? findUnsupported(truss)
  if (problem) return problem

  const { joints } = truss
  // GPa × mm² = 10⁶ kN/m² × 10⁻⁶ m² = kN
  const EA = truss.E * truss.A
  const indexOf = new Map(joints.map((joint, n) => [joint.name, n]))
  const bars = truss.members.map((bar) => {
    const i = indexOf.get(bar.from)!
    const j = indexOf.get(bar.to)!
    const { length, cos, sin } = direction(joints[i]!, joints[j]!)
    // How far each end movement stretches the member.
    const stretch = [-cos, -sin, cos, sin]
    return { bar, dofs: [2 * i, 2 * i + 1, 2 * j, 2 * j + 1], length, cos, sin, stretch }
  })

  const size = joints.length * 2
  const K = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  for (const { dofs, stretch, length } of bars) {
    dofs.forEach((row, r) => dofs.forEach((col, c) => (K[row]![col]! += (EA / length) * stretch[r]! * stretch[c]!)))
  }
  const F = joints.flatMap((joint) => [joint.right, -joint.down])
  const free = joints.flatMap((joint, n) => [
    ...(joint.support === 'pin' ? [] : [2 * n]),
    ...(joint.support === null ? [2 * n + 1] : []),
  ])

  const solved = solveLinear(
    free.map((r) => free.map((c) => K[r]![c]!)),
    free.map((r) => F[r]!),
    true,
  )
  if (!solved.ok) return mechanism(joints, free, solved.motion)

  const moved = new Array<number>(size).fill(0)
  free.forEach((dof, n) => (moved[dof] = solved.x[n]!))
  const members = bars.map(({ bar, dofs, length, cos, sin, stretch }): SolvedBar => {
    const change = dofs.reduce((total, dof, n) => total + stretch[n]! * moved[dof]!, 0)
    return { ...bar, length, cos, sin, force: (EA / length) * change }
  })
  const held = K.map((row, r) => row.reduce((total, k, c) => total + k * moved[c]!, 0) - F[r]!)
  const reactions = joints.flatMap(({ name, support }, n): JointReaction[] =>
    support ? [{ joint: name, type: support, right: support === 'pin' ? held[2 * n]! : 0, up: held[2 * n + 1]! }] : [],
  )
  return {
    ok: true,
    members,
    reactions,
    displacements: joints.map((_, n) => ({ right: moved[2 * n]!, up: moved[2 * n + 1]! })),
    // A stable truss with no spare members or supports.
    isDeterminate: members.length === free.length,
    EA,
    stiffness: { K, F, free },
  }
}

export function direction(from: Joint, to: Joint): { length: number; cos: number; sin: number } {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  return { length, cos: (to.x - from.x) / length, sin: (to.y - from.y) / length }
}

/** Whether a joint lies on a member's line, strictly between its ends. */
export function isBetween(joint: Joint, from: Joint, to: Joint): boolean {
  const { length, cos, sin } = direction(from, to)
  const dx = joint.x - from.x
  const dy = joint.y - from.y
  const along = dx * cos + dy * sin
  const aside = Math.abs(dy * cos - dx * sin)
  return aside < 1e-6 * length && along > 1e-6 * length && along < length * (1 - 1e-6)
}

/** Checks the input makes sense. Returns a plain-words problem, or null. */
function findInvalid({ E, A, joints, members }: Truss): Problem | null {
  const invalid = (message: string): Problem => ({ ok: false, kind: 'invalid', message })
  if (!(Number.isFinite(E) && E > 0)) return invalid('E must be greater than zero.')
  if (!(Number.isFinite(A) && A > 0)) return invalid('A must be greater than zero.')
  if (joints.length < 2) return invalid('Start with at least two joints.')
  if (members.length === 0) return invalid('No members yet. Connect the joints with members.')

  const byName = new Map(joints.map((joint) => [joint.name, joint]))
  if (byName.size < joints.length) return invalid('Two joints have the same name.')
  for (const [n, a] of joints.entries()) {
    if (![a.x, a.y].every(Number.isFinite)) return invalid(`Joint ${a.name} has no position. Enter a number.`)
    if (![a.right, a.down].every(Number.isFinite)) return invalid(`The load at ${a.name} has no size. Enter a number.`)
    const twin = joints.slice(n + 1).find((b) => Math.hypot(b.x - a.x, b.y - a.y) < 1e-6)
    if (twin) return invalid(`Joints ${a.name} and ${twin.name} are in the same place. Move or delete one.`)
  }

  const seen = new Set<string>()
  for (const { from, to } of members) {
    const a = byName.get(from)
    const b = byName.get(to)
    if (!a || !b || a === b) return invalid('A member is not connected at both ends.')
    const key = [from, to].sort().join(' ')
    if (seen.has(key)) return invalid(`Joints ${from} and ${to} are connected twice. Delete one of the members.`)
    seen.add(key)
    const passed = joints.find((joint) => isBetween(joint, a, b))
    if (passed) {
      return invalid(
        `Member ${from}${to} runs through joint ${passed.name} without connecting to it. Move ${passed.name}, or delete ${from}${to} and connect it to ${passed.name}.`,
      )
    }
  }

  const isJoined = ({ name }: Joint) => members.some((bar: Bar) => bar.from === name || bar.to === name)
  const loose = joints.filter((joint) => !isJoined(joint)).map((joint) => joint.name)
  if (loose.length > 0) {
    const [are, them] = loose.length === 1 ? ['Joint', 'is not connected to anything. Connect it, or delete it.'] : ['Joints', 'are not connected to anything. Connect them, or delete them.']
    return invalid(`${are} ${list(loose)} ${them}`)
  }
  return null
}

/** Explains how the whole truss could move without changing shape, or null. */
function findUnsupported({ joints }: Truss): Problem | null {
  const held = joints.filter((joint) => joint.support)
  const [first] = held
  if (!first) return unstable('the truss has no supports, so nothing holds it up. Add a pin at one joint and a roller at another.')
  if (held.every((joint) => joint.support === 'roller')) {
    return unstable(
      held.length === 1
        ? 'one roller cannot hold the truss still. Add a pin at another joint.'
        : 'every support is a roller. Rollers hold the truss up but let it slide sideways, so nothing stops it rolling away. Change one roller to a pin.',
    )
  }
  if (held.length === 1) {
    return unstable(`with only one pin, the truss can spin around ${first.name}. Add a roller at another joint.`)
  }
  return null
}

/** Names the joints that can move without stretching any member. */
function mechanism(joints: Joint[], free: number[], motion: number[]): Problem {
  const largest = Math.max(...motion.map(Math.abs))
  const moving = new Set(free.filter((_, n) => Math.abs(motion[n]!) > 1e-6 * largest).map((dof) => Math.floor(dof / 2)))
  const names = [...moving].map((n) => joints[n]!.name)
  const who = names.length > 4 ? 'several joints' : `${names.length === 1 ? 'joint' : 'joints'} ${list(names)}`
  return unstable(
    `the truss can change shape, because ${who} can move without stretching any member. Add a member to make a triangle there, or add a support.`,
  )
}

const unstable = (reason: string): Problem => ({ ok: false, kind: 'unstable', message: `Unstable: ${reason}` })

/** "A", "A and B", "A, B and C" */
const list = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
