// "Show me how": the written working behind a solution. Statically determinate
// beams use equilibrium alone; the rest show the stiffness method.
import { fixedEndForces } from './fixedEnd'
import { format } from './format'
import { memberStiffness } from './terms'
import type { Beam, Load, Model, Reaction, Segment, Solution } from './types'
import { after, equation, more, rest, shown, SHOWN, sum, text, type Term, type WorkingBlock, type WorkingStep } from './writing'

export interface Working {
  isDeterminate: boolean
  steps: WorkingStep[]
}

/** A, B, C… in order along the beam. Node 27 onwards is A2, B2… */
export function nodeName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26))
  return index < 26 ? letter : `${letter}${Math.floor(index / 26) + 1}`
}

/** Wider than this, the table of free movements cannot be read. */
const WIDEST_TABLE = 30

/** Node numbers by position, so none is searched for. */
const nodeNumbers = (model: Model) => new Map(model.nodes.map((node, n) => [node.x, n]))

export function explain(beam: Beam, solution: Solution): Working {
  const { reactions } = solution
  const unknowns = reactions.length + reactions.filter((r) => r.type === 'fixed').length
  const isDeterminate = unknowns === 2
  return {
    isDeterminate,
    steps: [
      ...(isDeterminate ? equilibriumSteps(beam, solution) : stiffnessSteps(beam, solution, unknowns)),
      sectionStep(beam, solution),
      peakStep(solution),
    ],
  }
}

/** Names the unknown force, and moment if any, at each support. */
const unknownNames = (at: Map<number, number>, reactions: Reaction[]) =>
  reactions.flatMap((r) => {
    const name = nodeName(at.get(r.x)!)
    return r.type === 'fixed' ? [`R_${name}`, `M_${name}`] : [`R_${name}`]
  })

// --- Statically determinate: two unknowns, two equations ---

function equilibriumSteps(beam: Beam, solution: Solution): WorkingStep[] {
  const { model, reactions } = solution
  const at = nodeNumbers(model)
  const names = unknownNames(at, reactions)
  const first = reactions[0]!
  const A = nodeName(at.get(first.x)!)

  const forces = beam.loads.flatMap((load) => {
    if (load.type === 'point') return [{ size: load.P, x: load.x }]
    if (load.type === 'udl') return [{ size: load.w * (load.end - load.start), x: (load.start + load.end) / 2 }]
    return []
  })
  const applied = beam.loads.flatMap((load) => (load.type === 'moment' ? [load.M] : []))
  // Turning effects about the first support, anticlockwise positive.
  const turning: Term[] = [
    ...forces.map(({ size, x }): Term => {
      const arm = x - first.x
      return { value: arm === 0 ? 0 : -size * Math.sign(arm), tail: ` × ${format(Math.abs(arm))}` }
    }),
    ...applied.map((value) => ({ value })),
  ]
  const totalTurning =
    applied.reduce((total, M) => total + M, 0) - forces.reduce((total, f) => total + f.size * (f.x - first.x), 0)
  const totalLoad = forces.reduce((total, f) => total + f.size, 0)

  const steps: WorkingStep[] = [
    {
      title: 'Count the unknowns',
      blocks: [
        text(`The supports give two unknowns: ${names.join(' and ')}.`),
        text('Equilibrium gives two equations: vertical forces and moments. That is enough, so the beam is statically determinate.'),
        text('Nothing pushes sideways, so there is no horizontal reaction.'),
      ],
    },
  ]

  const udls = beam.loads.filter((load) => load.type === 'udl')
  if (udls.length > 0) {
    steps.push({
      title: 'Replace each distributed load by one force',
      blocks: [
        text('For the reactions, a distributed load acts like a single force at its middle.'),
        ...udls.slice(0, SHOWN).map((load) =>
          equation(
            `W = ${format(load.w)} × ${format(load.end - load.start)} = ${format(load.w * (load.end - load.start))} kN at x = ${format((load.start + load.end) / 2)} m`,
          ),
        ),
        ...rest(udls.length, 'distributed load'),
      ],
    })
  }

  const second = reactions[1]
  const loadTerms = forces.map((f) => ({ value: -f.size }))
  if (second) {
    const B = nodeName(at.get(second.x)!)
    const span = second.x - first.x
    const RB = -totalTurning / span
    const RA = totalLoad - RB
    steps.push(
      {
        title: `Take moments about ${A}`,
        blocks: [
          text(`R_${A} passes through ${A}, so it drops out. Anticlockwise is positive.`),
          equation(`${after(`R_${B} × ${format(span)}`, shown(turning))}${more(turning)} = 0`),
          equation(`R_${B} = ${format(RB)} kN`),
          ...downward(RB, B),
        ],
      },
      {
        title: 'Add up the vertical forces',
        blocks: [
          text('Upward is positive.'),
          equation(`${after(`R_${A} + R_${B}`, shown(loadTerms))}${more(loadTerms)} = 0`),
          equation(`R_${A} = ${upwardSum(forces, -RB)} = ${format(RA)} kN`),
          ...downward(RA, A),
        ],
      },
    )
  } else {
    steps.push(
      {
        title: 'Add up the vertical forces',
        blocks: [
          text('Upward is positive.'),
          equation(`${after(`R_${A}`, shown(loadTerms))}${more(loadTerms)} = 0`),
          equation(`R_${A} = ${format(totalLoad)} kN`),
          ...downward(totalLoad, A),
        ],
      },
      {
        title: `Take moments about ${A}`,
        blocks: [
          text('Anticlockwise is positive.'),
          equation(`${after(`M_${A}`, shown(turning))}${more(turning)} = 0`),
          equation(`M_${A} = ${format(-totalTurning)} kN·m`),
        ],
      },
    )
  }
  return steps
}

/** The loads added up, then the other reaction taken off. */
function upwardSum(forces: { size: number }[], other: number): string {
  const loads = forces.map((f) => ({ value: f.size }))
  if (!more(loads)) return sum([...loads, { value: other }])
  return after(`${sum(shown(loads))} + …`, [{ value: other }])
}

const downward = (force: number, name: string): WorkingBlock[] =>
  force < -5e-7 ? [text(`The minus sign means the support at ${name} pulls the beam down.`)] : []

// --- Statically indeterminate: the direct stiffness method ---

function stiffnessSteps(beam: Beam, solution: Solution, unknowns: number): WorkingStep[] {
  const { model, reactions, stiffness, displacements } = solution
  const { matrix, load: F, free } = stiffness
  const { nodes, members } = model
  const extra = unknowns - 2
  const at = nodeNumbers(model)
  const names = unknownNames(at, reactions)
  const dofName = (dof: number) => `${dof % 2 === 0 ? 'v' : 'θ'}_${nodeName(Math.floor(dof / 2))}`
  const memberName = (i: number, j: number) => nodeName(i) + nodeName(j)
  const EI = members[0]!.EI

  const steps: WorkingStep[] = [
    {
      title: 'Count the unknowns',
      blocks: [
        text(`The supports give ${unknowns} unknowns: ${names.slice(0, SHOWN).join(', ')}${names.length > SHOWN ? ', …' : ''}.`),
        ...rest(names.length, 'unknown'),
        text(
          `Equilibrium gives only two equations, so the beam is statically indeterminate to degree ${extra}. The way the beam bends supplies the rest, using the stiffness method.`,
        ),
      ],
    },
    {
      title: 'Split the beam into members',
      blocks: [
        text('Put a node at each end and each support. Every node can move up (v) and turn (θ) unless a support stops it.'),
        equation(`EI = ${format(beam.E)} GPa × ${beam.I} m⁴ = ${format(EI)} kN·m²`),
        {
          kind: 'table',
          caption: 'Nodes',
          columns: ['x (m)', 'v', 'θ'],
          rows: nodes.slice(0, SHOWN).map((node, n) => ({
            name: nodeName(n),
            cells: [
              format(node.x),
              node.restraints.uy ? 'held' : 'free',
              node.restraints.rz ? 'held' : 'free',
            ],
          })),
        },
        ...rest(nodes.length, 'node'),
      ],
    },
    {
      title: 'Hold every node and find the fixed-end forces',
      blocks: [
        text('Pretend every node is clamped. These are the forces the clamps need, for each member. Upward and anticlockwise are positive.'),
        {
          kind: 'table',
          caption: 'Fixed-end forces (left end, then right end)',
          columns: ['V left (kN)', 'M left (kN·m)', 'V right (kN)', 'M right (kN·m)'],
          rows: members.slice(0, SHOWN).map((member) => ({
            name: memberName(member.i, member.j),
            cells: member.loads
              .map((load) => fixedEndForces(load, member.length))
              .reduce<number[]>((total, forces) => total.map((f, n) => f + forces[n]!), [0, 0, 0, 0])
              .map(format),
          })),
        },
        ...rest(members.length, 'member'),
      ],
    },
    {
      title: 'Write each member’s stiffness',
      blocks: [
        text('For a member of length L, the terms are 12EI/L³, 6EI/L², 4EI/L and 2EI/L.'),
        ...members.slice(0, SHOWN).map((member): WorkingBlock => {
          const names = [2 * member.i, 2 * member.i + 1, 2 * member.j, 2 * member.j + 1].map(dofName)
          return {
            kind: 'table',
            caption: `Member ${memberName(member.i, member.j)}, L = ${format(member.length)} m`,
            columns: names,
            rows: memberStiffness(EI, member.length).map((row, r) => ({ name: names[r]!, cells: row.map(format) })),
          }
        }),
        ...rest(members.length, 'member'),
      ],
    },
  ]

  if (free.length === 0) {
    steps.push({
      title: 'Find the movements',
      blocks: [text('Every node is held, so none of them move. The fixed-end forces are already the answer.')],
    })
  } else {
    steps.push(
      {
        title: 'Add the members together',
        blocks: [
          text('Add up the stiffness terms that share a node. Keep only the free movements, since the held ones are zero. The load on each is its fixed-end force with the sign reversed.'),
          free.length > WIDEST_TABLE
            ? text(`There are ${free.length} equations, too many to show as a table.`)
            : {
                kind: 'table',
                caption: 'Stiffness of the free movements, and the load on each',
                columns: [...free.map(dofName), 'Load'],
                rows: free.map((r, i) => ({
                  name: dofName(r),
                  cells: [...matrix![i]!.map(format), format(F[r]!)],
                })),
              },
        ],
      },
      {
        title: 'Solve for the movements',
        blocks: [
          text('Stiffness × movement = load. Solving those equations gives:'),
          ...free.slice(0, SHOWN).map((dof) =>
            equation(
              dof % 2 === 0
                ? `${dofName(dof)} = ${format(displacements[dof]! * 1000)} mm`
                : `${dofName(dof)} = ${format(displacements[dof]! * 1000)} × 10⁻³ rad`,
            ),
          ),
          ...rest(free.length, 'movement'),
        ],
      },
    )
  }

  steps.push({
    title: 'Find the reactions',
    blocks: [
      text('At each held movement, the reaction is the force from the bent beam (stiffness × movement) plus the fixed-end force.'),
      ...reactions.slice(0, SHOWN).flatMap((reaction) => {
        const node = at.get(reaction.x)!
        const show = (symbol: string, dof: number, value: number, unit: string) => {
          // At a held movement, stiffness × movement is the reaction plus the load.
          const bending = value + F[dof]!
          const fixed = -F[dof]!
          const plus = fixed < -5e-7 ? `− ${format(-fixed)}` : `+ ${format(fixed)}`
          return equation(`${symbol}_${nodeName(node)} = ${format(bending)} ${plus} = ${format(value)} ${unit}`)
        }
        return [
          show('R', 2 * node, reaction.force, 'kN'),
          ...(reaction.type === 'fixed' ? [show('M', 2 * node + 1, reaction.moment, 'kN·m')] : []),
        ]
      }),
      ...rest(reactions.length, 'support'),
    ],
  })
  return steps
}

// --- Shared: section equations and peaks ---

/** Everything left of a section in this segment, as terms in x. */
function sectionTerms(loads: Load[], reactions: Reaction[], segment: Segment): { V: Term[]; M: Term[] } {
  const arm = (a: number) => (a === 0 ? 'x' : `(x − ${format(a)})`)
  const V: Term[] = []
  const M: Term[] = []
  for (const r of reactions) {
    if (r.x > segment.x0) continue
    V.push({ value: r.force })
    M.push({ value: -r.moment }, { value: r.force, tail: arm(r.x) })
  }
  for (const load of loads) {
    if (load.type === 'udl') {
      if (load.start > segment.x0) continue
      if (load.end >= segment.x1) {
        V.push({ value: -load.w, tail: arm(load.start) })
        M.push({ value: -load.w / 2, tail: `${arm(load.start)}²` })
      } else {
        const W = load.w * (load.end - load.start)
        V.push({ value: -W })
        M.push({ value: -W, tail: arm((load.start + load.end) / 2) })
      }
    } else if (load.x <= segment.x0) {
      if (load.type === 'point') {
        V.push({ value: -load.P })
        M.push({ value: -load.P, tail: arm(load.x) })
      } else {
        M.push({ value: -load.M })
      }
    }
  }
  return { V, M }
}

/** The same shear and moment multiplied out: coefficients of 1, x and x². */
export function polynomials({ x0, V0, M0, w }: Segment): { V: [number, number]; M: [number, number, number] } {
  return {
    V: [V0 + w * x0, -w],
    M: [M0 - V0 * x0 - (w * x0 * x0) / 2, V0 + w * x0, -w / 2],
  }
}

function sectionStep(beam: Beam, { segments, reactions }: Solution): WorkingStep {
  const write = (name: string, terms: Term[], coefficients: number[]) => {
    const long = `${sum(shown(terms))}${more(terms)}`
    const powers = ['', 'x', 'x²']
    const short = sum(coefficients.map((value, n) => ({ value, tail: powers[n]! })))
    return equation(long === short ? `${name} = ${long}` : `${name} = ${long} = ${short}`)
  }
  return {
    title: 'Cut the beam and write section equations',
    blocks: [
      text('Cut the beam at x and keep the left part. V is the total upward force on it, and M is the moment those forces cause at the cut, sagging positive.'),
      ...segments.slice(0, SHOWN).flatMap((segment) => {
        const terms = sectionTerms(beam.loads, reactions, segment)
        const simple = polynomials(segment)
        return [
          text(`From x = ${format(segment.x0)} to ${format(segment.x1)} m:`),
          write('V', terms.V, simple.V),
          write('M', terms.M, simple.M),
        ]
      }),
      ...rest(segments.length, 'segment'),
    ],
  }
}

function peakStep({ segments, extremes }: Solution): WorkingStep {
  const blocks: WorkingBlock[] = [
    text('The bending moment peaks where the shear is zero or changes sign, at an applied moment, or at an end of the beam.'),
  ]
  // Inside the segment by more than rounding, so shear that is zero at an end
  // is not written up as a place where it passes through zero.
  const zeros = segments.filter(({ x0, x1, V0, w }) => x0 + V0 / w > x0 + 1e-9 && x0 + V0 / w < x1 - 1e-9)
  for (const segment of zeros.slice(0, SHOWN)) {
    const { x0, V0, w } = segment
    const x = x0 + V0 / w
    const [constant, slope] = polynomials(segment).V
    const M = segment.M0 + (V0 * (x - x0)) / 2
    blocks.push(
      equation(`${sum([{ value: constant }, { value: slope, tail: 'x' }])} = 0, so x = ${format(x)} m, where M = ${format(M)} kN·m`),
    )
  }
  blocks.push(...rest(zeros.length, 'segment'))
  const { maxM, minM } = extremes
  if (maxM.value > 5e-7) {
    blocks.push(text(`Largest sagging moment: ${format(maxM.value)} kN·m at x = ${format(maxM.x)} m.`))
  }
  if (minM.value < -5e-7) {
    blocks.push(text(`Largest hogging moment: ${format(minM.value)} kN·m at x = ${format(minM.x)} m.`))
  }
  if (blocks.length === 1) blocks.push(text('Here the bending moment is zero everywhere.'))
  return { title: 'Find the largest bending moment', blocks }
}
