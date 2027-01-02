// Loads on part of a member, moments on a member, and members with names of
// their own. E = 200 GPa, A = 1 m² and I = 1e-4 m⁴ throughout, so EI = 20000.
import { describe, expect, it } from 'vitest'
import { frameToFile, readFrame } from '../src/io/frameFile'
import { openProject } from '../src/io/trussFile'
import { barName, explainFrame, frameValuesAt, memberPeaks, solveFrame } from '../src/solver'
import type { Frame, FrameBar, FrameLoad, FrameResult, FrameSolution, WorkingStep } from '../src/solver'
import { applyLoads, readBar } from '../src/solver/frame'
import { fixedForces, localStiffness, rotation } from '../src/solver/terms'
import * as edit from '../src/ui/frameEdits'
import { FrameEditor } from '../src/ui/frameEditor.svelte'
import { atJoint, bar, frame, joint, near, pointOn, reactionAt, solvedFrame, uniform } from './frame-helpers'

const part = (from: string, to: string, start: number, end: number, right: number, down: number): FrameLoad => ({
  type: 'part',
  from,
  to,
  start,
  end,
  right,
  down,
})
const moment = (from: string, to: string, at: number, size: number): FrameLoad => ({
  type: 'moment',
  from,
  to,
  at,
  moment: size,
})

// Three members 10 m long from A. The sloping one is a 6-8-10 triangle. A load
// square to the member, pushing to the right of its reading direction (down on
// a level member), of size 1 has parts right = sin and down = cos. Supports
// push back along the left normal (−sin, cos).
const ORIENTATIONS = [
  { way: 'level', x: 10, y: 0, cos: 1, sin: 0 },
  { way: 'vertical', x: 0, y: 10, cos: 0, sin: 1 },
  { way: 'sloping', x: 6, y: 8, cos: 0.6, sin: 0.8 },
]
const CASES = ORIENTATIONS.flatMap((o) => [
  { ...o, drawn: 'from A', isTurned: false },
  { ...o, drawn: 'from B', isTurned: true },
])
type Case = (typeof CASES)[number]

/** A load from `a` to `b` measured from A, written for the way the member is drawn. */
const across = ({ isTurned, cos, sin }: Case, a: number, b: number, w: number) =>
  isTurned ? part('B', 'A', 10 - b, 10 - a, w * sin, w * cos) : part('A', 'B', a, b, w * sin, w * cos)
const momentAt = ({ isTurned }: Case, a: number, size: number) =>
  isTurned ? moment('B', 'A', 10 - a, size) : moment('A', 'B', a, size)

function member(c: Case, support: 'pin' | 'fixed', loads: FrameLoad[], hinges = ''): Frame {
  return frame(
    [joint('A', 0, 0, support), joint('B', c.x, c.y, support)],
    [c.isTurned ? bar('B', 'A', hinges) : bar('A', 'B', hinges)],
    loads,
  )
}

/** The support forces square to the member, positive towards its left. */
function expectSquare(solution: FrameSolution, { cos, sin }: Case, atA: number, atB: number) {
  for (const [name, size] of [['A', atA], ['B', atB]] as const) {
    const reaction = reactionAt(solution, name)
    near(reaction.right, -size * sin)
    near(reaction.up, size * cos)
  }
}

const valuesAt = (solution: FrameSolution, x: number) => frameValuesAt(solution.members[0]!, x)

describe.each(CASES)('a $way member drawn $drawn', (c) => {
  it('simply supported, with a load on part of it', () => {
    // 10 kN/m from 2 to 6 m: 40 kN acting 4 m along. R_B = 40 × 4/10 = 16 and
    // R_A = 24. Shear is zero where 24 = 10(x − 2), so x = 4.4, and there
    // M = 24 × 4.4 − 10 × 2.4²/2 = 105.6 − 28.8 = 76.8.
    const solution = solvedFrame(member(c, 'pin', [across(c, 2, 6, 10)]))
    expectSquare(solution, c, 24, 16)
    near(valuesAt(solution, 0).right.V, 24)
    near(valuesAt(solution, 10).left.V, -16)
    near(valuesAt(solution, 4.4).right.V, 0)
    near(valuesAt(solution, 4.4).right.M, 76.8)
    const peak = memberPeaks(solution.members[0]!).M
    near(peak.x, 4.4)
    near(peak.value, 76.8)
  })

  it('fixed at both ends, with a load on the half next to A', () => {
    // Textbook, for w on the first half: M_A = 11wL²/192 = 57.2917,
    // M_B = 5wL²/192 = 26.0417, R_A = 13wL/32 = 40.625, R_B = 3wL/32 = 9.375.
    const solution = solvedFrame(member(c, 'fixed', [across(c, 0, 5, 10)]))
    expectSquare(solution, c, 40.625, 9.375)
    near(reactionAt(solution, 'A').moment, 11000 / 192)
    near(reactionAt(solution, 'B').moment, -5000 / 192)
    near(valuesAt(solution, 0).right.M, -11000 / 192)
    near(valuesAt(solution, 10).left.M, -5000 / 192)
  })

  it('simply supported, with a moment in the span', () => {
    // 20 anticlockwise, 4 m along. About A: 20 + 10 R_B = 0, so R_B = −2 and
    // R_A = 2. M = 2 × 4 = 8 just before, and 8 − 20 = −12 just after.
    const solution = solvedFrame(member(c, 'pin', [momentAt(c, 4, 20)]))
    expectSquare(solution, c, 2, -2)
    const { left, right } = valuesAt(solution, 4)
    near(left.M, 8)
    near(right.M, -12)
    near(left.V, 2)
    near(right.V, 2)
    near(valuesAt(solution, 10).left.M, 0)
  })

  it('released at B, with a load on part of it', () => {
    // The clamped values above, letting go of M_B: half of it carries to A,
    // M_A = 57.2917 + 13.0208 = 70.3125. About A: 10 R_B = 50 × 2.5 − 70.3125,
    // so R_B = 5.46875 and R_A = 44.53125.
    const solution = solvedFrame(member(c, 'fixed', [across(c, 0, 5, 10)], 'B'))
    expectSquare(solution, c, 44.53125, 5.46875)
    near(reactionAt(solution, 'A').moment, 70.3125)
    near(reactionAt(solution, 'B').moment, 0)
  })

  it('released at B, with a moment at mid-span', () => {
    // Clamped, a moment M at mid-span gives 1.5M/L at the ends and M/4 at both.
    // Letting go of the one at B: M_A = M/4 − M/8 = M/8 = 2.5 and
    // R_A = 1.5M/L − 1.5(M/4)/L = 9M/8L = 2.25 = −R_B.
    // M = −2.5 at A, −2.5 + 2.25 × 5 = 8.75 before and 8.75 − 20 after.
    const solution = solvedFrame(member(c, 'fixed', [momentAt(c, 5, 20)], 'B'))
    expectSquare(solution, c, 2.25, -2.25)
    near(reactionAt(solution, 'A').moment, 2.5)
    near(valuesAt(solution, 0).right.M, -2.5)
    near(valuesAt(solution, 5).left.M, 8.75)
    near(valuesAt(solution, 5).right.M, -11.25)
    near(valuesAt(solution, 10).left.M, 0)
  })

  it('takes a combination’s factors', () => {
    // 1.5 × the part load above and −2 × the moment.
    // R_A = 1.5 × 24 − 2 × 2 = 32, R_B = 1.5 × 16 − 2 × (−2) = 28.
    // At 4 m the part load gives 24 × 4 − 10 × 2²/2 = 76, so M is
    // 1.5 × 76 − 2 × 8 = 98 before and 1.5 × 76 − 2 × (−12) = 138 after.
    const input = member(c, 'pin', [across(c, 2, 6, 10)])
    input.cases.push({ name: 'Twist', loads: [momentAt(c, 4, 20)] })
    input.combinations = [{ name: 'Both', factors: [1.5, -2] }]
    const solution = solvedFrame(input, 0, 'combination')
    expectSquare(solution, c, 32, 28)
    near(valuesAt(solution, 4).left.M, 98)
    near(valuesAt(solution, 4).right.M, 138)
    expect(solution.loads.map((load) => (load.type === 'moment' ? load.moment : null))).toEqual([null, -40])
  })

  it('gives with two part loads covering it the same answer as with one uniform load', () => {
    const whole = across(c, 0, 10, 7)
    const { from, to, right, down } = whole as Extract<FrameLoad, { type: 'part' }>
    const one = solvedFrame(member(c, 'pin', [uniform(from, to, right, down)]))
    const two = solvedFrame(member(c, 'pin', [across(c, 0, 3.5, 7), across(c, 3.5, 10, 7)]))
    for (const name of ['A', 'B']) {
      for (const size of ['right', 'up'] as const) near(reactionAt(two, name)[size], reactionAt(one, name)[size])
    }
    for (const x of [0.5, 2, 3.5, 5, 9]) {
      for (const size of ['N', 'V', 'M', 'y'] as const) near(valuesAt(two, x).right[size], valuesAt(one, x).right[size])
    }
  })
})

describe('along the member', () => {
  it('shares a part load between the two ends by where its middle is', () => {
    // A level 10 m member between pins, 5 kN/m to the right from 2 to 6 m:
    // 20 kN with its middle 4 m along, so A holds 20 × 6/10 = 12 and B 8.
    const solution = solvedFrame(member(CASES[0]!, 'pin', [part('A', 'B', 2, 6, 5, 0)]))
    near(reactionAt(solution, 'A').right, -12)
    near(reactionAt(solution, 'B').right, -8)
    near(valuesAt(solution, 0).right.N, 12)
    near(valuesAt(solution, 10).left.N, -8)
  })
})

describe('what is refused', () => {
  const level = CASES[0]!
  const messageFor = (loads: FrameLoad[], name?: string) => {
    const input = member(level, 'pin', loads)
    if (name) input.members[0]!.name = name
    const result = solveFrame(input, { kind: 'case', index: 0 })
    return result.ok ? '' : result.message
  }

  it.each<[string, FrameLoad, RegExp]>([
    ['a part starting before the member', part('A', 'B', -1, 5, 0, 1), /on AB is not on the member/],
    ['a part ending past it', part('A', 'B', 5, 10.5, 0, 1), /on AB is not on the member/],
    ['a part of no length', part('A', 'B', 5, 5, 0, 1), /on AB must end further along than it starts/],
    ['a part the wrong way round', part('A', 'B', 6, 2, 0, 1), /on AB must end further along/],
    ['a part with no size', part('A', 'B', 2, 6, 0, NaN), /no size/],
    ['a part with no start', part('A', 'B', NaN, 6, 0, 1), /not on the member/],
    ['a moment past the end', moment('A', 'B', 11, 1), /on AB is not on the member/],
    ['a moment with no size', moment('A', 'B', 2, Infinity), /no size/],
  ])('refuses %s', (_, load, message) => {
    expect(messageFor([load])).toMatch(message)
    expect(messageFor([load], 'M7')).toMatch(message.source.replace('on AB', 'on M7'))
  })

  it('does not count a member moment as turning a joint', () => {
    // Both ends hinged: the moment is still carried, by a couple at the ends.
    const input = member(level, 'pin', [moment('A', 'B', 4, 20)], 'AB')
    const solution = solvedFrame(input)
    near(reactionAt(solution, 'A').up, 2)
    near(reactionAt(solution, 'B').up, -2)
  })
})

describe('member names', () => {
  const named = (loads: FrameLoad[] = []): Frame => {
    const input = member(CASES[0]!, 'fixed', loads)
    input.members[0]!.name = 'M12'
    return input
  }
  const written = (steps: WorkingStep[]) => JSON.stringify(steps)

  it('calls a member by its name, or else its joints', () => {
    expect(barName({ from: 'A', to: 'B2' })).toBe('AB2')
    expect(barName({ from: 'A', to: 'B2', name: 'M3' })).toBe('M3')
  })

  it('carries the name into the solution, and leaves it off without one', () => {
    expect(solvedFrame(named()).members[0]!.name).toBe('M12')
    expect('name' in solvedFrame(member(CASES[0]!, 'fixed', [])).members[0]!).toBe(false)
  })

  it('uses it in messages', () => {
    const noGroup = named()
    noGroup.members[0]!.group = 'Gone'
    expect(solveFrame(noGroup, { kind: 'case', index: 0 })).toMatchObject({
      message: 'Member M12 has no group. Choose one.',
    })
    const passing = named()
    passing.joints.push(joint('C', 5, 0))
    expect((solveFrame(passing, { kind: 'case', index: 0 }) as { message: string }).message).toContain(
      'Member M12 runs through joint C without connecting to it. Move C, or delete M12',
    )
  })

  it('uses it in the working, with the fixed-end forces of both loads', () => {
    const input = named([part('A', 'B', 0, 5, 0, 10), moment('A', 'B', 5, 20)])
    const steps = explainFrame(input, { kind: 'case', index: 0 }, solvedFrame(input))
    const fixed = steps.flatMap(({ blocks }) => blocks).find(
      (block) => block.kind === 'table' && block.caption.startsWith('Fixed-end'),
    )
    // Part load: 40.625, 57.292 and 9.375, −26.042 as above. Moment at mid-span:
    // 1.5 × 20/10 = 3 up at A and down at B, and 5 anticlockwise at both.
    // So 43.625, 62.292 and 6.375, −21.042, shown to two decimals.
    expect(fixed).toMatchObject({
      rows: [{ name: 'M12', cells: ['0', '43.63', '62.29', '0', '6.38', '−21.04'] }],
    })
    expect(written(steps)).toContain('in M12,')
    expect(written(steps)).not.toContain('"AB"')
  })

  it('counts a member with only a moment on it as loaded', () => {
    const input = named([moment('A', 'B', 5, 20)])
    const steps = explainFrame(input, { kind: 'case', index: 0 }, solvedFrame(input))
    expect(written(steps)).not.toContain('No member carries a load')
  })
})

describe('the engine and the explanation', () => {
  it('agree on both loads, with a release', () => {
    const input = frame(
      [joint('A', 0, 0, 'fixed'), joint('B', 3, 4), joint('C', 8, 4, 'fixed')],
      [bar('A', 'B'), bar('C', 'B', 'C')],
      [part('A', 'B', 1, 4, 3, 10), moment('A', 'B', 2, 7), part('C', 'B', 0.5, 2, -2, 12), moment('C', 'B', 1, -9)],
    )
    const { matrix, load, free } = solvedFrame(input).stiffness
    const indexOf = new Map(input.joints.map((j, n) => [j.name, n]))
    const bars = input.members.map((one) => readBar(one, input.joints, indexOf, input.groups))
    applyLoads(input.cases[0]!.loads, bars, indexOf)
    const F = new Array<number>(9).fill(0)
    for (const one of bars) {
      const fixed = fixedForces(one)
      const T = rotation(one.cos, one.sin)
      one.dofs.forEach((row, r) => {
        for (let a = 0; a < 6; a++) F[row]! -= T[a]![r]! * fixed[a]!
      })
      expect(localStiffness(one)).toHaveLength(6)
    }
    expect(matrix).toHaveLength(free.length)
    F.forEach((value, dof) => near(load[dof], value))
  })
})

const level = () => {
  const input = member(CASES[0]!, 'fixed', [part('A', 'B', 2, 6, 0, 10), moment('A', 'B', 4, 20)])
  input.members[0]!.name = 'M1'
  return input
}

describe('frame .civ files', () => {
  // As the app has always written a frame with none of the new things.
  const OLD = `{
  "version": 3,
  "frame": {
    "joints": [
      {
        "name": "A",
        "x": 0,
        "y": 0,
        "support": "fixed"
      },
      {
        "name": "B",
        "x": 6,
        "y": 0,
        "support": null
      }
    ],
    "members": [
      {
        "from": "A",
        "to": "B",
        "group": "Main",
        "releaseFrom": false,
        "releaseTo": false
      }
    ],
    "groups": [
      {
        "name": "Main",
        "E": 200,
        "A": 0.01,
        "I": 0.0001
      }
    ],
    "cases": [
      {
        "name": "Case 1",
        "loads": [
          {
            "type": "uniform",
            "from": "A",
            "to": "B",
            "right": 0,
            "down": 10
          }
        ]
      }
    ],
    "combinations": []
  }
}
`

  const open = (contents: string) => {
    const opened = openProject(contents)
    if (!opened.ok || opened.kind !== 'frame') throw new Error(opened.ok ? opened.kind : opened.message)
    return opened.frame
  }

  it('writes an old version 3 file back unchanged', () => {
    expect(frameToFile(open(OLD))).toBe(OLD)
  })

  it.each<[string, (input: Frame) => void]>([
    ['a part load', (input) => (input.cases[0]!.loads = [part('A', 'B', 1, 2, 3, 4)])],
    ['a member moment', (input) => (input.cases[0]!.loads = [moment('A', 'B', 1, -2)])],
    ['a named member', (input) => (input.members[0]!.name = 'M1')],
  ])('writes version 4 for %s, and reopens it identically', (_, change) => {
    const input = open(OLD)
    change(input)
    const contents = frameToFile(input)
    expect(JSON.parse(contents).version).toBe(4)
    expect(open(contents)).toEqual(input)
    expect(frameToFile(open(contents))).toBe(contents)
  })

  const file = (change: (input: Frame) => unknown) => {
    const input = level()
    input.joints.push(joint('C', 20, 0))
    input.members.push({ ...bar('B', 'C'), name: 'M2' })
    change(input)
    return JSON.stringify({ version: 4, frame: input })
  }

  it.each<[string, string]>([
    ['an empty name', file((f) => (f.members[0]!.name = ''))],
    ['a name that is not text', file((f) => (f.members[0]!.name = 3 as unknown as string))],
    ['two members with one name', file((f) => (f.members[1]!.name = 'M1'))],
    ['a part load with no end', file((f) => delete (f.cases[0]!.loads[0] as { end?: number }).end)],
    ['a moment with no place', file((f) => delete (f.cases[0]!.loads[1] as { at?: number }).at)],
    ['a part load named backwards', file((f) => (f.cases[0]!.loads = [part('B', 'A', 1, 2, 0, 1)]))],
  ])('refuses %s', (_, contents) => {
    expect(openProject(contents)).toEqual({ ok: false, message: expect.stringMatching(/damaged/) })
  })

  it('lets members without names stand beside each other', () => {
    expect(readFrame(JSON.parse(file((f) => f.members.forEach((m) => delete m.name))).frame)).not.toBe(null)
  })
})

describe('splitting a member', () => {
  const reactions = (input: Frame) => solvedFrame(input).reactions

  it.each(CASES.flatMap((c) => [1, 3, 4, 8].map((x) => ({ ...c, split: x }))))(
    '$way, drawn $drawn, at $split m: the same reactions',
    (c) => {
      const input = member(c, 'fixed', [across(c, 2, 6, 10), momentAt(c, 4, 20)])
      input.members[0]!.name = 'M1'
      const split = edit.addJoint(input, { x: c.x * (c.split / 10), y: c.y * (c.split / 10) }).frame
      expect(split.members.map((m) => m.name)).toEqual(['M1', undefined])
      const before = reactions(input)
      for (const [n, after] of reactions(split).entries()) {
        for (const size of ['right', 'up', 'moment'] as const) near(after[size], before[n]![size])
      }
      expect(readFrame(split)).toEqual(split)
    },
  )

  it('shares a part load between the halves, and moves a moment at the joint onto it', () => {
    const split = edit.addJoint(level(), { x: 4, y: 0 }).frame
    // 2 to 6 m: 2 to 4 on AC, and 0 to 2 on CB.
    expect(split.cases[0]!.loads).toEqual([
      part('A', 'C', 2, 4, 0, 10),
      part('C', 'B', 0, 2, 0, 10),
      atJoint('C', 0, 0, 20),
    ])
  })

  it('leaves each load on the half it falls on', () => {
    const split = edit.addJoint(level(), { x: 8, y: 0 }).frame
    expect(split.cases[0]!.loads).toEqual([part('A', 'C', 2, 6, 0, 10), moment('A', 'C', 4, 20)])
    const early = edit.addJoint(level(), { x: 1, y: 0 }).frame
    expect(early.cases[0]!.loads).toEqual([part('C', 'B', 1, 5, 0, 10), moment('C', 'B', 3, 20)])
  })

  it('keeps a part load typed the wrong way round, so it can still be put right', () => {
    const input = level()
    input.cases[0]!.loads = [part('A', 'B', 6, 2, 0, 10)]
    // It starts 6 − 4 = 2 m along CB and ends 2 − 4 = −2 m, which is still refused.
    const split = edit.addJoint(input, { x: 4, y: 0 }).frame
    expect(split.cases[0]!.loads).toEqual([part('C', 'B', 2, -2, 0, 10)])
    expect(solveFrame(split, { kind: 'case', index: 0 }).ok).toBe(false)
  })
})

describe('other edits', () => {
  it('keeps both loads at their share of a member that changes length', () => {
    // 10 m to 5 m halves every distance.
    const moved = edit.setJointPlace(level(), 'B', { x: 5 })
    expect(moved.cases[0]!.loads).toEqual([part('A', 'B', 1, 3, 0, 10), moment('A', 'B', 2, 20)])
  })

  it('takes them away with their member or joint, and undo brings them back', () => {
    expect(edit.removePart(level(), { kind: 'member', from: 'A', to: 'B' }).cases[0]!.loads).toEqual([])
    const editor = new FrameEditor(level())
    editor.change(edit.removePart(editor.frame, { kind: 'joint', name: 'B' }))
    expect(editor.frame.cases[0]!.loads).toEqual([])
    editor.undo()
    expect(editor.frame).toEqual(level())
  })

  it('adds up only loads in the same place', () => {
    expect(
      edit.totalLoads([
        part('A', 'B', 2, 6, 0, 10),
        moment('A', 'B', 4, 20),
        part('A', 'B', 2, 6, 1, 5),
        part('A', 'B', 2, 7, 0, 1),
        moment('A', 'B', 4, -5),
        moment('A', 'B', 5, 1),
        uniform('A', 'B', 0, 2),
        pointOn('A', 'B', 4, 0, 3),
      ]),
    ).toEqual([
      part('A', 'B', 2, 6, 1, 15),
      moment('A', 'B', 4, 15),
      part('A', 'B', 2, 7, 0, 1),
      moment('A', 'B', 5, 1),
      uniform('A', 'B', 0, 2),
      pointOn('A', 'B', 4, 0, 3),
    ])
  })
})

describe('thousands of edits at random, with the new loads', () => {
  function random(seed: number) {
    const next = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
    const whole = (below: number) => Math.floor(next() * below)
    return { whole, pick: <T>(items: T[]) => items[whole(items.length)]! }
  }

  const portal = (): Frame => {
    const input = frame(
      [joint('A', 0, 0, 'fixed'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'fixed')],
      [bar('A', 'B'), bar('B', 'C'), bar('D', 'C')],
      [part('B', 'C', 1, 4, 0, 10), moment('A', 'B', 2, 8)],
    )
    input.members[1]!.name = 'M2'
    return input
  }

  it('throws nothing, and every state saves, reopens the same and balances', () => {
    const r = random(17)
    let input = portal()
    let solved = 0
    const seen = new Set<string>()
    for (let n = 0; n < 5000; n++) {
      if (n % 60 === 0) input = portal()
      const beam = input.members.length ? r.pick<FrameBar>(input.members) : null
      const name = input.joints.length ? r.pick(input.joints).name : ''
      const loads = input.cases[0]!.loads
      const at = r.whole(loads.length)
      const size = r.pick([-6, -1, 0, 2, 3.5, 12])
      switch (r.whole(9)) {
        case 0: {
          if (!beam) break
          const [a, b] = [edit.jointNamed(input, beam.from)!, edit.jointNamed(input, beam.to)!]
          const share = r.pick([0.25, 0.5, 0.6])
          input = edit.addJoint(input, { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }).frame
          break
        }
        case 1:
          input = edit.setJointPlace(input, name, { [r.pick(['x', 'y'])]: r.whole(12) })
          break
        case 2:
          if (r.whole(3) === 0) input = edit.removePart(input, { kind: 'joint', name })
          else if (beam) input = edit.setMember(input, beam.from, beam.to, { releaseTo: r.whole(2) === 1 })
          break
        case 3:
          if (!beam) break
          input = { ...input, cases: [{ ...input.cases[0]!, loads: [...loads, part(beam.from, beam.to, 0.5, 1.5, size, 4)] }] }
          break
        case 4:
          if (!beam) break
          input = { ...input, cases: [{ ...input.cases[0]!, loads: [...loads, moment(beam.from, beam.to, 1, size)] }] }
          break
        case 5: {
          // Typed into a field, which may leave a load off its member or backwards.
          const load = loads[at]
          if (load?.type === 'part') input = edit.setLoad(input, 0, at, { ...load, [r.pick(['start', 'end', 'down'])]: size })
          if (load?.type === 'moment') input = edit.setLoad(input, 0, at, { ...load, [r.pick(['at', 'moment'])]: size })
          break
        }
        case 6:
          input = edit.removeLoad(input, 0, at)
          break
        case 7:
          input = edit.moveJoint(input, name, { x: r.whole(12), y: r.whole(8) })
          break
        default:
          if (r.whole(2)) input = edit.setSupport(input, name, r.pick(['pin', 'fixed', null]))
      }

      const saved = frameToFile(input)
      const opened = openProject(saved)
      expect(opened.ok && opened.kind === 'frame' && opened.frame, `edit ${n}`).toEqual(input)
      let result: FrameResult | null = null
      expect(() => (result = solveFrame(input, { kind: 'case', index: 0 }))).not.toThrow()
      const solution = result as FrameResult | null
      if (!solution?.ok) continue
      solved++
      solution.loads.forEach(({ type }) => seen.add(type))
      if (n % 7 === 0) explainFrame(input, { kind: 'case', index: 0 }, solution)

      // Loads and reactions together push and turn nothing.
      const places = new Map(input.joints.map((j) => [j.name, j]))
      const total = [0, 0, 0]
      const add = (x: number, y: number, right: number, up: number, turn: number) => {
        total[0]! += right
        total[1]! += up
        total[2]! += turn + x * up - y * right
      }
      for (const { joint: at, right, up, moment } of solution.reactions) {
        add(places.get(at)!.x, places.get(at)!.y, right, up, moment)
      }
      for (const load of solution.loads) {
        if (load.type === 'joint') {
          const { x, y } = places.get(load.joint)!
          add(x, y, load.right, -load.down, load.moment)
        } else if (load.type === 'moment') add(0, 0, 0, 0, load.moment)
        else {
          const [a, b] = [places.get(load.from)!, places.get(load.to)!]
          const length = Math.hypot(b.x - a.x, b.y - a.y)
          const [middle, run] =
            load.type === 'point'
              ? [load.at, 1]
              : load.type === 'part'
                ? [(load.start + load.end) / 2, load.end - load.start]
                : [length / 2, length]
          const share = middle / length
          add(a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share, load.right * run, -load.down * run, 0)
        }
      }
      for (const value of total) expect(Math.abs(value), `edit ${n}: ${saved}`).toBeLessThan(1e-5)
    }
    expect(solved).toBeGreaterThan(200)
    expect(seen).toContain('part')
    expect(seen).toContain('moment')
  })
})
