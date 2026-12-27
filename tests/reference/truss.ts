import { checkLayout, direction, list } from './layout'
import { solveLinear } from './linear'
import type { Joint, JointReaction, SolvedBar, Truss, TrussResult } from './trussTypes'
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

/** Checks the input makes sense. Returns a plain-words problem, or null. */
function findInvalid({ E, A, joints, members }: Truss): Problem | null {
  const invalid = (message: string): Problem => ({ ok: false, kind: 'invalid', message })
  if (!(Number.isFinite(E) && E > 0)) return invalid('E must be greater than zero.')
  if (!(Number.isFinite(A) && A > 0)) return invalid('A must be greater than zero.')
  const message = checkLayout(joints, members, (joint) =>
    [joint.right, joint.down].every(Number.isFinite) ? null : `The load at ${joint.name} has no size. Enter a number.`,
  )
  return message ? invalid(message) : null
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
