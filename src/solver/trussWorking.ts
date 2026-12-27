// "Show me how" for trusses: the method of joints, one joint at a time. If it
// cannot find every force, the stiffness method is shown instead.
import { format } from './format'
import { direction } from './layout'
import type { Bar, Joint, Truss, TrussSolution } from './trussTypes'
import { after, equation, sum, text, type Term, type WorkingBlock, type WorkingStep } from './writing'

export interface TrussWorking {
  method: 'joints' | 'stiffness'
  steps: WorkingStep[]
}

export function explainTruss(truss: Truss, solution: TrussSolution): TrussWorking {
  if (!solution.isDeterminate) {
    return { method: 'stiffness', steps: [countStep(truss, solution, false), ...stiffnessSteps(truss, solution)] }
  }
  const joints = methodOfJoints(truss)
  return joints
    ? { method: 'joints', steps: [countStep(truss, solution, true), ...joints] }
    : { method: 'stiffness', steps: [countStep(truss, solution, false), ...stiffnessSteps(truss, solution)] }
}

const barName = ({ from, to }: Bar) => from + to
const forceName = (bar: Bar) => `F_${barName(bar)}`
const nature = (force: number) =>
  Math.abs(force) < 5e-7 ? ' (zero-force member)' : force > 0 ? ' kN (tension)' : ' kN (compression)'

/** The unknown parts of each support's reaction: a pin has two, a roller one. */
const reactionNames = ({ name, support }: Joint) =>
  support === 'pin' ? [`${name}_x`, `${name}_y`] : support === 'roller' ? [`${name}_y`] : []

function countStep({ joints, members }: Truss, { isDeterminate }: TrussSolution, jointsWork: boolean): WorkingStep {
  const reactions = joints.flatMap(reactionNames)
  const unknowns = members.length + reactions.length
  const equations = 2 * joints.length
  const extra = unknowns - equations
  return {
    title: 'Count the unknowns',
    blocks: [
      text(
        `There are ${members.length} member forces and ${reactions.length} reaction parts (${reactions.join(', ')}), so ${unknowns} unknowns.`,
      ),
      text(`Each joint gives two equations, across and up. ${joints.length} joints give ${equations}.`),
      !isDeterminate
        ? text(
            `There ${extra === 1 ? 'is 1 more unknown' : `are ${extra} more unknowns`} than equations, so the truss is statically indeterminate and joints alone are not enough. How much each member stretches supplies the rest, using the stiffness method.`,
          )
        : jointsWork
          ? text('The numbers match, so the truss is statically determinate and can be solved one joint at a time.')
          : text(
              'The numbers match, so the truss is statically determinate. But at some point every joint left has more than two unknowns, so it cannot be solved one joint at a time. The stiffness method finds all the forces at once.',
            ),
    ],
  }
}

// --- Method of joints ---

/** Something unknown at a joint, and its direction there. */
interface Unknown {
  symbol: string
  cos: number
  sin: number
  isMember: boolean
}

/** Works through the joints, or returns null if it gets stuck. */
function methodOfJoints(truss: Truss): WorkingStep[] | null {
  const known = new Map<string, number>()
  const steps = supportSteps(truss, known)
  const byName = new Map(truss.joints.map((joint) => [joint.name, joint]))
  const waiting = new Set(truss.joints)

  const unknownsAt = (joint: Joint): Unknown[] => {
    const members = truss.members.flatMap((bar): Unknown[] => {
      const other = bar.from === joint.name ? bar.to : bar.to === joint.name ? bar.from : null
      if (other === null) return []
      const { cos, sin } = direction(joint, byName.get(other)!)
      return [{ symbol: forceName(bar), cos, sin, isMember: true }]
    })
    const reactions = reactionNames(joint).map(
      (symbol): Unknown => ({
        symbol,
        cos: symbol.endsWith('x') ? 1 : 0,
        sin: symbol.endsWith('y') ? 1 : 0,
        isMember: false,
      }),
    )
    return [...members, ...reactions]
  }

  while (waiting.size > 0) {
    const next = [...waiting]
      .map((joint) => {
        const all = unknownsAt(joint)
        return { joint, all, open: all.filter(({ symbol }) => !known.has(symbol)) }
      })
      .filter(({ open }) => open.length <= 2 && isSolvable(open))
      // A joint with something left to find comes before one that only checks.
      .sort((a, b) => Number(a.open.length === 0) - Number(b.open.length === 0))[0]
    if (!next) return null
    waiting.delete(next.joint)
    if (next.open.length > 0) {
      const isFirst = !steps.some((step) => step.title.startsWith('Joint'))
      steps.push(jointStep(next.joint, next.all, next.open, known, isFirst))
    }
    if (next.open.length === 0 && waiting.size === 0) steps.push(checkStep(next.joint))
  }
  return steps
}

/** Two unknowns in one straight line cannot be told apart. */
const isSolvable = ([a, b]: Unknown[]) => !a || !b || Math.abs(a.cos * b.sin - a.sin * b.cos) > 1e-9

/**
 * With one pin and one roller, the whole truss in balance gives all three
 * reactions. With more, they come out of the joints along the way.
 */
function supportSteps({ joints }: Truss, known: Map<string, number>): WorkingStep[] {
  const held = joints.filter((joint) => joint.support)
  const pin = held.find((joint) => joint.support === 'pin')!
  const roller = held.find((joint) => joint.support === 'roller')
  if (held.length !== 2 || !roller) return []

  const loaded = joints.filter((joint) => joint.right !== 0 || joint.down !== 0)
  const span = roller.x - pin.x
  // Turning effects about the pin, anticlockwise positive.
  const turning = loaded.flatMap((joint): Term[] => {
    const [dx, dy] = [joint.x - pin.x, joint.y - pin.y]
    return [
      { value: dx === 0 ? 0 : -joint.down * Math.sign(dx), tail: ` × ${format(Math.abs(dx))}` },
      { value: dy === 0 ? 0 : -joint.right * Math.sign(dy), tail: ` × ${format(Math.abs(dy))}` },
    ]
  })
  const total = loaded.reduce((all, j) => all - j.down * (j.x - pin.x) - j.right * (j.y - pin.y), 0)
  const rightward = loaded.reduce((all, joint) => all + joint.right, 0)
  const downward = loaded.reduce((all, joint) => all + joint.down, 0)
  const rollerUp = -total / span
  known.set(`${roller.name}_y`, rollerUp)
  known.set(`${pin.name}_x`, -rightward)
  known.set(`${pin.name}_y`, downward - rollerUp)

  const loads = (part: 'right' | 'down', sign: number) => loaded.map((joint) => ({ value: sign * joint[part] }))
  return [
    {
      title: 'Find the reactions',
      blocks: [
        text(`Look at the whole truss. Take moments about ${pin.name}, anticlockwise positive:`),
        equation(`${after(`${span < 0 ? '−' : ''}${roller.name}_y × ${format(Math.abs(span))}`, turning)} = 0`),
        equation(`${roller.name}_y = ${format(rollerUp)} kN`),
        text('Add up the forces across, right positive, then up:'),
        equation(`${after(`${pin.name}_x`, loads('right', 1))} = 0, so ${pin.name}_x = ${format(-rightward)} kN`),
        equation(
          `${after(`${pin.name}_y + ${roller.name}_y`, loads('down', -1))} = 0, so ${pin.name}_y = ${format(downward - rollerUp)} kN`,
        ),
      ],
    },
  ]
}

function jointStep(joint: Joint, all: Unknown[], open: Unknown[], known: Map<string, number>, isFirst: boolean): WorkingStep {
  const load = { across: joint.right, up: -joint.down }
  const settled = all.filter(({ symbol }) => known.has(symbol))
  const rest = (part: 'cos' | 'sin', from: number) =>
    settled.reduce((total, item) => total + known.get(item.symbol)! * item[part], from)
  const across = rest('cos', load.across)
  const up = rest('sin', load.up)

  const [a, b] = open as [Unknown, Unknown | undefined]
  if (b) {
    const d = a.cos * b.sin - a.sin * b.cos
    known.set(a.symbol, (-across * b.sin + up * b.cos) / d)
    known.set(b.symbol, (-up * a.cos + across * a.sin) / d)
  } else {
    known.set(a.symbol, Math.abs(a.cos) > Math.abs(a.sin) ? -across / a.cos : -up / a.sin)
  }

  const write = (part: 'cos' | 'sin', loadPart: number) => {
    const unknown = open
      .filter((item) => Math.abs(item[part]) > 1e-9)
      .map((item) => ({ isMinus: item[part] < 0, words: item.symbol + times(Math.abs(item[part])) }))
      .reduce(
        (line, { isMinus, words }) => (line ? `${line} ${isMinus ? '−' : '+'} ${words}` : `${isMinus ? '−' : ''}${words}`),
        '',
      )
    const terms = [
      ...settled.map((item) => ({
        value: Math.abs(item[part]) < 1e-9 ? 0 : known.get(item.symbol)! * Math.sign(item[part]),
        tail: times(Math.abs(item[part])),
      })),
      { value: loadPart },
    ]
    return `${unknown ? after(unknown, terms) : sum(terms)} = 0`
  }

  return {
    title: `Joint ${joint.name}`,
    blocks: [
      ...(isFirst ? [text('Treat every member as pulling away from the joint, so tension is positive. Do the same at each joint.')] : []),
      text(`Unknown here: ${open.map(({ symbol }) => symbol).join(' and ')}.`),
      equation(`Across: ${write('cos', load.across)}`),
      equation(`Up: ${write('sin', load.up)}`),
      ...open.map(({ symbol, isMember }) => {
        const value = known.get(symbol)!
        return equation(`${symbol} = ${format(value)}${isMember ? nature(value) : ' kN'}`)
      }),
    ],
  }
}

const checkStep = (joint: Joint): WorkingStep => ({
  title: `Joint ${joint.name}`,
  blocks: [text(`Everything at ${joint.name} is already known. Its forces add up to zero, which checks the work.`)],
})

/** " × 0.832", or nothing when multiplying by one. */
const times = (factor: number) => (Math.abs(factor - 1) < 1e-9 ? '' : ` × ${slope(factor)}`)
const slope = (value: number) => {
  const size = String(Number(Math.abs(value).toFixed(3)))
  return value < 0 && size !== '0' ? `−${size}` : size
}

// --- Stiffness method ---

function stiffnessSteps(truss: Truss, solution: TrussSolution): WorkingStep[] {
  const { joints } = truss
  const { members, displacements, reactions, EA } = solution
  const { K, F, free } = solution.stiffness
  const dofName = (dof: number) => `${dof % 2 === 0 ? 'u' : 'v'}_${joints[Math.floor(dof / 2)]!.name}`
  const moved = displacements.flatMap(({ right, up }) => [right, up])
  const at = new Map(joints.map((joint, n) => [joint.name, n]))

  const steps: WorkingStep[] = [
    {
      title: 'Find each member’s stiffness',
      blocks: [
        text('A member stretches by its force × L ÷ EA, so its stiffness is EA ÷ L. Its direction is given by cos and sin.'),
        equation(`EA = ${format(truss.E)} GPa × ${format(truss.A)} mm² = ${format(EA)} kN`),
        {
          kind: 'table',
          caption: 'Members',
          columns: ['L (m)', 'cos', 'sin', 'EA ÷ L (kN/m)'],
          rows: members.map((bar) => ({
            name: barName(bar),
            cells: [format(bar.length), slope(bar.cos), slope(bar.sin), format(EA / bar.length)],
          })),
        },
      ],
    },
  ]

  if (free.length === 0) {
    steps.push({
      title: 'Find the movements',
      blocks: [text('Every joint is held, so none of them move and no member stretches.')],
    })
  } else {
    steps.push(
      {
        title: 'Add the members together',
        blocks: [
          text('Each joint can move right (u) and up (v), unless a support stops it. A member adds EA ÷ L × cos² for u, × sin² for v, and × cos × sin between them, at both its ends. The same terms with the sign reversed link one end to the other.'),
          {
            kind: 'table',
            caption: 'Stiffness of the free movements (kN/m), and the load on each (kN)',
            columns: [...free.map(dofName), 'Load'],
            rows: free.map((r) => ({
              name: dofName(r),
              cells: [...free.map((c) => format(K[r]![c]!)), format(F[r]!)],
            })),
          },
        ],
      },
      {
        title: 'Solve for the movements',
        blocks: [
          text('Stiffness × movement = load. Solving those equations gives:'),
          ...free.map((dof) => equation(`${dofName(dof)} = ${format(moved[dof]! * 1000)} mm`)),
        ],
      },
    )
  }

  steps.push(
    {
      title: 'Find the member forces',
      blocks: [
        text('A member’s stretch is how far its ends move apart along its own line. Force = stiffness × stretch.'),
        ...members.map((bar) => {
          const [i, j] = [displacements[at.get(bar.from)!]!, displacements[at.get(bar.to)!]!]
          const stretch = (j.right - i.right) * bar.cos + (j.up - i.up) * bar.sin
          return equation(
            `${forceName(bar)} = ${format(EA / bar.length)} kN/m × ${format(stretch * 1000)} mm ÷ 1,000 = ${format(bar.force)}${nature(bar.force)}`,
          )
        }),
      ],
    },
    {
      title: 'Find the reactions',
      blocks: [
        text('At each support, the reaction balances the members and any load there.'),
        ...reactions.flatMap((reaction): WorkingBlock[] => {
          const joint = joints[at.get(reaction.joint)!]!
          const pulls = members.flatMap((bar) => {
            if (bar.from === joint.name) return [{ force: bar.force, cos: bar.cos, sin: bar.sin }]
            if (bar.to === joint.name) return [{ force: bar.force, cos: -bar.cos, sin: -bar.sin }]
            return []
          })
          const show = (symbol: string, part: 'cos' | 'sin', loadPart: number, value: number) => {
            const terms = pulls.map((pull) => ({
              value: Math.abs(pull[part]) < 1e-9 ? 0 : -pull.force * Math.sign(pull[part]),
              tail: times(Math.abs(pull[part])),
            }))
            const long = sum([...terms, { value: loadPart }])
            const short = format(value)
            return equation(`${symbol} = ${long === short ? '' : `${long} = `}${short} kN`)
          }
          return [
            ...(reaction.type === 'pin' ? [show(`${joint.name}_x`, 'cos', -joint.right, reaction.right)] : []),
            show(`${joint.name}_y`, 'sin', joint.down, reaction.up),
          ]
        }),
      ],
    },
  )
  return steps
}
