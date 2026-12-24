// Checks the written working against hand calculations, line by line.
import { describe, expect, it } from 'vitest'
import { explain, valuesOn } from '../src/solver'
import type { Beam } from '../src/solver'
import { polynomials } from '../src/solver/working'
import { beam, fixed, moment, near, pin, point, roller, solved, udl } from './helpers'

const work = (input: Beam) => explain(input, solved(input))

/** Every line of the working, with table rows as "name: a, b, c". */
const lines = (input: Beam) =>
  work(input).steps.flatMap((step) => [
    step.title,
    ...step.blocks.flatMap((block) =>
      block.kind === 'table' ? block.rows.map((row) => `${row.name}: ${row.cells.join(', ')}`) : [block.text],
    ),
  ])

describe('statically determinate working', () => {
  it('SPEC case 3: point load', () => {
    const input = beam(6, [pin(0), roller(6)], [point(2, 12)])
    expect(work(input).isDeterminate).toBe(true)
    expect(lines(input)).toEqual(
      expect.arrayContaining([
        'R_B × 6 − 12 × 2 = 0',
        'R_B = 4 kN',
        'R_A + R_B − 12 = 0',
        'R_A = 12 − 4 = 8 kN',
        'M = 8x',
        'V = 8 − 12 = −4',
        'M = 8x − 12(x − 2) = 24 − 4x',
        'Largest sagging moment: 16 kN·m at x = 2 m.',
      ]),
    )
  })

  it('SPEC case 2: UDL, with the peak where V = 0', () => {
    // V = 20 − 10x, M = 20x − 5x², zero shear at x = 2, M = 20.
    expect(lines(beam(4, [pin(0), roller(4)], [udl(0, 4, 10)]))).toEqual(
      expect.arrayContaining([
        'W = 10 × 4 = 40 kN at x = 2 m',
        'R_B × 4 − 40 × 2 = 0',
        'V = 20 − 10x',
        'M = 20x − 5x²',
        '20 − 10x = 0, so x = 2 m, where M = 20 kN·m',
      ]),
    )
  })

  it('SPEC case 4: cantilever', () => {
    expect(lines(beam(3, [fixed(0)], [point(3, 5)]))).toEqual(
      expect.arrayContaining(['R_A − 5 = 0', 'M_A − 5 × 3 = 0', 'M_A = 15 kN·m', 'M = −15 + 5x']),
    )
  })

  it('overhang, applied moment, and a load left of the first support', () => {
    // Supports at 1 and 5. About B (x=1): 4·RC + 6·1 (load at x=0, anticlockwise) + 8 = 0.
    // RC = −3.5, so RB = 6 + 3.5 = 9.5.
    expect(lines(beam(5, [pin(1), roller(5)], [point(0, 6), moment(3, 8)]))).toEqual(
      expect.arrayContaining([
        'R_C × 4 + 6 × 1 + 8 = 0',
        'R_C = −3.5 kN',
        'The minus sign means the support at C pulls the beam down.',
        'R_B = 6 + 3.5 = 9.5 kN',
      ]),
    )
  })

  it('agrees with the solver’s reactions on a mixed beam', () => {
    // About A: 5·RB = 10·1 + 12·4.5 − 7 = 57, so RB = 11.4 and RA = 22 − 11.4 = 10.6.
    const input = beam(6, [roller(0), pin(5)], [point(1, 10), udl(3, 6, 4), moment(2, 7)])
    const s = solved(input)
    near(s.reactions[0]!.force, 10.6)
    near(s.reactions[1]!.force, 11.4)
    expect(lines(input)).toEqual(expect.arrayContaining(['R_B = 11.4 kN', 'R_A = 10 + 12 − 11.4 = 10.6 kN']))
  })
})

describe('statically indeterminate working', () => {
  it('SPEC case 6: propped cantilever', () => {
    // EI = 20000, L = 4: 4EI/L = 20000. Fixed-end: 16, ±wL²/12 = 10.67.
    // θB = 10.67/20000 = 0.53e-3. RA = 6EI/L²·θ + 16 = 4 + 16 = 20.
    const input = beam(4, [fixed(0), roller(4)], [udl(0, 4, 8)])
    expect(work(input).isDeterminate).toBe(false)
    expect(lines(input)).toEqual(
      expect.arrayContaining([
        'The supports give 3 unknowns: R_A, M_A, R_B.',
        'AB: 16, 10.67, 16, −10.67',
        'θ_B: 20,000, 10.67',
        'θ_B = 0.53 × 10⁻³ rad',
        'R_A = 4 + 16 = 20 kN',
        'M_A = 5.33 + 10.67 = 16 kN·m',
        'R_B = −4 + 16 = 12 kN',
      ]),
    )
  })

  it('SPEC case 5: fixed both ends needs no solving', () => {
    expect(lines(beam(5, [fixed(0), fixed(5)], [udl(0, 5, 12)]))).toEqual(
      expect.arrayContaining([expect.stringMatching(/^Every node is held/), 'M_A = 0 + 25 = 25 kN·m']),
    )
  })
})

it('multiplied-out section equations match the diagrams', () => {
  const s = solved(beam(9, [fixed(0.5), roller(4), pin(8)], [point(2, 9), udl(1, 6, 7), moment(5, 11), point(9, 4)]))
  for (const segment of s.segments) {
    const x = (segment.x0 + segment.x1) / 2
    const { V, M } = polynomials(segment)
    const { left } = valuesOn(s, x)
    near(V[0] + V[1] * x, left.V)
    near(M[0] + M[1] * x + M[2] * x * x, left.M)
  }
})
