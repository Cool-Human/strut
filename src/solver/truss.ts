import { allFinite, FAILED, held, pack, readOutput, showsInMm, solveJob, type Job } from './job'
import { checkLayout, direction, isTooFar, list, TOO_LARGE } from './layout'
import type { Joint, JointReaction, SolvedBar, Truss, TrussResult } from './trussTypes'
import type { Problem } from './types'

/** Solves a truss by direct stiffness, or says why it cannot be solved. */
export const solveTruss = (truss: Truss): TrussResult => solveJob(prepareTruss(truss))

/** Checks a truss and packs it for the engine, or says why it cannot be solved. */
export function prepareTruss(truss: Truss): Problem | Job<TrussResult> {
  const problem = findInvalid(truss) ?? findUnsupported(truss)
  if (problem) return problem

  const { joints } = truss
  // GPa × mm² = 10⁶ kN/m² × 10⁻⁶ m² = kN
  const EA = truss.E * truss.A
  const indexOf = new Map(joints.map((joint, n) => [joint.name, n]))
  const bars = truss.members.map((bar) => {
    const i = indexOf.get(bar.from)!
    const j = indexOf.get(bar.to)!
    return { bar, i, j, ...direction(joints[i]!, joints[j]!) }
  })
  const free: number[] = []
  joints.forEach((joint, n) => {
    if (joint.support !== 'pin') free.push(2 * n)
    if (joint.support === null) free.push(2 * n + 1)
  })
  const { input, nodesAt, membersAt } = pack(joints.length, bars.length, [])
  joints.forEach(({ x, y, support, right, down }, n) => {
    const at = nodesAt + 6 * n
    input[at] = x
    input[at + 1] = y
    input[at + 2] = held(support === 'pin', support !== null, false)
    input[at + 3] = right
    input[at + 4] = -down
  })
  // Both ends released makes a pin-ended member. EI then does nothing, but the
  // engine wants one above zero.
  bars.forEach(({ i, j }, n) => {
    const at = membersAt + 6 * n
    input[at] = i
    input[at + 1] = j
    input[at + 2] = EA
    input[at + 3] = 1
    input[at + 4] = 1
    input[at + 5] = 1
  })

  const finish = (output: Float64Array): TrussResult => {
    const solved = readOutput(output, joints.length, bars.length)
    if (solved.status === 'bad') return FAILED
    if (solved.status === 'mechanism') return mechanism(joints, free, solved.motion)
    const members = bars.map(({ bar, length, cos, sin }, n): SolvedBar => {
      // The pull at the far end of the member is its tension.
      const force = solved.member(n).ends[3]!
      return { ...bar, length, cos, sin, force }
    })
    const reactions = joints.flatMap(({ name, support }, n): JointReaction[] =>
      support
        ? [{ joint: name, type: support, right: solved.reactions[3 * n]!, up: solved.reactions[3 * n + 1]! }]
        : [],
    )
    const result: TrussResult = {
      ok: true,
      members,
      reactions,
      displacements: joints.map((_, n) => ({ right: solved.movements[3 * n]!, up: solved.movements[3 * n + 1]! })),
      // A stable truss with no spare members or supports.
      isDeterminate: members.length === free.length,
      EA,
      stiffness: {
        free,
        load: joints.flatMap((_, n) => [solved.loads[3 * n]!, solved.loads[3 * n + 1]!]),
        matrix: solved.matrix,
      },
    }
    const isShowable = allFinite(result) && result.displacements.every(({ right, up }) => showsInMm(right) && showsInMm(up))
    return isShowable ? result : FAILED
  }
  return { input, finish }
}

/** Checks the input makes sense. Returns a plain-words problem, or null. */
function findInvalid({ E, A, joints, members }: Truss): Problem | null {
  const invalid = (message: string): Problem => ({ ok: false, kind: 'invalid', message })
  if (joints.some(({ x, y }) => isTooFar(x, y))) return invalid(TOO_LARGE)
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
function mechanism(joints: Joint[], free: number[], motion: Float64Array): Problem {
  // The engine has three movements to a joint. A truss uses the first two.
  const moved = (dof: number) => Math.abs(motion[3 * Math.floor(dof / 2) + (dof % 2)]!)
  const largest = free.reduce((most, dof) => Math.max(most, moved(dof)), 0)
  const moving = new Set(free.filter((dof) => moved(dof) > 1e-6 * largest).map((dof) => Math.floor(dof / 2)))
  const names = [...moving].map((n) => joints[n]!.name)
  const who = names.length > 4 ? 'several joints' : `${names.length === 1 ? 'joint' : 'joints'} ${list(names)}`
  return unstable(
    `the truss can change shape, because ${who} can move without stretching any member. Add a member to make a triangle there, or add a support.`,
  )
}

const unstable = (reason: string): Problem => ({ ok: false, kind: 'unstable', message: `Unstable: ${reason}` })
