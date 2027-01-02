// "Show me how" for frames: the stiffness method, step by step. The member
// terms are worked out again here to explain each step.
import { format } from './format'
import { applyLoads, readBar, type Bar } from './frame'
import { findFramePeaks, frameValuesAt } from './frameMembers'
import type { Frame, FrameLoad, FrameSolution, FrameSupport, LoadChoice, SolvedFrameBar } from './frameTypes'
import { barName, list } from './layout'
import { fixedForces, localStiffness, rotation, times } from './terms'
import { equation, more, ratio, rest, shown, SHOWN, sum, text, type WorkingBlock, type WorkingStep } from './writing'

/** More free movements than this make a table too wide to read. */
const WIDEST_TABLE = 12

/** Headings that say which end they mean, so none repeats. */
const atBothEnds = (axial: string, shear: string, moment: string) =>
  ['start', 'end'].flatMap((end) => [axial, shear, moment].map((force) => `${force}, ${end}`))

/** A member as read goes from its start to its end. */
const nameOf = ({ name, start, end }: { name?: string; start: string; end: string }) =>
  barName({ name, from: start, to: end })

export function explainFrame(frame: Frame, choice: LoadChoice, solution: FrameSolution): WorkingStep[] {
  const parts = partsOf(frame, solution.loads)

  return [
    ...(choice.kind === 'combination' ? [loadStep(frame, choice.index)] : []),
    countStep(frame, solution),
    memberStep(parts),
    fixedStep(parts),
    stiffnessStep(parts),
    assemblyStep(frame, solution),
    movementStep(frame, solution),
    forceStep(solution),
    reactionStep(frame, solution, parts),
    peakStep(solution),
  ]
}

interface Part {
  bar: Bar
  k: number[][]
  fixed: number[]
}

/** Whether a load on a member is more than nothing. */
const isSomething = (load: FrameLoad) =>
  load.type === 'moment' ? load.moment !== 0 : load.right !== 0 || load.down !== 0

/** The arithmetic for single members, worked out only when asked for. */
function partsOf(frame: Frame, loads: FrameLoad[]) {
  const indexOf = new Map(frame.joints.map((joint, n) => [joint.name, n]))
  // Loads on each member, whichever way round they name it.
  const onMember = new Map<string, FrameLoad[]>()
  for (const load of loads) {
    if (load.type === 'joint') continue
    const key = [load.from, load.to].sort().join(' ')
    const own = onMember.get(key)
    if (own) own.push(load)
    else onMember.set(key, [load])
  }

  const made: Part[] = []
  const loadsOn = (n: number) => onMember.get([frame.members[n]!.from, frame.members[n]!.to].sort().join(' '))
  const part = (n: number): Part => {
    let found = made[n]
    if (!found) {
      const bar = readBar(frame.members[n]!, frame.joints, indexOf, frame.groups)
      // The solution's loads already carry any factors.
      applyLoads(loadsOn(n) ?? [], [bar], indexOf)
      found = made[n] = { bar, k: localStiffness(bar), fixed: fixedForces(bar) }
    }
    return found
  }
  return { count: frame.members.length, part, loadsOn }
}

type Parts = ReturnType<typeof partsOf>

const firstParts = ({ count, part }: Parts) => Array.from({ length: Math.min(count, SHOWN) }, (_, n) => part(n))

function loadStep({ cases, combinations }: Frame, index: number): WorkingStep {
  const factors = combinations[index]?.factors ?? []
  // Factors are written as typed, not rounded.
  const written = cases.reduce((line, { name }, n) => {
    const factor = factors[n] ?? 0
    if (factor === 0) return line
    const sign = factor < 0 ? '−' : line ? '+' : ''
    const term = `${Math.abs(factor)} × ${name}`
    return line ? `${line} ${sign} ${term}` : `${sign}${term}`
  }, '')
  return {
    title: 'The loads',
    blocks: written
      ? [{ ...equation(written), ...(written.includes('_') && { plain: true }) }, text('Each load is multiplied by its factor before solving.')]
      : [text('Every factor is zero, so there are no loads.')],
  }
}

const reactionParts: Record<FrameSupport, number> = { pin: 2, roller: 1, fixed: 3 }

function countStep({ joints }: Frame, { members, reactions, movements }: FrameSolution): WorkingStep {
  const released = members.reduce((n, bar) => n + Number(bar.releaseStart) + Number(bar.releaseEnd), 0)
  const forces = 3 * members.length - released
  const supports = reactions.reduce((n, reaction) => n + reactionParts[reaction.type], 0)
  // A turn is null only where nothing at the joint can carry a moment.
  const hinged = movements.filter(({ turn }) => turn === null).length
  const unknowns = forces + supports
  const equations = 3 * joints.length - hinged
  const degree = unknowns - equations
  return {
    title: 'Count the unknowns',
    blocks: [
      text('Each member has three unknown forces: axial force, shear and moment. A released end takes away one.'),
      equation(`Member forces: 3 × ${members.length}${released ? ` − ${released}` : ''} = ${forces}`),
      equation(`Reaction parts: ${supports}`),
      equation(`Unknowns: ${forces} + ${supports} = ${unknowns}`),
      text('Each joint gives three equations: across, up and turning.'),
      ...(hinged
        ? [
            text(
              `Where every member end is released and the support is not fixed, there is no turning equation. That is so at ${hinged === 1 ? '1 joint' : `${hinged} joints`}.`,
            ),
          ]
        : []),
      equation(`Equations: 3 × ${joints.length}${hinged ? ` − ${hinged}` : ''} = ${equations}`),
      text(
        degree === 0
          ? 'The numbers match, so the frame is statically determinate. The stiffness method works for this.'
          : `There ${degree === 1 ? 'is 1 more unknown' : `are ${degree} more unknowns`} than equations, so the frame is statically indeterminate to degree ${degree}. The stiffness method works for this too.`,
      ),
    ],
  }
}

function releasedAt({ start, end, releaseStart, releaseEnd }: Bar): string[] {
  return [...(releaseStart ? [start] : []), ...(releaseEnd ? [end] : [])]
}

function memberStep(parts: Parts): WorkingStep {
  return {
    title: 'Describe each member',
    blocks: [
      text('Each member is read from its left end, or from the bottom if it is vertical. Its direction is given by cos and sin.'),
      {
        kind: 'table',
        caption: 'Members',
        columns: ['L (m)', 'cos', 'sin', 'EA ÷ L (kN/m)', 'EI (kN·m²)', 'Released at'],
        rows: firstParts(parts).map(({ bar }) => ({
          name: nameOf(bar),
          cells: [
            format(bar.length),
            ratio(bar.cos),
            ratio(bar.sin),
            format(bar.EA / bar.length),
            format(bar.EI),
            list(releasedAt(bar)) || 'neither end',
          ],
        })),
      },
      ...rest(parts.count, 'member'),
    ],
  }
}

function fixedStep({ count, part, loadsOn }: Parts): WorkingStep {
  const title = 'Hold every joint and find the fixed-end forces'
  // A member is loaded if its loads do not cancel out.
  const loaded: Part[] = []
  let total = 0
  for (let n = 0; n < count; n++) {
    const on = loadsOn(n)
    if (!on) continue
    // Past what is shown, only count.
    if (loaded.length === SHOWN) {
      if (on.some(isSomething)) total++
      continue
    }
    const found = part(n)
    const { along, across, points, parts, moments } = found.bar.loads
    const pushes = [{ along, across }, ...points, ...parts]
    if (pushes.some((p) => p.along !== 0 || p.across !== 0) || moments.some(({ moment }) => moment !== 0)) {
      loaded.push(found)
      total++
    }
  }
  if (loaded.length === 0) {
    return { title, blocks: [text('No member carries a load, so there are no fixed-end forces.')] }
  }
  return {
    title,
    blocks: [
      text('Pretend every joint is clamped. These are the forces the clamps put on each loaded member.'),
      text('They are in the member’s own directions: axial towards its end, shear to its left, and moment anticlockwise.'),
      text('A released end cannot hold a moment, so its moment is zero and the other forces change to suit.'),
      {
        kind: 'table',
        caption: 'Fixed-end forces (kN and kN·m)',
        columns: atBothEnds('Axial', 'Shear', 'Moment'),
        rows: loaded.map(({ bar, fixed }) => ({ name: nameOf(bar), cells: fixed.map(format) })),
      },
      ...rest(total, 'loaded member'),
    ],
  }
}

function stiffnessStep(parts: Parts): WorkingStep {
  return {
    title: 'Write each member’s stiffness',
    blocks: [
      text('For a member of length L, the terms are EA/L, 12EI/L³, 6EI/L², 4EI/L and 2EI/L.'),
      text('With one end released, the bending terms become 3EI/L³, 3EI/L² and 3EI/L. With both released there is no bending stiffness.'),
      {
        kind: 'table',
        caption: 'Stiffness terms of each member',
        columns: ['EA/L (kN/m)', 'Across (kN/m)', 'Across with turn (kN)', 'Turn (kN·m)', 'Far turn (kN·m)', 'Ends'],
        rows: firstParts(parts).map(({ bar, k }) => {
          const { releaseStart, releaseEnd } = bar
          // Read the turning terms at an end that is still joined.
          const turn = releaseStart ? 5 : 2
          const used =
            releaseStart && releaseEnd
              ? 'none for bending: released at both ends'
              : releaseStart || releaseEnd
                ? `3EI/L³, 3EI/L², 3EI/L: released at ${releasedAt(bar)[0]}`
                : 'both ends rigid'
          return {
            name: nameOf(bar),
            cells: [...[k[0]![0]!, k[1]![1]!, k[1]![turn]!, k[turn]![turn]!, k[2]![5]!].map(format), used],
          }
        }),
      },
      ...rest(parts.count, 'member'),
    ],
  }
}

const dofName = ({ joints }: Frame, dof: number) => `${['u', 'v', 'θ'][dof % 3]}_${joints[Math.floor(dof / 3)]!.name}`

function assemblyStep(frame: Frame, { stiffness }: FrameSolution): WorkingStep {
  const { matrix, load: F, free } = stiffness
  const table = (): WorkingBlock => ({
    kind: 'table',
    caption: 'Stiffness of the free movements, and the load on each',
    columns: [...free.map((dof) => dofName(frame, dof)), 'Load'],
    rows: free.map((r, i) => ({
      name: dofName(frame, r),
      cells: [...matrix![i]!.map(format), format(F[r]!)],
    })),
  })
  return {
    title: 'Add the members together',
    blocks: [
      text('Each member’s stiffness is turned from its own directions into right (u), up (v) and turn (θ), using its cos and sin. Terms that share a joint are added.'),
      text('The load on each movement is the load at the joint, less the fixed-end forces turned the same way.'),
      free.length === 0
        ? text('Every joint is held, so there are no free movements.')
        : free.length > WIDEST_TABLE
          ? text(`There are ${free.length} equations, too many to show as a table.`)
          : table(),
    ],
  }
}

function movementStep({ joints }: Frame, { movements }: FrameSolution): WorkingStep {
  return {
    title: 'Solve for the movements',
    blocks: [
      text('Stiffness × movement = load. Solving those equations gives the movement of each joint.'),
      {
        kind: 'table',
        caption: 'Joint movements',
        columns: ['u (mm)', 'v (mm)', 'θ (10⁻³ rad)'],
        rows: joints.slice(0, SHOWN).map(({ name, support }, n) => {
          const { right, up, turn } = movements[n]!
          return {
            name,
            cells: [
              support === 'pin' || support === 'fixed' ? 'held' : format(right * 1000),
              support ? 'held' : format(up * 1000),
              support === 'fixed' ? 'held' : turn === null ? 'free' : format(turn * 1000),
            ],
          }
        }),
      },
      ...rest(joints.length, 'joint'),
    ],
  }
}

/** Just inside each end, as on the diagrams. */
function endValues(member: SolvedFrameBar): string[] {
  const values = [frameValuesAt(member, 0).right, frameValuesAt(member, member.length).left]
  return values.flatMap(({ N, V, M }) => [format(N), format(V), format(M)])
}

function forceStep({ members }: FrameSolution): WorkingStep {
  return {
    title: 'Find the member forces',
    blocks: [
      text('For each member, force at its ends = stiffness × movement + fixed-end force.'),
      text('Here they use the signs of the diagrams. Tension is positive. Shear is positive when the force on the part already passed acts to the member’s left. Moment is positive with tension on the underside, or the right side if vertical.'),
      {
        kind: 'table',
        caption: 'Member forces (kN and kN·m)',
        columns: atBothEnds('N', 'V', 'M'),
        rows: members.slice(0, SHOWN).map((bar) => ({ name: nameOf(bar), cells: endValues(bar) })),
      },
      ...rest(members.length, 'member'),
    ],
  }
}

function reactionStep(frame: Frame, { reactions, loads, movements }: FrameSolution, { part }: Parts): WorkingStep {
  // The members at each support shown, and the load on each joint.
  const at = new Map(reactions.slice(0, SHOWN).map(({ joint }): [string, number[]] => [joint, []]))
  frame.members.forEach(({ from, to }, n) => {
    at.get(from)?.push(n)
    at.get(to)?.push(n)
  })
  const onJoint = new Map<string, [number, number, number]>()
  for (const load of loads) {
    if (load.type !== 'joint') continue
    const [right, up, moment] = onJoint.get(load.joint) ?? [0, 0, 0]
    onJoint.set(load.joint, [right + load.right, up - load.down, moment + load.moment])
  }

  // The force on one end of a member, turned into right, up and turn.
  const forceAt = (n: number, joint: string) => {
    const { bar, k, fixed } = part(n)
    const T = rotation(bar.cos, bar.sin)
    const moved = times(
      T,
      bar.dofs.map((dof) => {
        const at = movements[Math.floor(dof / 3)]!
        return [at.right, at.up, at.turn ?? 0][dof % 3]!
      }),
    )
    const [N1, V1, M1, N2, V2, M2] = times(k, moved).map((force, r) => force + fixed[r]!) as [
      number, number, number, number, number, number,
    ]
    const turned = (N: number, V: number, M: number) => [N * bar.cos - V * bar.sin, N * bar.sin + V * bar.cos, M]
    return bar.start === joint ? turned(N1, V1, M1) : turned(N2, V2, M2)
  }

  const equations = reactions.slice(0, SHOWN).flatMap(({ joint, type, right, up, moment }) => {
    const here = at.get(joint)!.map((n) => forceAt(n, joint))
    const applied = onJoint.get(joint) ?? [0, 0, 0]
    const show = (symbol: string, part: 0 | 1 | 2, value: number, unit: string) => {
      const terms = here.map((force) => ({ value: force[part]! }))
      const long = more(terms) ? `${sum(shown(terms))}${more(terms)}` : sum([...terms, { value: -applied[part] }])
      const short = format(value)
      return equation(`${symbol} = ${long === short ? '' : `${long} = `}${short} ${unit}`)
    }
    return [
      ...(type === 'roller' ? [] : [show(`${joint}_x`, 0, right, 'kN')]),
      show(`${joint}_y`, 1, up, 'kN'),
      ...(type === 'fixed' ? [show(`M_${joint}`, 2, moment, 'kN·m')] : []),
    ]
  })

  return {
    title: 'Find the reactions',
    blocks: [
      text(
        `At each support, add the forces at the member ends there, turned into the frame’s directions, and take away any load on the joint.${frame.joints.some((j) => j.support === 'fixed') ? ' A fixed support also gives a moment.' : ''}`,
      ),
      ...equations,
      ...rest(reactions.length, 'support'),
    ],
  }
}

/** Where shear passes through zero inside a member, measured from its start. */
function shearZeros(member: SolvedFrameBar): { x: number; M: number }[] {
  const tiny = 5e-7
  const zeros: { x: number; M: number }[] = []
  member.segments.forEach((segment, n) => {
    const { x0, x1, V0, w } = segment
    if (n > 0) {
      const { left, right } = frameValuesAt(member, x0)
      const jumps = left.V * right.V < 0 && Math.min(Math.abs(left.V), Math.abs(right.V)) > tiny
      // A break under a uniform load can fall exactly where the shear is zero.
      const touches = w !== 0 && Math.abs(left.V) <= tiny && Math.abs(right.V) <= tiny
      if (jumps || touches) zeros.push({ x: x0, M: right.M })
    }
    if (w === 0) return
    const x = x0 + V0 / w
    if (x > x0 + 1e-9 && x < x1 - 1e-9) zeros.push({ x, M: frameValuesAt(member, x).right.M })
  })
  return zeros
}

function peakStep(solution: FrameSolution): WorkingStep {
  const found = solution.members.flatMap((member) => shearZeros(member).map((zero) => ({ member, ...zero })))
  const zeros = found
    .slice(0, SHOWN)
    .map(({ member, x, M }) =>
      equation(`${nameOf(member)}: shear passes through zero ${format(x)} m from ${member.start}, where M = ${format(M)} kN·m`),
    )
  const { moment } = findFramePeaks(solution)
  const largest = () => {
    if (!moment) return text('The bending moment is zero everywhere.')
    const member = solution.members[moment.member]!
    return text(
      `Largest moment on the frame: ${format(moment.value)} kN·m in ${nameOf(member)}, ${format(moment.x)} m from ${member.start}.`,
    )
  }
  return {
    title: 'Find the largest moment',
    blocks: [
      text('The bending moment peaks where the shear passes through zero, at an applied moment, or at an end of a member.'),
      ...zeros,
      ...rest(found.length, 'point'),
      largest(),
    ],
  }
}
