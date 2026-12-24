// The verification cases from SPEC.md. Expected values are copied from the
// spec; the comments show the hand check done on each before it was used.
import { describe, expect, it } from 'vitest'
import { solveBeam } from '../src/solver'
import { beam, expectForces, fixed, momentAt, near, pin, point, roller, solved, udl } from './helpers'

describe('SPEC.md verification cases', () => {
  it('1: simply supported, L=6, P=12 at midspan', () => {
    // R = P/2 = 6. M = PL/4 = 12·6/4 = 18.
    const s = solved(beam(6, [pin(0), roller(6)], [point(3, 12)]))
    expectForces(s, [6, 6])
    near(s.extremes.maxM.value, 18)
    near(s.extremes.maxM.x, 3)
  })

  it('2: simply supported, L=4, UDL 10', () => {
    // R = wL/2 = 20. M = wL²/8 = 10·16/8 = 20.
    const s = solved(beam(4, [pin(0), roller(4)], [udl(0, 4, 10)]))
    expectForces(s, [20, 20])
    near(s.extremes.maxM.value, 20)
    near(s.extremes.maxM.x, 2)
  })

  it('3: simply supported, L=6, P=12 at x=2', () => {
    // RA = 12·4/6 = 8. RB = 12·2/6 = 4. M = 8·2 = 16.
    const s = solved(beam(6, [pin(0), roller(6)], [point(2, 12)]))
    expectForces(s, [8, 4])
    near(momentAt(s, 2).left, 16)
    near(s.extremes.maxM.value, 16)
    near(s.extremes.maxM.x, 2)
  })

  it('4: cantilever, L=3, P=5 at tip, EI=10000', () => {
    // R = P = 5. M = −PL = −15. δ = PL³/3EI = 5·27/30000 = 0.0045 m.
    const s = solved(beam(3, [fixed(0)], [point(3, 5)], 0.5e-4))
    near(s.model.members[0]!.EI, 10000)
    expectForces(s, [5])
    near(momentAt(s, 0).right, -15)
    near(s.reactions[0]!.moment, 15) // anticlockwise
    near(s.extremes.deflection.x, 3)
    near(s.extremes.deflection.value * 1000, -4.5)
  })

  it('5: fixed both ends, L=5, UDL 12', () => {
    // R = wL/2 = 30. Ends −wL²/12 = −25. Midspan wL²/24 = 12.5.
    const s = solved(beam(5, [fixed(0), fixed(5)], [udl(0, 5, 12)]))
    expectForces(s, [30, 30])
    near(momentAt(s, 0).right, -25)
    near(momentAt(s, 5).left, -25)
    near(momentAt(s, 2.5).left, 12.5)
    near(s.extremes.maxM.value, 12.5)
  })

  it('6: propped cantilever, fixed at x=0, L=4, UDL 8', () => {
    // RA = 5wL/8 = 20. RB = 3wL/8 = 12. MA = −wL²/8 = −16.
    // V = 0 at x = 20/8 = 2.5, where M = 9wL²/128 = 9.
    const s = solved(beam(4, [fixed(0), roller(4)], [udl(0, 4, 8)]))
    expectForces(s, [20, 12])
    near(momentAt(s, 0).right, -16)
    near(s.extremes.maxM.value, 9)
    near(s.extremes.maxM.x, 2.5)
  })

  it('7: two equal spans of 4, UDL 10', () => {
    // Ends 3wL/8 = 15. Middle 10wL/8 = 50. M over middle = −wL²/8 = −20.
    const s = solved(beam(8, [pin(0), roller(4), roller(8)], [udl(0, 8, 10)]))
    expectForces(s, [15, 50, 15])
    near(momentAt(s, 4).left, -20)
    near(momentAt(s, 4).right, -20)
    near(s.extremes.minM.value, -20)
  })

  it('reports a beam on a single roller as unstable, without numbers', () => {
    const result = solveBeam(beam(6, [roller(3)], [point(3, 12)]))
    expect(result).toEqual({ ok: false, kind: 'unstable', message: expect.stringMatching(/^Unstable: .*one roller/) })
  })
})
