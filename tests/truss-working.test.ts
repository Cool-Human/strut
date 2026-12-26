// Checks the written working for trusses against hand calculations.
import { describe, expect, it } from 'vitest'
import { explainTruss } from '../src/solver'
import type { Truss } from '../src/solver'
import { TRUSS_EXAMPLES } from '../src/ui/trussExamples'
import { bar, joint, load, pin, roller, solvedTruss, truss } from './truss-helpers'

const work = (input: Truss) => explainTruss(input, solvedTruss(input))
const lines = (input: Truss) =>
  work(input).steps.flatMap((step) => [
    step.title,
    ...step.blocks.flatMap((block) =>
      block.kind === 'table' ? block.rows.map((row) => `${row.name}: ${row.cells.join(', ')}`) : [block.text],
    ),
  ])
const titles = (input: Truss) => work(input).steps.map((step) => step.title)

const triangle = (right: number, down: number) =>
  truss([pin('A', 0, 0), roller('B', 4, 0), load('C', 2, 1.5, right, down)], [bar('A', 'C'), bar('B', 'C'), bar('A', 'B')])

describe('method of joints', () => {
  it('case 1: triangle with a load down', () => {
    expect(work(triangle(0, 12)).method).toBe('joints')
    expect(lines(triangle(0, 12))).toEqual(
      expect.arrayContaining([
        'There are 3 member forces and 3 reaction parts (A_x, A_y, B_y), so 6 unknowns.',
        'B_y × 4 − 12 × 2 = 0',
        'B_y = 6 kN',
        'A_y + B_y − 12 = 0, so A_y = 6 kN',
        'Across: F_AC × 0.8 + F_AB = 0',
        'Up: F_AC × 0.6 + 6 = 0',
        'F_AC = −10 kN (compression)',
        'F_AB = 8 kN (tension)',
        'F_BC = −10 kN (compression)',
      ]),
    )
  })

  it('case 2: sideways load, with moments from its height', () => {
    expect(lines(triangle(6, 0))).toEqual(
      expect.arrayContaining([
        'B_y × 4 − 6 × 1.5 = 0',
        'B_y = 2.25 kN',
        'A_x + 6 = 0, so A_x = −6 kN',
        'A_y + B_y = 0, so A_y = −2.25 kN',
        'Across: F_AC × 0.8 + F_AB − 6 = 0',
        'Up: F_AC × 0.6 − 2.25 = 0',
      ]),
    )
  })

  it('case 3: two pins, so reactions come from the joints', () => {
    const bracket = truss([pin('A', 0, 0), pin('B', 0, 3), load('C', 4, 0, 0, 9)], [bar('A', 'C'), bar('B', 'C')])
    expect(titles(bracket)).toEqual(['Count the unknowns', 'Joint C', 'Joint A', 'Joint B'])
    expect(lines(bracket)).toEqual(
      expect.arrayContaining([
        'Across: −F_AC − F_BC × 0.8 = 0',
        'Up: F_BC × 0.6 − 9 = 0',
        'F_BC = 15 kN (tension)',
        'Across: A_x − 12 = 0',
        'Across: B_x + 15 × 0.8 = 0',
        'Up: B_y − 15 × 0.6 = 0',
        'B_x = −12 kN',
      ]),
    )
  })

  it('case 4: names the zero-force member', () => {
    const kingPost = TRUSS_EXAMPLES.find((example) => example.name === 'King post')!.project
    expect(lines(kingPost)).toEqual(
      expect.arrayContaining(['F_CD = 0 (zero-force member)', 'F_AC = −9.01 kN (compression)']),
    )
  })

  it('finds the same forces as the solver, for every determinate example', () => {
    for (const { name, project } of TRUSS_EXAMPLES) {
      const s = solvedTruss(project)
      if (!s.isDeterminate) continue
      const written = lines(project).join('\n')
      for (const { from, to, force } of s.members) {
        const size = Math.abs(force) < 5e-7 ? '0' : String(Math.abs(Math.round(force * 100) / 100))
        expect(written, name).toContain(`F_${from}${to} = ${force < -5e-7 ? '−' : ''}${size}`)
      }
    }
  })
})

describe('stiffness method', () => {
  it('case 6: indeterminate hangers', () => {
    // EA/L = 50000 and 40000. Kvv = 50000 + 2·40000·0.8² = 101200.
    // Kuu = 2·40000·0.6² = 28800. v = −50.6/101200 = −0.5 mm.
    const hangers = TRUSS_EXAMPLES.find((example) => example.name === 'Three hangers')!.project
    expect(work(hangers).method).toBe('stiffness')
    expect(lines(hangers)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^There is 1 more unknown than equations.*statically indeterminate/),
        'EA = 200 GPa × 1,000 mm² = 200,000 kN',
        'PJ: 5, 0.6, −0.8, 40,000',
        'u_J: 28,800, 0, 0',
        'v_J: 0, 101,200, −50.6',
        'v_J = −0.5 mm',
        'F_QJ = 50,000 kN/m × 0.5 mm ÷ 1,000 = 25 kN (tension)',
        'F_PJ = 40,000 kN/m × 0.4 mm ÷ 1,000 = 16 kN (tension)',
        'P_x = −16 × 0.6 = −9.6 kN',
        'P_y = 16 × 0.8 = 12.8 kN',
        'Q_y = 25 kN',
      ]),
    )
  })

  it('takes over when every joint has more than two unknowns', () => {
    // A hexagon with its three long diagonals: 9 members + 3 reactions = 12,
    // but three members meet at every joint.
    const input = truss(
      [
        pin('A', 0, 0), roller('B', 3, 0.5), joint('C', 4, 2), load('D', 3.5, 4, 2, 7), joint('E', 0.5, 4.5), joint('F', -1, 2.5),
      ],
      [
        bar('A', 'B'), bar('B', 'C'), bar('C', 'D'), bar('D', 'E'), bar('E', 'F'), bar('F', 'A'),
        bar('A', 'D'), bar('B', 'E'), bar('C', 'F'),
      ],
    )
    expect(solvedTruss(input).isDeterminate).toBe(true)
    expect(work(input).method).toBe('stiffness')
    expect(lines(input)).toContainEqual(expect.stringMatching(/more than two unknowns/))
  })
})
