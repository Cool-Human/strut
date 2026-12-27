// The problems in VERIFICATION.md. Each `hand` value comes from a formula or
// from equilibrium, never from the app. `app` reads the app's own answer.
import {
  findFramePeaks,
  frameValuesAt,
  solveBeam,
  solveFrame,
  solveTruss,
  valuesOn,
  type Beam,
  type Frame,
  type FrameLoad,
  type FrameSolution,
  type FrameSupport,
  type Solution,
  type Truss,
  type TrussSolution,
} from '../src/solver'
import { FRAME_EXAMPLES } from '../src/ui/frameExamples'
import { TRUSS_EXAMPLES } from '../src/ui/trussExamples'

export interface Row {
  what: string
  unit: 'kN' | 'kN·m' | 'mm' | 'm' | 'mrad'
  /** Null where there is no short hand answer. */
  hand: number | null
  app: number
}

export interface Problem {
  id: string
  title: string
  given: string[]
  working: string[]
  /** The formula ignores members changing length, so it is only close. */
  isClose?: true
  rows: Row[]
}

export interface Refusal {
  what: string
  says: string
}

function solved<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`Not solved: ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

// --- Beams: E = 200 GPa, I = 1e-4 m⁴, so EI = 20,000 kN·m² ---

const EI = 20000
const beam = (length: number, supports: Beam['supports'], loads: Beam['loads']): Beam => ({ length, E: 200, I: 1e-4, supports, loads })
const pin = (x: number) => ({ type: 'pin' as const, x })
const roller = (x: number) => ({ type: 'roller' as const, x })
const fixed = (x: number) => ({ type: 'fixed' as const, x })
const up = (s: Solution, n: number) => s.reactions[n]!.force
/** Moment just left of x. */
const M = (s: Solution, x: number) => valuesOn(s, x).left.M
const down = (s: Solution, x: number) => -1000 * valuesOn(s, x).left.y

function beams(): Problem[] {
  const b1 = solved(solveBeam(beam(6, [pin(0), roller(6)], [{ type: 'point', x: 2, P: 12 }])))
  const b2 = solved(solveBeam(beam(8, [pin(0), roller(8)], [{ type: 'udl', start: 0, end: 8, w: 15 }])))
  const b3 = solved(solveBeam(beam(8, [pin(0), roller(6)], [{ type: 'udl', start: 0, end: 8, w: 10 }])))
  const b4 = solved(solveBeam(beam(6, [fixed(0), fixed(6)], [{ type: 'udl', start: 0, end: 6, w: 20 }])))
  const b5 = solved(solveBeam(beam(5, [fixed(0), roller(5)], [{ type: 'point', x: 3, P: 30 }])))
  const b6 = solved(solveBeam(beam(10, [pin(0), roller(5), roller(10)], [{ type: 'udl', start: 0, end: 5, w: 24 }])))
  const b7 = solved(solveBeam(beam(6, [pin(0), roller(6)], [{ type: 'moment', x: 2, M: 30 }])))
  return [
    {
      id: 'B1',
      title: 'Simply supported beam, point load',
      given: ['Span 6 m, pin at 0, roller at 6 m.', '12 kN down at 2 m.'],
      working: [
        'R at 0 = 12 × 4 / 6 = 8. R at 6 = 12 × 2 / 6 = 4.',
        'M under the load = 8 × 2 = 16.',
        'Largest deflection = P a (L² − a²)^1.5 / (9√3 L EI) with a = 2, at L − √((L² − a²)/3) from the pin.',
      ],
      rows: [
        { what: 'Reaction at 0', unit: 'kN', hand: 8, app: up(b1, 0) },
        { what: 'Reaction at 6 m', unit: 'kN', hand: 4, app: up(b1, 1) },
        { what: 'Moment at 2 m', unit: 'kN·m', hand: 16, app: b1.extremes.maxM.value },
        { what: 'Largest deflection, down', unit: 'mm', hand: (1000 * 12 * 2 * 32 ** 1.5) / (9 * Math.sqrt(3) * 6 * EI), app: -1000 * b1.extremes.deflection.value },
        { what: 'Where it is', unit: 'm', hand: 6 - Math.sqrt(32 / 3), app: b1.extremes.deflection.x },
      ],
    },
    {
      id: 'B2',
      title: 'Simply supported beam, uniform load',
      given: ['Span 8 m, pin at 0, roller at 8 m.', '15 kN/m down along the whole beam.'],
      working: ['R = wL/2 = 60. M = wL²/8 = 120. Deflection = 5wL⁴/384EI.'],
      rows: [
        { what: 'Each reaction', unit: 'kN', hand: 60, app: up(b2, 0) },
        { what: 'Moment at midspan', unit: 'kN·m', hand: 120, app: b2.extremes.maxM.value },
        { what: 'Deflection at midspan, down', unit: 'mm', hand: (1000 * 5 * 15 * 8 ** 4) / (384 * EI), app: down(b2, 4) },
      ],
    },
    {
      id: 'B3',
      title: 'Overhanging beam',
      given: ['Length 8 m, pin at 0, roller at 6 m, free end at 8 m.', '10 kN/m down along the whole beam.'],
      working: [
        'Moments about 0: R at 6 = 80 × 4 / 6 = 53.333. R at 0 = 80 − 53.333 = 26.667.',
        'M over the roller = −10 × 2² / 2 = −20.',
        'Shear is zero at 26.667 / 10 = 2.667 m, where M = 26.667² / (2 × 10) = 35.556.',
      ],
      rows: [
        { what: 'Reaction at 0', unit: 'kN', hand: 80 / 3, app: up(b3, 0) },
        { what: 'Reaction at 6 m', unit: 'kN', hand: 160 / 3, app: up(b3, 1) },
        { what: 'Largest sagging moment', unit: 'kN·m', hand: (80 / 3) ** 2 / 20, app: b3.extremes.maxM.value },
        { what: 'Where it is', unit: 'm', hand: 8 / 3, app: b3.extremes.maxM.x },
        { what: 'Moment at 6 m', unit: 'kN·m', hand: -20, app: b3.extremes.minM.value },
      ],
    },
    {
      id: 'B4',
      title: 'Beam fixed at both ends',
      given: ['Span 6 m, fixed at 0 and 6 m.', '20 kN/m down along the whole beam.'],
      working: ['End moment = −wL²/12 = −60. Midspan = wL²/24 = 30. Deflection = wL⁴/384EI.'],
      rows: [
        { what: 'Each reaction', unit: 'kN', hand: 60, app: up(b4, 0) },
        { what: 'Moment at each end', unit: 'kN·m', hand: -60, app: b4.extremes.minM.value },
        { what: 'Moment at midspan', unit: 'kN·m', hand: 30, app: b4.extremes.maxM.value },
        { what: 'Deflection at midspan, down', unit: 'mm', hand: (1000 * 20 * 6 ** 4) / (384 * EI), app: down(b4, 3) },
      ],
    },
    {
      id: 'B5',
      title: 'Propped cantilever',
      given: ['Span 5 m, fixed at 0, roller at 5 m.', '30 kN down at 3 m.'],
      working: [
        'R at 5 = P a² (3L − a) / 2L³ = 30 × 9 × 12 / 250 = 12.96. R at 0 = 30 − 12.96 = 17.04.',
        'M at 0 = 12.96 × 5 − 30 × 3 = −25.2. M under the load = 12.96 × 2 = 25.92.',
      ],
      rows: [
        { what: 'Reaction at 0', unit: 'kN', hand: 17.04, app: up(b5, 0) },
        { what: 'Reaction at 5 m', unit: 'kN', hand: 12.96, app: up(b5, 1) },
        { what: 'Moment at 0', unit: 'kN·m', hand: -25.2, app: b5.extremes.minM.value },
        { what: 'Moment at 3 m', unit: 'kN·m', hand: 25.92, app: b5.extremes.maxM.value },
      ],
    },
    {
      id: 'B6',
      title: 'Two equal spans, one loaded',
      given: ['Length 10 m, pin at 0, rollers at 5 m and 10 m.', '24 kN/m down from 0 to 5 m.'],
      working: [
        'Three-moment equation: 2 M (5 + 5) = −24 × 5³ / 4, so M at 5 m = −37.5.',
        'R at 0 = 60 − 37.5/5 = 52.5. R at 10 = −37.5/5 = −7.5, which is downward. R at 5 = 120 − 52.5 + 7.5 = 75.',
      ],
      rows: [
        { what: 'Reaction at 0', unit: 'kN', hand: 52.5, app: up(b6, 0) },
        { what: 'Reaction at 5 m', unit: 'kN', hand: 75, app: up(b6, 1) },
        { what: 'Reaction at 10 m', unit: 'kN', hand: -7.5, app: up(b6, 2) },
        { what: 'Moment at 5 m', unit: 'kN·m', hand: -37.5, app: M(b6, 5) },
      ],
    },
    {
      id: 'B7',
      title: 'Applied moment',
      given: ['Span 6 m, pin at 0, roller at 6 m.', '30 kN·m anticlockwise at 2 m.'],
      working: ['R at 0 = 30 / 6 = 5 up. R at 6 = 5 down. M just left of 2 m = 5 × 2 = 10. Just right, 10 − 30 = −20.'],
      rows: [
        { what: 'Reaction at 0', unit: 'kN', hand: 5, app: up(b7, 0) },
        { what: 'Reaction at 6 m', unit: 'kN', hand: -5, app: up(b7, 1) },
        { what: 'Moment just left of 2 m', unit: 'kN·m', hand: 10, app: M(b7, 2) },
        { what: 'Moment just right of 2 m', unit: 'kN·m', hand: -20, app: valuesOn(b7, 2).right.M },
      ],
    },
  ]
}

// --- Trusses: E = 200 GPa, A = 1000 mm², so EA = 200,000 kN ---

function trusses(): Problem[] {
  const example = (name: string): Truss => TRUSS_EXAMPLES.find((one) => one.name === name)!.project
  const force = (truss: Truss, s: TrussSolution, name: string) =>
    s.members[truss.members.findIndex(({ from, to }) => from + to === name || to + from === name)]!.force
  const at = (s: TrussSolution, joint: string) => s.reactions.find((r) => r.joint === joint)!

  const triangle = example('Triangle')
  const t1 = solved(solveTruss(triangle))
  const pratt = example('Pratt truss')
  const t2 = solved(solveTruss(pratt))
  const hangers = example('Three hangers')
  const t3 = solved(solveTruss(hangers))
  // Three hangers: each outer one stretches 0.8 of J's movement d.
  const d = 50.6 / (200000 * (1 / 4 + (2 * 0.8 ** 2) / 5))
  return [
    {
      id: 'T1',
      title: 'Triangle',
      given: ['Joints A (0, 0) pin, B (4, 0) roller, C (2, 1.5).', 'Members AB, AC, BC.', '12 kN down at C.'],
      working: [
        'Each reaction = 6. AC is 2.5 m long, with cos 0.8 and sin 0.6.',
        'Joint A, upward: 6 + AC × 0.6 = 0, so AC = −10. Across: AB = 10 × 0.8 = 8.',
      ],
      rows: [
        { what: 'Reaction at A and B', unit: 'kN', hand: 6, app: at(t1, 'A').up },
        { what: 'AC and BC', unit: 'kN', hand: -10, app: force(triangle, t1, 'AC') },
        { what: 'AB', unit: 'kN', hand: 8, app: force(triangle, t1, 'AB') },
        { what: 'Movement of B, right (8 × 4 / EA)', unit: 'mm', hand: (1000 * 8 * 4) / 200000, app: 1000 * t1.displacements[1]!.right },
      ],
    },
    {
      id: 'T2',
      title: 'Pratt truss',
      given: [
        'Bottom joints A (0, 0) pin, B (3, 0), C (6, 0), D (9, 0), E (12, 0) roller. Top joints F (3, 4), G (6, 4), H (9, 4).',
        'Members AB, BC, CD, DE, FG, GH, AF, BF, FC, CG, CH, DH, HE.',
        '10 kN down at B, 20 kN at C, 10 kN at D.',
      ],
      working: [
        'Each reaction = 20. Diagonals are 5 m long, with sin 0.8 and cos 0.6.',
        'Joint A: AF = −20 / 0.8 = −25, AB = 25 × 0.6 = 15.',
        'Cut through FG, FC and BC. Moments about C: 20 × 6 − 10 × 3 + FG × 4 = 0, so FG = −22.5.',
        'Upward: 20 − 10 − FC × 0.8 = 0, so FC = 12.5. Joint B: BF = 10. Joint G: CG = 0.',
      ],
      rows: [
        { what: 'Reaction at A and E', unit: 'kN', hand: 20, app: at(t2, 'A').up },
        { what: 'AF and HE', unit: 'kN', hand: -25, app: force(pratt, t2, 'AF') },
        { what: 'AB, BC, CD and DE', unit: 'kN', hand: 15, app: force(pratt, t2, 'BC') },
        { what: 'FG and GH', unit: 'kN', hand: -22.5, app: force(pratt, t2, 'FG') },
        { what: 'FC and CH', unit: 'kN', hand: 12.5, app: force(pratt, t2, 'FC') },
        { what: 'BF and DH', unit: 'kN', hand: 10, app: force(pratt, t2, 'BF') },
        { what: 'CG', unit: 'kN', hand: 0, app: force(pratt, t2, 'CG') },
      ],
    },
    {
      id: 'T3',
      title: 'Three hangers (statically indeterminate)',
      given: ['Joints P (−3, 4), Q (0, 4), R (3, 4), all pins, and J (0, 0).', 'Members PJ, QJ, RJ.', '50.6 kN down at J.'],
      working: [
        'If J moves down by d, QJ stretches d over 4 m, and PJ and RJ stretch 0.8d over 5 m.',
        'QJ = EA d / 4. PJ = RJ = EA × 0.8d / 5. Upward: QJ + 2 × 0.8 × PJ = 50.6, so d = 0.5 mm.',
      ],
      rows: [
        { what: 'QJ', unit: 'kN', hand: (200000 * d) / 4, app: force(hangers, t3, 'QJ') },
        { what: 'PJ and RJ', unit: 'kN', hand: (200000 * 0.8 * d) / 5, app: force(hangers, t3, 'PJ') },
        { what: 'Movement of J, down', unit: 'mm', hand: 1000 * d, app: -1000 * t3.displacements[3]!.up },
      ],
    },
  ]
}

// --- Frames: E = 200 GPa, I = 1e-4 m⁴ ---

type Place = [name: string, x: number, y: number, support?: FrameSupport]
function frame(places: Place[], members: string, loads: FrameLoad[], A = 1, hinges: string[] = []): Frame {
  return {
    joints: places.map(([name, x, y, support = null as never]) => ({ name, x, y, support: support ?? null })),
    members: members.split(' ').map((pair) => ({
      from: pair[0]!,
      to: pair[1]!,
      group: 'Main',
      releaseFrom: hinges.includes(`${pair} ${pair[0]}`),
      releaseTo: hinges.includes(`${pair} ${pair[1]}`),
    })),
    groups: [{ name: 'Main', E: 200, A, I: 1e-4 }],
    cases: [{ name: 'Case 1', loads }],
    combinations: [],
  }
}
const spread = (pair: string, right: number, load: number): FrameLoad => ({ type: 'uniform', from: pair[0]!, to: pair[1]!, right, down: load })
const push = (joint: string, right: number, load = 0): FrameLoad => ({ type: 'joint', joint, right, down: load, moment: 0 })
const solve = (project: Frame) => solved(solveFrame(project, { kind: 'case', index: 0 }))
const base = (s: FrameSolution, joint: string) => s.reactions.find((r) => r.joint === joint)!
/** Values on a member at a share of its length, from its left or bottom end. */
const on = (s: FrameSolution, pair: string, share: number) => {
  const member = s.members.find(({ start, end }) => start + end === pair)!
  const { left, right } = frameValuesAt(member, share * member.length)
  return share === 0 ? right : left
}

const PORTAL = (support: FrameSupport): Place[] => [['A', 0, 0, support], ['B', 0, 4], ['C', 6, 4], ['D', 6, 0, support]]

function frames(): Problem[] {
  const column: Place[] = [['A', 0, 0, 'fixed'], ['B', 0, 4]]
  const f1 = solve(frame(column, 'AB', [push('B', 10)], 0.01))
  const f2 = solve(frame(column, 'AB', [spread('AB', 5, 0)], 0.01))
  const f3 = solve(frame([['A', 0, 0, 'pin'], ['B', 4, 3, 'roller']], 'AB', [spread('AB', 0, 10)], 0.01))
  const f4 = solve(
    frame(
      [['A', 0, 0, 'pin'], ['B', 0, 4], ['C', 3, 4], ['D', 6, 4], ['E', 6, 0, 'pin']],
      'AB BC CD ED',
      [spread('BC', 0, 10), spread('CD', 0, 10)],
      0.01,
      ['BC C'],
    ),
  )
  const f5 = solve(frame(PORTAL('pin'), 'AB BC DC', [spread('BC', 0, 10)]))
  const f6 = solve(frame(PORTAL('fixed'), 'AB BC DC', [spread('BC', 0, 10)]))
  const f7 = solve(frame(PORTAL('pin'), 'AB BC DC', [push('B', 10)]))
  const both = frame(PORTAL('pin'), 'AB BC DC', [spread('BC', 0, 10)])
  both.cases.push({ name: 'Case 2', loads: [push('B', 10)] })
  both.combinations = [{ name: '1.5 × Case 1 + 1.5 × Case 2', factors: [1.5, 1.5] }]
  const f8 = solved(solveFrame(both, { kind: 'combination', index: 0 }))
  const rack = FRAME_EXAMPLES.find((one) => one.name === 'Pipe rack bent')!.project
  const f9 = solved(solveFrame(rack, { kind: 'combination', index: 1 }))
  const peaks = findFramePeaks(f9)
  const moments = 6 * f9.reactions[1]!.up + f9.reactions[0]!.moment + f9.reactions[1]!.moment

  const H = 360 / (4 * 4 * (2 * (4 / 6) + 3))
  return [
    {
      id: 'F1',
      title: 'Cantilever column, load at the top',
      given: ['A (0, 0) fixed, B (0, 4) free. A = 0.01 m².', '10 kN to the right at B.'],
      working: ['M at the base = 10 × 4 = 40, with tension on the left. Sway = PL³/3EI. Turn at the top = PL²/2EI, clockwise.'],
      rows: [
        { what: 'Reaction at A, to the left', unit: 'kN', hand: 10, app: -base(f1, 'A').right },
        { what: 'Moment at A, anticlockwise', unit: 'kN·m', hand: 40, app: base(f1, 'A').moment },
        { what: 'Sway of B, right', unit: 'mm', hand: (1000 * 10 * 4 ** 3) / (3 * EI), app: 1000 * f1.movements[1]!.right },
        { what: 'Turn at B, clockwise', unit: 'mrad', hand: (1000 * 10 * 4 ** 2) / (2 * EI), app: -1000 * f1.movements[1]!.turn! },
      ],
    },
    {
      id: 'F2',
      title: 'Cantilever column, wind along it',
      given: ['A (0, 0) fixed, B (0, 4) free. A = 0.01 m².', '5 kN/m to the right along AB.'],
      working: ['M at the base = wH²/2 = 40. Sway = wH⁴/8EI.'],
      rows: [
        { what: 'Reaction at A, to the left', unit: 'kN', hand: 20, app: -base(f2, 'A').right },
        { what: 'Moment at A, anticlockwise', unit: 'kN·m', hand: 40, app: base(f2, 'A').moment },
        { what: 'Sway of B, right', unit: 'mm', hand: (1000 * 5 * 4 ** 4) / (8 * EI), app: 1000 * f2.movements[1]!.right },
      ],
    },
    {
      id: 'F3',
      title: 'Sloping member',
      given: ['A (0, 0) pin, B (4, 3) roller. A = 0.01 m².', '10 kN down per metre of member, which is 5 m long.'],
      working: [
        'Total 50, so each reaction = 25 up. Along the member, 25 × 0.6 = 15.',
        'Across it the load is 10 × 0.8 = 8 kN/m, so M at the middle = 8 × 5² / 8 = 25.',
      ],
      rows: [
        { what: 'Reaction at A, up', unit: 'kN', hand: 25, app: base(f3, 'A').up },
        { what: 'Reaction at B, up', unit: 'kN', hand: 25, app: base(f3, 'B').up },
        { what: 'Axial force at A', unit: 'kN', hand: -15, app: on(f3, 'AB', 0).N },
        { what: 'Axial force at B', unit: 'kN', hand: 15, app: on(f3, 'AB', 1).N },
        { what: 'Moment at the middle', unit: 'kN·m', hand: 25, app: on(f3, 'AB', 0.5).M },
      ],
    },
    {
      id: 'F4',
      title: 'Three-hinged portal',
      given: [
        'A (0, 0) pin, B (0, 4), C (3, 4), D (6, 4), E (6, 0) pin. A = 0.01 m².',
        'Members AB, BC, CD, ED. Hinge in BC at C.',
        '10 kN/m down along BC and CD.',
      ],
      working: ['H = wL²/8h = 10 × 36 / 32 = 11.25. Moment at each knee = −11.25 × 4 = −45. Moment at the hinge = 0.'],
      rows: [
        { what: 'Reaction at A, up', unit: 'kN', hand: 30, app: base(f4, 'A').up },
        { what: 'Reaction at A, right', unit: 'kN', hand: 11.25, app: base(f4, 'A').right },
        { what: 'Moment in the beam at B', unit: 'kN·m', hand: -45, app: on(f4, 'BC', 0).M },
        { what: 'Moment at the hinge', unit: 'kN·m', hand: 0, app: on(f4, 'BC', 1).M },
        { what: 'Axial force in BC', unit: 'kN', hand: -11.25, app: on(f4, 'BC', 0.5).N },
      ],
    },
    {
      id: 'F5',
      isClose: true,
      title: 'Portal with pinned bases, load on the beam',
      given: ['A (0, 0) pin, B (0, 4), C (6, 4), D (6, 0) pin. Members AB, BC, DC. A = 1 m².', '10 kN/m down along BC.'],
      working: [
        'H = wL² / (4h (2k + 3)) with k = h/L = 4/6, so H = 5.192.',
        'Moment at each knee = −H × 4. Moment at midspan = wL²/8 − H × 4.',
      ],
      rows: [
        { what: 'Reaction at A, up', unit: 'kN', hand: 30, app: base(f5, 'A').up },
        { what: 'Reaction at A, right', unit: 'kN', hand: H, app: base(f5, 'A').right },
        { what: 'Moment in the beam at B', unit: 'kN·m', hand: -4 * H, app: on(f5, 'BC', 0).M },
        { what: 'Moment at midspan', unit: 'kN·m', hand: 45 - 4 * H, app: on(f5, 'BC', 0.5).M },
      ],
    },
    {
      id: 'F6',
      isClose: true,
      title: 'Portal with fixed bases, load on the beam',
      given: ['As F5, with A and D fixed.'],
      working: [
        'Moment at each base = wL² / (12 (k + 2)) = 360 / 32 = 11.25, and at each knee twice that.',
        'H = 3 × 11.25 / 4 = 8.4375. Moment at midspan = 45 − 22.5 = 22.5.',
      ],
      rows: [
        { what: 'Reaction at A, right', unit: 'kN', hand: 8.4375, app: base(f6, 'A').right },
        { what: 'Size of the moment at A', unit: 'kN·m', hand: 11.25, app: Math.abs(base(f6, 'A').moment) },
        { what: 'Moment in the beam at B', unit: 'kN·m', hand: -22.5, app: on(f6, 'BC', 0).M },
        { what: 'Moment at midspan', unit: 'kN·m', hand: 22.5, app: on(f6, 'BC', 0.5).M },
      ],
    },
    {
      id: 'F7',
      isClose: true,
      title: 'Portal with pinned bases, side load',
      given: ['As F5, with 10 kN to the right at B and no other load.'],
      working: ['Each base takes 5 to the left. Upward pair = 10 × 4 / 6 = 6.667. Moment at each knee = 5 × 4 = 20.'],
      rows: [
        { what: 'Reaction at A, to the left', unit: 'kN', hand: 5, app: -base(f7, 'A').right },
        { what: 'Reaction at A, up', unit: 'kN', hand: -20 / 3, app: base(f7, 'A').up },
        { what: 'Reaction at D, up', unit: 'kN', hand: 20 / 3, app: base(f7, 'D').up },
        { what: 'Moment in the beam at B', unit: 'kN·m', hand: 20, app: on(f7, 'BC', 0).M },
        { what: 'Moment in the beam at C', unit: 'kN·m', hand: -20, app: on(f7, 'BC', 1).M },
      ],
    },
    {
      id: 'F8',
      isClose: true,
      title: 'Combination of F5 and F7',
      given: ['Case 1 is F5, case 2 is F7. Combination: 1.5 × case 1 + 1.5 × case 2.'],
      working: ['Add the answers of F5 and F7, and multiply by 1.5.'],
      rows: [
        { what: 'Reaction at A, up', unit: 'kN', hand: 1.5 * (30 - 20 / 3), app: base(f8, 'A').up },
        { what: 'Reaction at D, up', unit: 'kN', hand: 1.5 * (30 + 20 / 3), app: base(f8, 'D').up },
        { what: 'Reaction at A, right', unit: 'kN', hand: 1.5 * (H - 5), app: base(f8, 'A').right },
        { what: 'Reaction at D, to the left', unit: 'kN', hand: 1.5 * (H + 5), app: -base(f8, 'D').right },
        { what: 'Moment in the beam at B', unit: 'kN·m', hand: 1.5 * (20 - 4 * H), app: on(f8, 'BC', 0).M },
        { what: 'Moment in the beam at C', unit: 'kN·m', hand: -1.5 * (20 + 4 * H), app: on(f8, 'BC', 1).M },
      ],
    },
    {
      id: 'F9',
      title: 'Pipe rack bent',
      given: [
        'The app’s own example, with its combination "Dead + Pipes + Wind" (each × 1).',
        'A (0, 0) fixed, B (0, 4), C (0, 7), D (6, 7), E (6, 4), F (6, 0) fixed. Columns AB, BC, DE, EF. Beams CD, BE.',
        'Columns A = 0.0075 m², I = 1.2 × 10⁻⁴ m⁴. Beams A = 0.006 m², I = 9 × 10⁻⁵ m⁴.',
        'Dead: 3 kN/m down on BE and CD. Pipes: 12 kN/m down on BE, 8 kN/m on CD.',
        'Wind: 1.5 kN/m to the right along AB and BC, 6 kN to the right at B, 4 kN at C.',
      ],
      working: [
        'There is no short formula for this one. By hand, only the totals can be checked. PyNite 3.4.0 gives the same reactions, beam end moments and movement of C, to three decimals.',
        'Down: 15 × 6 + 11 × 6 = 156. Across: 1.5 × 7 + 6 + 4 = 20.5.',
        'About A, anticlockwise: 6 × (F up) + (moments at A and F) = 156 × 3 + 10.5 × 3.5 + 6 × 4 + 4 × 7 = 556.75.',
      ],
      rows: [
        { what: 'A up + F up', unit: 'kN', hand: 156, app: base(f9, 'A').up + base(f9, 'F').up },
        { what: 'A left + F left', unit: 'kN', hand: 20.5, app: -base(f9, 'A').right - base(f9, 'F').right },
        { what: '6 × (F up) + moments at A and F', unit: 'kN·m', hand: 556.75, app: moments },
        { what: 'Reaction at A, up', unit: 'kN', hand: null, app: base(f9, 'A').up },
        { what: 'Reaction at A, right', unit: 'kN', hand: null, app: base(f9, 'A').right },
        { what: 'Moment at A, anticlockwise', unit: 'kN·m', hand: null, app: base(f9, 'A').moment },
        { what: 'Reaction at F, up', unit: 'kN', hand: null, app: base(f9, 'F').up },
        { what: 'Reaction at F, right', unit: 'kN', hand: null, app: base(f9, 'F').right },
        { what: 'Moment at F, anticlockwise', unit: 'kN·m', hand: null, app: base(f9, 'F').moment },
        { what: 'Moment in beam BE at B', unit: 'kN·m', hand: null, app: on(f9, 'BE', 0).M },
        { what: 'Moment in beam BE at E', unit: 'kN·m', hand: null, app: on(f9, 'BE', 1).M },
        { what: 'Moment in beam CD at C', unit: 'kN·m', hand: null, app: on(f9, 'CD', 0).M },
        { what: 'Moment in beam CD at D', unit: 'kN·m', hand: null, app: on(f9, 'CD', 1).M },
        { what: 'Movement of C, right', unit: 'mm', hand: null, app: 1000 * f9.movements[2]!.right },
        { what: 'Largest movement up or down', unit: 'mm', hand: null, app: 1000 * peaks.vertical!.value },
      ],
    },
  ]
}

// --- Structures that must be refused ---

function refusals(): Refusal[] {
  const says = (result: { ok: boolean; message?: string }) => {
    if (result.ok) throw new Error('This should not have been solved.')
    return result.message!
  }
  const square: Place[] = [['A', 0, 0, 'pin'], ['B', 0, 3], ['C', 4, 3], ['D', 4, 0, 'pin']]
  return [
    {
      what: 'Beam 6 m long on two rollers, at 0 and 6 m, with 12 kN at 2 m',
      says: says(solveBeam(beam(6, [roller(0), roller(6)], [{ type: 'point', x: 2, P: 12 }]))),
    },
    {
      what: 'Beam 6 m long on one pin at 0, with 12 kN at 2 m',
      says: says(solveBeam(beam(6, [pin(0)], [{ type: 'point', x: 2, P: 12 }]))),
    },
    {
      what: 'Truss A (0, 0) pin, B (4, 0) roller, C (4, 3), D (0, 3), members AB, BC, CD, DA, with 5 kN down at D',
      says: says(
        solveTruss({
          E: 200,
          A: 1000,
          joints: [
            { name: 'A', x: 0, y: 0, support: 'pin', right: 0, down: 0 },
            { name: 'B', x: 4, y: 0, support: 'roller', right: 0, down: 0 },
            { name: 'C', x: 4, y: 3, support: null, right: 0, down: 0 },
            { name: 'D', x: 0, y: 3, support: null, right: 0, down: 5 },
          ],
          members: [['A', 'B'], ['B', 'C'], ['C', 'D'], ['D', 'A']].map(([from, to]) => ({ from: from!, to: to! })),
        }),
      ),
    },
    {
      what: 'Portal A (0, 0) pin, B (0, 3), C (4, 3), D (4, 0) pin, hinged in the beam at B and C, with 10 kN to the right at B',
      says: says(solveFrame(frame(square, 'AB BC DC', [push('B', 10)], 0.01, ['BC B', 'BC C']), { kind: 'case', index: 0 })),
    },
  ]
}

export const allProblems = () => ({ beams: beams(), trusses: trusses(), frames: frames(), refusals: refusals() })
