// The verification cases from SPEC-FRAMES.md. Expected values are copied from the
// spec; the comments show the hand check done on each before it was used.
import { describe, expect, it } from 'vitest'
import { solveFrame } from '../src/solver'
import type { Frame } from '../src/solver'
import { atJoint, bar, frame, joint, movementOf, reactionAt, solvedFrame, uniform, valuesAtEnd, valuesIn, within } from './frame-helpers'

describe('SPEC-FRAMES.md verification cases', () => {
  it('1: cantilever column, 10 sideways at the top', () => {
    // V = P = 10. M = PH = 30. Sway = PH³/3EI = 10·27/30000 = 9 mm.
    // Pushed right, the left side is in tension, so M is negative.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 0, 3)], [bar('A', 'B')], [atJoint('B', 10, 0)], { I: 0.5e-4 })
    const s = solvedFrame(input)
    within(valuesAtEnd(s, 'A', 'B').V, 10)
    within(valuesAtEnd(s, 'A', 'B').M, -30)
    within(reactionAt(s, 'A').right, -10)
    within(reactionAt(s, 'A').moment, 30)
    within(movementOf(input, s, 'B').right * 1000, 9)
  })

  it('2: column, 100 down', () => {
    // PH/EA = 100·3/(200e6·0.01) = 0.15 mm.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 0, 3)], [bar('A', 'B')], [atJoint('B', 0, 100)], { A: 0.01 })
    const s = solvedFrame(input)
    within(movementOf(input, s, 'B').up * 1000, -0.15)
    within(valuesAtEnd(s, 'A', 'B').N, -100)
  })

  const portal = (base: 'pin' | 'fixed', loads: Frame['cases'][number]['loads']) =>
    frame(
      [joint('A', 0, 0, base), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, base)],
      [bar('A', 'B'), bar('B', 'C'), bar('C', 'D')],
      loads,
    )

  it('3: pinned portal, 10 kN/m on the beam', () => {
    // With equal I, k = h/L = 2/3. H = wL²/(4h(2k + 3)) = 360/69.33
    // = 5.192. Knee = Hh = 20.77. Midspan = wL²/8 − 20.77 = 45 − 20.77 = 24.23.
    const s = solvedFrame(portal('pin', [uniform('B', 'C', 0, 10)]))
    within(reactionAt(s, 'A').up, 30)
    within(reactionAt(s, 'D').up, 30)
    within(reactionAt(s, 'A').right, 5.192)
    within(reactionAt(s, 'D').right, -5.192)
    within(valuesAtEnd(s, 'B', 'C').M, -20.77)
    within(valuesAtEnd(s, 'C', 'B').M, -20.77)
    // The outside of each knee is in tension: left of AB, right of CD.
    within(valuesAtEnd(s, 'B', 'A').M, -20.77)
    within(valuesAtEnd(s, 'C', 'D').M, 20.77)
    within(valuesIn(s, 'B', 'C', 3).M, 24.23)
  })

  it('4: the same with fixed bases', () => {
    // H = wL²/(4h(k + 2)) = 360/42.67 = 8.438. Base = wL²/(12(k + 2)) = 11.25.
    // Knee = 2 × base = 22.5. Midspan = 45 − 22.5 = 22.5.
    const s = solvedFrame(portal('fixed', [uniform('B', 'C', 0, 10)]))
    within(reactionAt(s, 'A').right, 8.438)
    within(reactionAt(s, 'D').right, -8.438)
    within(reactionAt(s, 'A').moment, -11.25)
    within(reactionAt(s, 'D').moment, 11.25)
    within(valuesAtEnd(s, 'A', 'B').M, 11.25)
    within(valuesAtEnd(s, 'B', 'C').M, -22.5)
    within(valuesIn(s, 'B', 'C', 3).M, 22.5)
  })

  it('5: pinned portal, 12 sideways at a knee', () => {
    // H = 12/2 = 6 each. V = 12·4/6 = 8, up on the far side and down on the
    // near side. Knees = 6·4 = 24, with the beam sagging at the near one.
    const s = solvedFrame(portal('pin', [atJoint('B', 12, 0)]))
    within(reactionAt(s, 'A').right, -6)
    within(reactionAt(s, 'D').right, -6)
    within(reactionAt(s, 'A').up, -8)
    within(reactionAt(s, 'D').up, 8)
    within(valuesAtEnd(s, 'B', 'C').M, 24)
    within(valuesAtEnd(s, 'C', 'B').M, -24)
  })

  describe('6: truss cases with every member end released', () => {
    // A = 1000 mm² as in SPEC-2A.md. The hand checks are in truss-spec.test.ts.
    const released = (joints: Frame['joints'], members: string, loads: Frame['cases'][number]['loads']) =>
      frame(
        joints,
        members.split(' ').map((pair) => bar(pair[0]!, pair[1]!, pair)),
        loads,
        { A: 1e-3 },
      )
    const triangle = [joint('A', 0, 0, 'pin'), joint('B', 4, 0, 'roller'), joint('C', 2, 1.5)]
    const kingPost = [joint('A', 0, 0, 'pin'), joint('B', 6, 0, 'roller'), joint('C', 3, 2), joint('D', 3, 0)]
    const cases: [string, Frame, Record<string, number>][] = [
      ['triangle, load down', released(triangle, 'AC BC AB', [atJoint('C', 0, 12)]), { AC: -10, BC: -10, AB: 8 }],
      ['triangle, load right', released(triangle, 'AC BC AB', [atJoint('C', 6, 0)]), { AB: 3, AC: 3.75, BC: -3.75 }],
      [
        'bracket',
        released([joint('A', 0, 0, 'pin'), joint('B', 0, 3, 'pin'), joint('C', 4, 0)], 'AC BC', [atJoint('C', 0, 9)]),
        { BC: 15, AC: -12 },
      ],
      [
        'king post, load at C',
        released(kingPost, 'AD DB AC CB CD', [atJoint('C', 0, 10)]),
        { CD: 0, AC: -9.014, CB: -9.014, AD: 7.5, DB: 7.5 },
      ],
      [
        'king post, load at D',
        released(kingPost, 'AD DB AC CB CD', [atJoint('D', 0, 10)]),
        { CD: 10, AC: -9.014, CB: -9.014, AD: 7.5, DB: 7.5 },
      ],
      [
        'three hangers',
        released(
          [joint('P', -3, 4, 'pin'), joint('Q', 0, 4, 'pin'), joint('R', 3, 4, 'pin'), joint('J', 0, 0)],
          'PJ QJ RJ',
          [atJoint('J', 0, 50.6)],
        ),
        { QJ: 25, PJ: 16, RJ: 16 },
      ],
    ]
    it.each(cases)('%s', (_, input, forces) => {
      const s = solvedFrame(input)
      for (const [name, force] of Object.entries(forces)) {
        const { N, V, M } = valuesAtEnd(s, name[0]!, name[1]!)
        within(N, force)
        within(V, 0)
        within(M, 0)
      }
    })

    it('three hangers: J moves 0.5 mm down', () => {
      const input = cases[5]![1]
      within(movementOf(input, solvedFrame(input), 'J').up * 1000, -0.5)
    })
  })

  it.each<[string, Frame]>([
    ['a pinned portal with a hinge at each knee', frame(
      [joint('A', 0, 0, 'pin'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'pin')],
      [bar('A', 'B'), bar('B', 'C', 'BC'), bar('C', 'D')],
      [atJoint('B', 5, 0)],
    )],
    ['a released rectangle with no diagonal', frame(
      [joint('A', 0, 0, 'pin'), joint('B', 4, 0, 'roller'), joint('C', 4, 3), joint('D', 0, 3)],
      [bar('A', 'B', 'AB'), bar('B', 'C', 'BC'), bar('C', 'D', 'CD'), bar('D', 'A', 'DA')],
      [atJoint('D', 5, 5)],
    )],
    ['a frame on one pin', frame([joint('A', 0, 0, 'pin'), joint('B', 0, 3)], [bar('A', 'B')], [atJoint('B', 1, 0)])],
    ['a frame on rollers only', frame(
      [joint('A', 0, 0, 'roller'), joint('B', 6, 0, 'roller')], [bar('A', 'B')], [uniform('A', 'B', 0, 10)],
    )],
  ])('reports as unstable, without numbers: %s', (_, input) => {
    expect(solveFrame(input, { kind: 'case', index: 0 })).toEqual({
      ok: false,
      kind: 'unstable',
      message: expect.stringMatching(/^Unstable: /),
    })
  })
})
