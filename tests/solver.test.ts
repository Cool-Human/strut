// Further hand-calculated cases for load types and layouts SPEC.md allows but
// does not list values for. EI = 20000 kN·m² throughout.
import { describe, expect, it } from 'vitest'
import { solveBeam, valuesOn } from '../src/solver'
import type { Beam, Load, Support } from '../src/solver'
import { beam, expectForces, fixed, moment, momentAt, near, pin, point, roller, shearAt, solved, udl } from './helpers'

describe('statically determinate beams', () => {
  it('applied anticlockwise moment', () => {
    // About A: 12 + 6·RB = 0, so RB = −2 and RA = 2.
    // M left of x=2 is 2·2 = 4; right of it 4 − 12 = −8.
    const s = solved(beam(6, [pin(0), roller(6)], [moment(2, 12)]))
    expectForces(s, [2, -2])
    near(momentAt(s, 2).left, 4)
    near(momentAt(s, 2).right, -8)
    near(s.extremes.maxM.value, 4)
    near(s.extremes.minM.value, -8)
  })

  it('partial UDL, with the peak moment away from any sample point', () => {
    // Load 6·2 = 12 acting at x=1: RB = 12/6 = 2, RA = 10.
    // V = 0 at x = 10/6. M = RA²/2w = 100/12.
    const s = solved(beam(6, [pin(0), roller(6)], [udl(0, 2, 6)]))
    expectForces(s, [10, 2])
    near(s.extremes.maxM.x, 10 / 6)
    near(s.extremes.maxM.value, 100 / 12)
  })

  it('overhang with a tip load', () => {
    // About A: 4·RB = 10·6, so RB = 15 and RA = −5. M over B = −10·2 = −20.
    // Tip: P·a²(L+a)/3EI = 10·4·6/60000 = 4 mm.
    const s = solved(beam(6, [pin(0), roller(4)], [point(6, 10)]))
    expectForces(s, [-5, 15])
    near(s.extremes.minM.value, -20)
    near(s.extremes.minM.x, 4)
    near(s.extremes.deflection.value * 1000, -4)
  })

  it('cantilever fixed at the right-hand end', () => {
    // Load 5 at the free left end: M = −5·3 = −15, held by a clockwise reaction.
    const s = solved(beam(3, [fixed(3)], [point(0, 5)]))
    expectForces(s, [5])
    near(s.reactions[0]!.moment, -15)
    near(momentAt(s, 3).left, -15)
  })

  it('midspan deflection under a UDL', () => {
    // 5wL⁴/384EI = 5·10·256/(384·20000) = 1.6667 mm.
    const s = solved(beam(4, [pin(0), roller(4)], [udl(0, 4, 10)]))
    near(s.extremes.deflection.x, 2)
    near(s.extremes.deflection.value * 1000, -12800 / 7680)
  })

  it('largest deflection where the slope is zero, not under the load', () => {
    // Load at a=2 from A: √((L²−a²)/3) from B, δ = Pa(L²−a²)^1.5 / (9√3·L·EI).
    const s = solved(beam(6, [pin(0), roller(6)], [point(2, 12)]))
    near(s.extremes.deflection.x, 6 - Math.sqrt(32 / 3))
    near(s.extremes.deflection.value * 1000, (-1000 * 12 * 2 * 32 ** 1.5) / (9 * Math.sqrt(3) * 6 * 20000))
  })

  it('gives both sides of every shear jump, including at the ends', () => {
    // RA = RB = 6, load 12 at x=3.
    const s = solved(beam(6, [pin(0), roller(6)], [point(3, 12)]))
    const expected = [[0, 0, 6], [3, 6, -6], [6, -6, 0]] as const
    for (const [x, left, right] of expected) {
      near(shearAt(s, x).left, left)
      near(shearAt(s, x).right, right)
    }
  })
})

describe('statically indeterminate beams', () => {
  it('fixed both ends, off-centre point load', () => {
    // a=1, b=2, L=3, P=27. RA = Pb²(3a+b)/L³ = 20, RB = 7.
    // MA = −Pab²/L² = −12, MB = −Pa²b/L² = −6. Under the load 20·1 − 12 = 8.
    const s = solved(beam(3, [fixed(0), fixed(3)], [point(1, 27)]))
    expectForces(s, [20, 7])
    near(momentAt(s, 0).right, -12)
    near(momentAt(s, 1).left, 8)
    near(momentAt(s, 3).left, -6)
  })

  it('fixed both ends, moment at midspan', () => {
    // M0=8, L=4. RA = 3M0/2L = 3, RB = −3. End reaction moments are M0/4 = 2,
    // so M runs −2 to −2+3·2 = 4, drops by 8 to −4, then rises to 2.
    const s = solved(beam(4, [fixed(0), fixed(4)], [moment(2, 8)]))
    expectForces(s, [3, -3])
    near(momentAt(s, 0).right, -2)
    near(momentAt(s, 2).left, 4)
    near(momentAt(s, 2).right, -4)
    near(momentAt(s, 4).left, 2)
  })

  it('fixed both ends, UDL over the left half', () => {
    // w=12, L=4. RA = 13wL/32 = 19.5, RB = 3wL/32 = 4.5.
    // MA = −11wL²/192 = −11, MB = −5wL²/192 = −5.
    const s = solved(beam(4, [fixed(0), fixed(4)], [udl(0, 2, 12)]))
    expectForces(s, [19.5, 4.5])
    near(momentAt(s, 0).right, -11)
    near(momentAt(s, 4).left, -5)
  })
})

describe('loads sitting on supports', () => {
  it('a point load on a support goes straight into it', () => {
    const s = solved(beam(8, [pin(0), roller(4), roller(8)], [point(4, 10)]))
    expectForces(s, [0, 10, 0])
    near(s.extremes.maxM.value, 0)
  })

  it('a moment on an end support bends the whole beam', () => {
    // M0 = 12 anticlockwise at A: RB = −12/6 = −2, RA = 2, M right of A = −12.
    const s = solved(beam(6, [pin(0), roller(6)], [moment(0, 12)]))
    expectForces(s, [2, -2])
    near(momentAt(s, 0).right, -12)
    near(momentAt(s, 6).left, 0)
  })

  it('a beam with no loads has no forces', () => {
    const s = solved(beam(6, [pin(0), roller(6)], []))
    expectForces(s, [0, 0])
    near(s.extremes.maxM.value, 0)
  })
})

describe('beams that cannot be solved', () => {
  const messageFor = (input: Beam, kind: string) => {
    const result = solveBeam(input)
    if (result.ok) throw new Error('expected a problem')
    expect(result.kind).toBe(kind)
    return result.message
  }

  it.each<[string, Support[], RegExp]>([
    ['no supports', [], /no supports/],
    ['one pin', [pin(0)], /spin/],
    ['only rollers', [roller(0), roller(6)], /every support is a roller.*slide sideways.*Change one roller to a pin/],
  ])('unstable: %s', (_, supports, words) => {
    expect(messageFor(beam(6, supports, [point(3, 1)]), 'unstable')).toMatch(words)
  })

  const ends = [pin(0), roller(6)]
  it.each<[string, Beam, RegExp]>([
    ['no length', beam(0, [pin(0)], []), /length/],
    ['no stiffness', beam(6, ends, [], 0), /I must/],
    ['load off the beam', beam(6, ends, [point(7, 1)]), /not on the beam/],
    ['support off the beam', beam(6, [pin(-1), roller(6)], []), /not on the beam/],
    ['backwards UDL', beam(6, ends, [udl(3, 3, 1)]), /end to the right/],
    ['load without a size', beam(6, ends, [point(3, NaN)]), /no size/],
    ['supports together', beam(6, [pin(2), roller(2)], []), /same place/],
  ])('invalid: %s', (_, input, words) => {
    expect(messageFor(input, 'invalid')).toMatch(words)
  })
})

describe('consistency on 300 generated beams', () => {
  // A small seeded generator, so any failure repeats.
  let seed = 1
  const random = (max: number) => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647) * max
  }

  it('closes the diagrams, holds supports still and keeps the beam continuous', () => {
    for (let run = 0; run < 300; run++) {
      const L = 2 + random(18)
      const supports: Support[] = [fixed(random(L * 0.2)), roller(L * (0.3 + random(0.3)))]
      if (random(1) > 0.5) supports.push(pin(L * (0.7 + random(0.3))))
      if (random(1) > 0.5) supports[0] = pin(supports[0]!.x)
      const start = random(L * 0.6)
      const loads: Load[] = [
        point(random(L), random(50)),
        moment(random(L), random(40) - 20),
        udl(start, start + 0.1 + random(L * 0.3), random(20)),
      ]
      const s = solved(beam(L, supports, loads))

      // Past the last support and load, nothing is left over.
      const end = valuesOn(s, L).left
      const last = [...s.reactions, ...loads.filter((l) => l.type !== 'udl')].filter((item) => item.x === L)
      if (last.length === 0) {
        near(end.V, 0)
        near(end.M, 0)
      }
      // Deflection integrated along each member arrives at the next node's
      // solved position, which ties the diagrams to the stiffness solution.
      for (const node of s.model.nodes.slice(1, -1)) {
        const { left, right } = valuesOn(s, node.x)
        expect(left.y).toBeCloseTo(right.y, 9)
        if (node.restraints.uy) expect(left.y).toBeCloseTo(0, 9)
      }
    }
  })
})
