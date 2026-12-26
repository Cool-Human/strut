// The verification cases from SPEC-2A.md. Expected values are copied from the
// spec; the comments show the hand check done on each before it was used.
import { describe, expect, it } from 'vitest'
import { solveTruss } from '../src/solver'
import { bar, forcesOf, joint, load, near, near3, pin, reactionAt, roller, solvedTruss, truss } from './truss-helpers'

describe('SPEC-2A.md verification cases', () => {
  // AC and BC are 2.5 long: across 0.8, up 0.6.
  const triangle = (right: number, down: number) =>
    truss(
      [pin('A', 0, 0), roller('B', 4, 0), load('C', 2, 1.5, right, down)],
      [bar('A', 'C'), bar('B', 'C'), bar('A', 'B')],
    )

  it('1: triangle, 12 down at C', () => {
    // C: 2·F·0.6 = −12, so F = −10. A: AB = 10·0.8 = 8. Reactions 12/2 = 6.
    const s = solvedTruss(triangle(0, 12))
    near(reactionAt(s, 'A').up, 6)
    near(reactionAt(s, 'B').up, 6)
    const { AC, BC, AB } = forcesOf(s)
    near(AC, -10)
    near(BC, -10)
    near(AB, 8)
  })

  it('2: triangle, 6 to the right at C', () => {
    // About A: 4·By = 6·1.5, so By = 2.25. B: BC = −2.25/0.6, AB = 3.75·0.8.
    // A: AC = 2.25/0.6.
    const s = solvedTruss(triangle(6, 0))
    near(reactionAt(s, 'A').right, -6)
    near(reactionAt(s, 'A').up, -2.25)
    near(reactionAt(s, 'B').up, 2.25)
    const { AC, BC, AB } = forcesOf(s)
    near(AB, 3)
    near(AC, 3.75)
    near(BC, -3.75)
  })

  it('3: bracket, 9 down at C', () => {
    // C: BC·3/5 = 9, so BC = 15; AC = −15·4/5 = −12. Each wall pin then
    // balances its one member.
    const s = solvedTruss(
      truss([pin('A', 0, 0), pin('B', 0, 3), load('C', 4, 0, 0, 9)], [bar('A', 'C'), bar('B', 'C')]),
    )
    const { AC, BC } = forcesOf(s)
    near(BC, 15)
    near(AC, -12)
    near(reactionAt(s, 'A').right, 12)
    near(reactionAt(s, 'A').up, 0)
    near(reactionAt(s, 'B').right, -12)
    near(reactionAt(s, 'B').up, 9)
  })

  const kingPost = (atC: number, atD: number) =>
    truss(
      [pin('A', 0, 0), roller('B', 6, 0), load('D', 3, 0, 0, atD), load('C', 3, 2, 0, atC)],
      [bar('A', 'D'), bar('D', 'B'), bar('A', 'C'), bar('C', 'B'), bar('C', 'D')],
    )

  it('4: 10 down at C', () => {
    // A: AC·2/√13 = −5, so AC = −9.014; AD = 9.014·3/√13 = 7.5.
    // D has no load, so CD = 0.
    const s = solvedTruss(kingPost(10, 0))
    const { CD, AC, CB, AD, DB } = forcesOf(s)
    near(CD, 0)
    near3(AC, -9.014)
    near3(CB, -9.014)
    near(AD, 7.5)
    near(DB, 7.5)
  })

  it('5: 10 down at D instead', () => {
    // D: CD holds the whole load. Everything else is as in case 4.
    const s = solvedTruss(kingPost(0, 10))
    const { CD, AC, CB, AD, DB } = forcesOf(s)
    near(CD, 10)
    near3(AC, -9.014)
    near3(CB, -9.014)
    near(AD, 7.5)
    near(DB, 7.5)
  })

  it('6: indeterminate, three hangers', () => {
    // EA = 200 GPa · 1000 mm² = 200000 kN. If J drops d: QJ = EA·d/4 and
    // PJ = EA·d·0.8/5. Up: EA·d·(1/4 + 2·0.8²/5) = 0.506·EA·d = 50.6, so
    // EA·d = 100: QJ = 25, PJ = 16, d = 100/200000 m = 0.5 mm.
    const s = solvedTruss(
      truss(
        [pin('P', -3, 4), pin('Q', 0, 4), pin('R', 3, 4), load('J', 0, 0, 0, 50.6)],
        [bar('P', 'J'), bar('Q', 'J'), bar('R', 'J')],
      ),
    )
    const { PJ, QJ, RJ } = forcesOf(s)
    near(QJ, 25)
    near(PJ, 16)
    near(RJ, 16)
    near(s.displacements[3]!.up * 1000, -0.5)
    near(s.displacements[3]!.right, 0)
    expect(s.isDeterminate).toBe(false)
  })

  it.each([
    [
      'a rectangle with no diagonal',
      truss(
        [pin('A', 0, 0), roller('B', 4, 0), joint('C', 4, 3), load('D', 0, 3, 5, 5)],
        [bar('A', 'B'), bar('B', 'C'), bar('C', 'D'), bar('D', 'A')],
      ),
    ],
    [
      // 9 members + 3 reactions = 2 × 6 joints, yet the second panel folds.
      'two panels, one with both diagonals and one with none',
      truss(
        [pin('A', 0, 0), joint('B', 3, 0), roller('C', 6, 0), joint('D', 0, 3), joint('E', 3, 3), load('F', 6, 3, 0, 5)],
        [
          bar('A', 'B'), bar('B', 'C'), bar('D', 'E'), bar('E', 'F'),
          bar('A', 'D'), bar('B', 'E'), bar('C', 'F'),
          bar('A', 'E'), bar('B', 'D'),
        ],
      ),
    ],
    [
      'two members in one straight line, loaded across',
      truss([pin('A', 0, 0), load('B', 2, 0, 0, 5), pin('C', 4, 0)], [bar('A', 'B'), bar('B', 'C')]),
    ],
  ])('reports as unstable, without numbers: %s', (_, input) => {
    expect(solveTruss(input)).toEqual({ ok: false, kind: 'unstable', message: expect.stringMatching(/^Unstable: /) })
  })
})
