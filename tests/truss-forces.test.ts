import { expect, it } from 'vitest'
import { solveTruss } from '../src/solver'
import { TRUSS_EXAMPLES } from '../src/ui/trussExamples'
import { exaggeration, forceKind, forceLabel } from '../src/ui/trussForces'
import { bar, forcesOf, load, near, pin, solvedTruss, truss } from './truss-helpers'

it('labels tension, compression and no force', () => {
  expect([8, -10, 1e-12, -9.0139].map((force) => forceLabel(force))).toEqual(['8 T', '−10 C', '0', '−9.01 C'])
  expect(forceLabel(-10, ' kN')).toBe('−10 kN C')
  expect([1, -1, -1e-10].map(forceKind)).toEqual(['tension', 'compression', 'zero'])
})

it('exaggerates movement by a round number that fits', () => {
  // Bracket of SPEC-2A case 3: C moves √(0.945² + 0.24²) = 0.975 mm.
  // 32 px at 100 px/m is 0.32 m, or 328 times that: rounded down to 200.
  const s = solvedTruss(truss([pin('A', 0, 0), pin('B', 0, 3), load('C', 4, 0, 0, 9)], [bar('A', 'C'), bar('B', 'C')]))
  expect(exaggeration(s, 100)).toBe(200)
})

it('every example solves', () => {
  for (const { project } of TRUSS_EXAMPLES) expect(solveTruss(project).ok).toBe(true)
})

it('Pratt truss example matches a hand calculation', () => {
  // Reactions 40/2 = 20. A: AF = −20/(4/5) = −25, AB = 25·3/5 = 15.
  // Section through FG, FC, BC, about C: FG = −(20·6 − 10·3)/4 = −22.5.
  // Up on the left part: FC·4/5 = 20 − 10, so FC = 12.5. BF holds its 10. CG = 0.
  const s = solvedTruss(TRUSS_EXAMPLES.find((example) => example.name === 'Pratt truss')!.project)
  const { AF, AB, FG, FC, BF, CG } = forcesOf(s)
  near(AF, -25)
  near(AB, 15)
  near(FG, -22.5)
  near(FC, 12.5)
  near(BF, 10)
  near(CG, 0)
})
