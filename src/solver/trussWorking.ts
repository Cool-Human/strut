// "Show me how" for trusses: the method of joints, one joint at a time. If it
// cannot find every force, the stiffness method is shown instead.
import { format } from './format'
import { direction } from './layout'
import type { Bar, Joint, Truss, TrussSolution } from './trussTypes'
import { after, equation, more, ratio, rest, shown, SHOWN, sum, text, type Term, type WorkingBlock, type WorkingStep } from './writing'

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

/** Wider than this, the table of free movements cannot be read. */
const WIDEST_TABLE = 30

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
        `There are ${members.length} member forces and ${reactions.length} reaction parts (${reactions.slice(0, SHOWN).join(', ')}${reactions.length > SHOWN ? ', …' : ''}), so ${unknowns} unknowns.`,
      ),
      ...rest(reactions.length, 'reaction part'),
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

/**
 * Works through the joints, or returns null if it gets stuck. After the first
 * joints it only follows which forces become known, to see whether it sticks.
 */
function methodOfJoints(truss: Truss): WorkingStep[] | null {
  const { joints } = truss
  const known = new Map<string, number>()
  const steps = supportSteps(truss, known)
  const byName = new Map(joints.map((joint) => [joint.name, joint]))
  const numberOf = new Map(joints.map((joint, n) => [joint.name, n]))
  const barsAt = new Map(joints.map((joint): [string, Bar[]] => [joint.name, []]))
  for (const bar of truss.members) {
    barsAt.get(bar.from)!.push(bar)
    barsAt.get(bar.to)!.push(bar)
  }

  const unknownsAt = (joint: Joint): Unknown[] => {
    const members = barsAt.get(joint.name)!.map((bar): Unknown => {
      const { cos, sin } = direction(joint, byName.get(bar.from === joint.name ? bar.to : bar.from)!)
      return { symbol: forceName(bar), cos, sin, isMember: true }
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
  const openAt = (all: Unknown[]) => all.filter(({ symbol }) => !known.has(symbol))

  const done = new Set<number>()
  // Joints that can be worked on now, taken in the order they are listed.
  const ready = new Queue()
  const offer = (n: number) => {
    const open = openAt(unknownsAt(joints[n]!))
    if (!done.has(n) && open.length > 0 && open.length <= 2 && isSolvable(open)) ready.add(n)
  }
  joints.forEach((_, n) => offer(n))

  let worked = 0
  for (let n = ready.take(); n !== undefined; n = ready.take()) {
    const joint = joints[n]!
    const all = unknownsAt(joint)
    const open = openAt(all)
    // Its neighbours may have settled everything while it waited.
    if (done.has(n) || open.length === 0) continue
    done.add(n)
    if (worked < SHOWN) steps.push(jointStep(joint, all, open, known, worked === 0))
    else for (const { symbol } of open) known.set(symbol, 0)
    worked++
    for (const bar of barsAt.get(joint.name)!) offer(numberOf.get(bar.from === joint.name ? bar.to : bar.from)!)
  }

  // What is left either has nothing to find, or cannot be worked out.
  const left = joints.filter((_, n) => !done.has(n))
  if (left.some((joint) => openAt(unknownsAt(joint)).length > 0)) return null
  const last = left.at(-1)
  if (last && worked < SHOWN) steps.push(checkStep(last))
  const unshown = worked + (last ? 1 : 0)
  if (unshown > SHOWN) steps.at(-1)!.blocks.push(...rest(joints.length, 'joint'))
  return steps
}

/** Numbers handed out smallest first. */
class Queue {
  #heap: number[] = []

  add(value: number) {
    const heap = this.#heap
    let n = heap.length
    for (let up = (n - 1) >> 1; n > 0 && heap[up]! > value; n = up, up = (n - 1) >> 1) heap[n] = heap[up]!
    heap[n] = value
  }

  take(): number | undefined {
    const heap = this.#heap
    const first = heap[0]
    const last = heap.pop()!
    if (heap.length === 0) return first
    let n = 0
    for (let down = 1; down < heap.length; n = down, down = 2 * n + 1) {
      if (down + 1 < heap.length && heap[down + 1]! < heap[down]!) down++
      if (heap[down]! >= last) break
      heap[n] = heap[down]!
    }
    heap[n] = last
    return first
  }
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
        equation(`${after(`${span < 0 ? '−' : ''}${roller.name}_y × ${format(Math.abs(span))}`, shown(turning))}${more(turning)} = 0`),
        equation(`${roller.name}_y = ${format(rollerUp)} kN`),
        text('Add up the forces across, right positive, then up:'),
        equation(`${long(`${pin.name}_x`, loads('right', 1))} = 0, so ${pin.name}_x = ${format(-rightward)} kN`),
        equation(
          `${long(`${pin.name}_y + ${roller.name}_y`, loads('down', -1))} = 0, so ${pin.name}_y = ${format(downward - rollerUp)} kN`,
        ),
      ],
    },
  ]
}

/** As `after`, cut short when there are very many terms. */
const long = (unknown: string, terms: Term[]) => `${after(unknown, shown(terms))}${more(terms)}`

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
const times = (factor: number) => (Math.abs(factor - 1) < 1e-9 ? '' : ` × ${ratio(factor)}`)

// --- Stiffness method ---

function stiffnessSteps(truss: Truss, solution: TrussSolution): WorkingStep[] {
  const { joints } = truss
  const { members, displacements, reactions, EA } = solution
  const { matrix, load: F, free } = solution.stiffness
  const dofName = (dof: number) => `${dof % 2 === 0 ? 'u' : 'v'}_${joints[Math.floor(dof / 2)]!.name}`
  const moved = (dof: number) => displacements[Math.floor(dof / 2)]![dof % 2 === 0 ? 'right' : 'up']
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
          rows: members.slice(0, SHOWN).map((bar) => ({
            name: barName(bar),
            cells: [format(bar.length), ratio(bar.cos), ratio(bar.sin), format(EA / bar.length)],
          })),
        },
        ...rest(members.length, 'member'),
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
          free.length > WIDEST_TABLE
            ? text(`There are ${free.length} equations, too many to show as a table.`)
            : {
                kind: 'table',
                caption: 'Stiffness of the free movements (kN/m), and the load on each (kN)',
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
          ...free.slice(0, SHOWN).map((dof) => equation(`${dofName(dof)} = ${format(moved(dof) * 1000)} mm`)),
          ...rest(free.length, 'movement'),
        ],
      },
    )
  }

  // How each member pulls on the joints at its ends.
  const pullsAt = new Map(joints.map((joint): [string, { force: number; cos: number; sin: number }[]] => [joint.name, []]))
  for (const { from, to, force, cos, sin } of members) {
    pullsAt.get(from)!.push({ force, cos, sin })
    pullsAt.get(to)!.push({ force, cos: -cos, sin: -sin })
  }

  steps.push(
    {
      title: 'Find the member forces',
      blocks: [
        text('A member’s stretch is how far its ends move apart along its own line. Force = stiffness × stretch.'),
        ...members.slice(0, SHOWN).map((bar) => {
          const [i, j] = [displacements[at.get(bar.from)!]!, displacements[at.get(bar.to)!]!]
          const stretch = (j.right - i.right) * bar.cos + (j.up - i.up) * bar.sin
          return equation(
            `${forceName(bar)} = ${format(EA / bar.length)} kN/m × ${format(stretch * 1000)} mm ÷ 1,000 = ${format(bar.force)}${nature(bar.force)}`,
          )
        }),
        ...rest(members.length, 'member'),
      ],
    },
    {
      title: 'Find the reactions',
      blocks: [
        text('At each support, the reaction balances the members and any load there.'),
        ...reactions.slice(0, SHOWN).flatMap((reaction): WorkingBlock[] => {
          const joint = joints[at.get(reaction.joint)!]!
          const pulls = pullsAt.get(joint.name)!
          const show = (symbol: string, part: 'cos' | 'sin', loadPart: number, value: number) => {
            const terms = pulls.map((pull) => ({
              value: Math.abs(pull[part]) < 1e-9 ? 0 : -pull.force * Math.sign(pull[part]),
              tail: times(Math.abs(pull[part])),
            }))
            const long = more(terms) ? `${sum(shown(terms))}${more(terms)}` : sum([...terms, { value: loadPart }])
            const short = format(value)
            return equation(`${symbol} = ${long === short ? '' : `${long} = `}${short} kN`)
          }
          return [
            ...(reaction.type === 'pin' ? [show(`${joint.name}_x`, 'cos', -joint.right, reaction.right)] : []),
            show(`${joint.name}_y`, 'sin', joint.down, reaction.up),
          ]
        }),
        ...rest(reactions.length, 'support'),
      ],
    },
  )
  return steps
}
