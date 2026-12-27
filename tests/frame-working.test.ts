// Checks the written working for frames against hand calculations.
import { describe, expect, it } from 'vitest'
import { explainFrame } from '../src/solver'
import type { Frame } from '../src/solver'
import { atJoint, bar, frame, joint, pointOn, solvedFrame, uniform } from './frame-helpers'

const work = (input: Frame, kind: 'case' | 'combination' = 'case') =>
  explainFrame(input, { kind, index: 0 }, solvedFrame(input, 0, kind))
const lines = (input: Frame, kind: 'case' | 'combination' = 'case') =>
  work(input, kind).flatMap((step) => [
    step.title,
    ...step.blocks.flatMap((block) =>
      block.kind === 'table' ? block.rows.map((row) => `${row.name}: ${row.cells.join(', ')}`) : [block.text],
    ),
  ])

// Case 3: pinned portal, height 4, span 6, 10 kN/m on the beam.
const portal = (hinges = '', loads = [uniform('B', 'C', 0, 10)]) =>
  frame(
    [joint('A', 0, 0, 'pin'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'pin')],
    [bar('A', 'B'), bar('B', 'C', hinges), bar('C', 'D')],
    loads,
  )

describe('pinned portal', () => {
  it('counts 13 unknowns against 12 equations', () => {
    // 3 × 3 member forces + 2 × 2 reactions = 13. 4 joints × 3 = 12.
    expect(lines(portal())).toEqual(
      expect.arrayContaining([
        'Member forces: 3 × 3 = 9',
        'Reaction parts: 4',
        'Unknowns: 9 + 4 = 13',
        'Equations: 3 × 4 = 12',
        expect.stringMatching(/statically indeterminate to degree 1\./),
      ]),
    )
  })

  it('has no step for the loads when a single case is solved', () => {
    expect(work(portal()).map((step) => step.title)).toEqual([
      'Count the unknowns',
      'Describe each member',
      'Hold every joint and find the fixed-end forces',
      'Write each member’s stiffness',
      'Add the members together',
      'Solve for the movements',
      'Find the member forces',
      'Find the reactions',
      'Find the largest moment',
    ])
  })

  it('shows the fixed-end forces and stiffness terms', () => {
    // BC: shear wL/2 = 30 each end, moment wL²/12 = 30 and −30.
    // AB: L = 4, EI = 200e6 × 1e-4 = 20000, EA/L = 200e6/4 = 50,000,000.
    // 12EI/L³ = 3750, 6EI/L² = 7500, 4EI/L = 20000, 2EI/L = 10000.
    const written = lines(portal())
    expect(written).toEqual(
      expect.arrayContaining([
        'BC: 0, 30, 30, 0, 30, −30',
        'AB: 50,000,000, 3,750, 7,500, 20,000, 10,000, both ends rigid',
      ]),
    )
    // Only the loaded member is listed with fixed-end forces.
    const fixed = work(portal())[2]!.blocks.find((block) => block.kind === 'table')
    expect(fixed?.kind === 'table' && fixed.rows.map((row) => row.name)).toEqual(['BC'])
  })

  it('gives the reactions, member forces and largest moment', () => {
    // H = wL²/(4h(2k + 3)) = 5.19 with k = h/L. V = 30. Knee = Hh = 20.77.
    // Midspan = 45 − 20.77 = 24.23. Column AB has N = −30, V = −5.19.
    expect(lines(portal())).toEqual(
      expect.arrayContaining([
        'A_x = 5.19 kN',
        'A_y = 30 kN',
        'D_x = −5.19 kN',
        'D_y = 30 kN',
        'AB: −30, −5.19, 0, −30, −5.19, −20.77',
        'BC: −5.19, 30, −20.77, −5.19, −30, −20.77',
        'BC: shear passes through zero 3 m from B, where M = 24.23 kN·m',
        'Largest moment on the frame: 24.23 kN·m in BC, 3 m from B.',
      ]),
    )
  })

  it('marks held movements', () => {
    expect(lines(portal())).toContainEqual(expect.stringMatching(/^A: held, held, /))
  })
})

describe('releases', () => {
  it('shows 3EI/L³ and the changed fixed-end forces for one released end', () => {
    // A hinge at B makes three hinges, so 8 + 4 = 12 unknowns: determinate.
    // L = 6, EI = 20000: 3EI/L³ = 277.78, 3EI/L² = 1666.67, 3EI/L = 10000.
    // EA/L = 200e6/6. Releasing M = 30 moves 1.5 × 30/6 = 7.5 of shear to C:
    // 22.5 and 37.5, and the moment at C becomes −30 − 15 = −45.
    expect(lines(portal('B'))).toEqual(
      expect.arrayContaining([
        'Member forces: 3 × 3 − 1 = 8',
        expect.stringMatching(/statically determinate/),
        'BC: 6, 1, 0, 33,333,333.33, 20,000, B',
        'BC: 0, 22.5, 0, 0, 37.5, −45',
        'BC: 33,333,333.33, 277.78, 1,666.67, 10,000, 0, 3EI/L³, 3EI/L², 3EI/L: released at B',
      ]),
    )
  })

  it('counts the king post truss with every end released', () => {
    // 5 members × 1 force + 3 reactions = 8. 4 joints × 3 − 4 = 8.
    const kingPost = frame(
      [joint('A', 0, 0, 'pin'), joint('B', 6, 0, 'roller'), joint('C', 3, 2), joint('D', 3, 0)],
      ['AD', 'DB', 'AC', 'CB', 'CD'].map((pair) => bar(pair[0]!, pair[1]!, pair)),
      [atJoint('C', 0, 10)],
      { A: 1e-3 },
    )
    expect(lines(kingPost)).toEqual(
      expect.arrayContaining([
        'Member forces: 3 × 5 − 10 = 5',
        'Reaction parts: 3',
        'Unknowns: 5 + 3 = 8',
        'Equations: 3 × 4 − 4 = 8',
        expect.stringMatching(/statically determinate/),
        'No member carries a load, so there are no fixed-end forces.',
        expect.stringMatching(/^C: .*, free$/),
      ]),
    )
  })
})

it('counts a cantilever as determinate', () => {
  // 3 + 3 = 6 unknowns, 2 joints × 3 = 6. Moment reaction = 10 × 3 = 30.
  const cantilever = frame([joint('A', 0, 0, 'fixed'), joint('B', 0, 3)], [bar('A', 'B')], [atJoint('B', 10, 0)])
  expect(lines(cantilever)).toEqual(
    expect.arrayContaining([
      'Unknowns: 3 + 3 = 6',
      'Equations: 3 × 2 = 6',
      expect.stringMatching(/statically determinate/),
      'A_x = −10 kN',
      'M_A = 30 kN·m',
    ]),
  )
})

it('finds the zero of shear at a point load', () => {
  // Fixed both ends, L = 6, 12 kN at midspan: moment PL/8 = 9 there.
  const beam = frame(
    [joint('A', 0, 0, 'fixed'), joint('B', 6, 0, 'fixed')],
    [bar('A', 'B')],
    [pointOn('A', 'B', 3, 0, 12)],
  )
  expect(lines(beam)).toContain('AB: shear passes through zero 3 m from A, where M = 9 kN·m')
})

it('names the factors of a combination and leaves out zero ones', () => {
  // 1.5 × 10 kN/m gives fixed-end shear 45 and moment 45.
  const input = portal()
  input.cases = [
    { name: 'Dead', loads: [uniform('B', 'C', 0, 10)] },
    { name: 'Wind', loads: [atJoint('B', 12, 0)] },
    { name: 'Crane', loads: [atJoint('C', 0, 5)] },
  ]
  input.combinations = [{ name: 'ULS', factors: [1.5, 1.2, 0] }]
  const written = lines(input, 'combination')
  expect(written.slice(0, 3)).toEqual([
    'The loads',
    '1.5 × Dead + 1.2 × Wind',
    'Each load is multiplied by its factor before solving.',
  ])
  expect(written).toContain('BC: 0, 45, 45, 0, 45, −45')
})

it('leaves out the big table above 12 free movements', () => {
  // Five joints above a fixed base: 15 free movements.
  const names = ['A', 'B', 'C', 'D', 'E', 'F']
  const column = frame(
    names.map((name, n) => joint(name, 0, n, n === 0 ? 'fixed' : null)),
    names.slice(1).map((name, n) => bar(names[n]!, name)),
    [atJoint('F', 1, 0)],
  )
  expect(lines(column)).toContain('There are 15 equations, too many to show as a table.')
})
