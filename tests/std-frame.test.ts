import { describe, expect, it } from 'vitest'
import { frameValuesAt, solveFrame, type Frame, type FrameLoad } from '../src/solver'
import { axesOf, sectionsToAsk, toFrame, type Sizes } from '../src/std/toFrame'
import { movementOf, reactionAt, solvedFrame, valuesAtEnd, valuesIn, within } from './frame-helpers'
import { readStd } from '../src/std/read'
import { fileWith, read, SAMPLES } from './std-helpers'

function open(contents: string, sizes: [string, Sizes][] = []) {
  const { frame, notes } = toFrame(read(contents).model, new Map(sizes))
  if (!frame) throw new Error(JSON.stringify(notes))
  return { frame, notes }
}
const refusals = (contents: string) =>
  toFrame(read(contents).model, new Map()).notes.filter(({ kind }) => kind !== 'check').map(({ line, text }) => `${line}: ${text}`)

// The expected values are those in SPEC-FRAMES.md, whose hand checks are in
// frame-spec.test.ts. Joints and members go by their numbers in the files.
describe('SPEC-FRAMES cases 1 to 5, from .std files', () => {
  it('1: cantilever column, 10 sideways at the top', () => {
    const { frame } = open(SAMPLES['case-1']!)
    const s = solvedFrame(frame)
    within(valuesAtEnd(s, 'J1', 'J2').V, 10)
    within(Math.abs(reactionAt(s, 'J1').moment), 30)
    within(movementOf(frame, s, 'J2').right * 1000, 9)
  })

  it('2: column, 100 down', () => {
    const { frame } = open(SAMPLES['case-2']!)
    const s = solvedFrame(frame)
    within(movementOf(frame, s, 'J2').up * 1000, -0.15)
    within(valuesAtEnd(s, 'J1', 'J2').N, -100)
  })

  it.each(['case-3', 'case-3-inches'])('3: pinned portal, 10 kN/m on the beam, from %s', (name) => {
    const s = solvedFrame(open(SAMPLES[name]!).frame)
    for (const base of ['J1', 'J4']) within(reactionAt(s, base).up, 30)
    within(reactionAt(s, 'J1').right, 5.192)
    within(reactionAt(s, 'J4').right, -5.192)
    within(valuesAtEnd(s, 'J2', 'J3').M, -20.77)
    within(valuesAtEnd(s, 'J3', 'J2').M, -20.77)
    within(valuesIn(s, 'J2', 'J3', 3).M, 24.23)
  })

  it('4: the same with fixed bases', () => {
    const s = solvedFrame(open(SAMPLES['case-4']!).frame)
    within(reactionAt(s, 'J1').right, 8.438)
    within(Math.abs(reactionAt(s, 'J1').moment), 11.25)
    within(Math.abs(reactionAt(s, 'J4').moment), 11.25)
    within(valuesAtEnd(s, 'J2', 'J3').M, -22.5)
    within(valuesIn(s, 'J2', 'J3', 3).M, 22.5)
  })

  it('5: pinned portal, 12 sideways at a knee', () => {
    const s = solvedFrame(open(SAMPLES['case-5']!).frame)
    for (const base of ['J1', 'J4']) within(reactionAt(s, base).right, -6)
    within(reactionAt(s, 'J1').up, -8)
    within(reactionAt(s, 'J4').up, 8)
    within(valuesAtEnd(s, 'J2', 'J3').M, 24)
    within(valuesAtEnd(s, 'J3', 'J2').M, -24)
  })

  it('gives the same answer in kN and m as in kips and inches, to rounding', () => {
    const [a, b] = ['case-3', 'case-3-inches'].map((name) => solvedFrame(open(SAMPLES[name]!).frame))
    for (const base of ['J1', 'J4']) {
      expect(reactionAt(a!, base).right).toBeCloseTo(reactionAt(b!, base).right, 9)
      expect(reactionAt(a!, base).up).toBeCloseTo(reactionAt(b!, base).up, 9)
    }
  })
})

describe('a plane file as a frame', () => {
  it('names joints, members, cases and combinations by their numbers', () => {
    const { frame } = open(fileWith({ loads: 'SELFWEIGHT\nLOAD 7\nJOINT LOAD\n3 FX 2\nLOAD COMB 10 BOTH\n1 1.5 7 -0.5\nLOAD COMB 11\n7 1' }))
    expect(frame.joints.map(({ name }) => name)).toEqual(['J1', 'J2', 'J3'])
    expect(frame.members.map(({ name, from, to }) => [name, from, to])).toEqual([['M1', 'J1', 'J2'], ['M2', 'J2', 'J3']])
    expect(frame.cases.map(({ name }) => name)).toEqual(['1 FIRST', 'Load 7'])
    expect(frame.combinations).toEqual([
      { name: '10 BOTH', factors: [1.5, -0.5] },
      { name: 'Combination 11', factors: [0, 1] },
    ])
  })

  it('makes SELFWEIGHT a uniform load of density × area × factor, and adds it to others', () => {
    // 77 kN/m³ × 0.01 m² = 0.77 kN/m down, with 5 kN/m more on member 2.
    const { frame } = open(fileWith({ loads: 'SELFWEIGHT Y -1\nMEMBER LOAD\n2 UNI GY -5' }))
    const [first, second] = frame.cases[0]!.loads as Extract<FrameLoad, { type: 'uniform' }>[]
    expect(first).toMatchObject({ type: 'uniform', from: 'J1', to: 'J2', right: 0 })
    expect(first!.down).toBeCloseTo(0.77, 12)
    expect(second!.down).toBeCloseTo(5.77, 12)
    // The whole weight arrives at the support: 0.77·4 + 5·2 = 13.08.
    expect(reactionAt(solvedFrame(frame), 'J1').up).toBeCloseTo(13.08, 9)
  })

  it('groups members by section and E', () => {
    const { frame } = open(fileWith({ model: 'MEMBER PROPERTY\n2 PRIS YD 0.5 ZD 0.3\nCONSTANTS\nE 25000000 MEMB 2' }))
    // A = 0.5·0.3 = 0.15, I = 0.3·0.5³/12 = 0.003125.
    expect(frame.groups).toEqual([
      { name: 'Section 1', E: 200, A: 0.01, I: 1e-4 },
      { name: 'Section 2', E: 25, A: 0.15, I: expect.closeTo(0.003125, 12) },
    ])
    expect(frame.members.map(({ group }) => group)).toEqual(['Section 1', 'Section 2'])
  })

  it('asks once for each section from a table', () => {
    const contents = fileWith({ model: 'MEMBER PROPERTY INDIAN\n1 2 TABLE ST ISMB300\nCONSTANTS\nE 205000000 MEMB 2' })
    const { model } = read(contents)
    expect(sectionsToAsk(model)).toEqual(['ST ISMB300'])
    const { frame } = open(contents, [['ST ISMB300', { A: 0.005, I: 9e-5 }]])
    expect(frame.groups).toEqual([
      { name: 'ST ISMB300', E: 200, A: 0.005, I: 9e-5 },
      { name: 'ST ISMB300 (2)', E: 205, A: 0.005, I: 9e-5 },
    ])
  })

  it('reads releases, and hinges a truss member at both ends', () => {
    const { frame } = open(fileWith({ model: 'MEMBER RELEASE\n1 START MY MZ\nMEMBER TRUSS\n2' }))
    expect(frame.members.map(({ releaseFrom, releaseTo }) => [releaseFrom, releaseTo])).toEqual([[true, false], [true, true]])
  })

  it('reads a roller, and a support that holds nothing in the plane', () => {
    const { frame } = open(fileWith({ model: 'SUPPORTS\n2 FIXED BUT FX MZ\n3 FIXED BUT FX FY MZ' }))
    expect(frame.joints.map(({ support }) => support)).toEqual(['fixed', 'roller', null])
  })

  it('leaves out joints that join nothing, and says so', () => {
    const { frame, notes } = open(fileWith({ start: 'JOINT COORDINATES\n1 0 0 0; 2 2 0 0; 9 5 5 3\nMEMBER INCIDENCES\n1 1 2' }))
    expect(frame.joints).toHaveLength(2)
    expect(notes).toMatchObject([{ kind: 'check', text: 'Joint 9 joins no member, so it was left out.' }])
  })

  it.each([
    [{ model: 'SUPPORTS\n2 FIXED BUT FY MZ' }, /^15: Joint 2 is held in a way/],
    [{ model: 'SUPPORTS\n2 FIXED BUT FX' }, /^15: Joint 2 is held in a way/],
    [{ model: 'MEMBER RELEASE\n2 START FX' }, /^15: Member 2 is released in FX or FY/],
    [{ start: 'JOINT COORDINATES\n1 0 0 0; 2 2 0 1\nMEMBER INCIDENCES\n1 1 2' }, /^1: The joints of a PLANE file must all have the same z/],
    [{ start: 'JOINT COORDINATES\n1 0 0 0; 2 2 0 0\nMEMBER INCIDENCES\n1 1 2; 5 2 1' }, /^6: Members 1 and 5 join the same two joints/],
    [{ loads: 'JOINT LOAD\n2 FZ 1' }, /^17: This load acts out of the plane/],
    [{ loads: 'MEMBER LOAD\n1 UNI GZ 1' }, /^17: This load acts out of the plane/],
    [{ loads: 'SELFWEIGHT Z 1' }, /^16: This load acts out of the plane/],
    [{ loads: 'MEMBER LOAD\n1 CMOM GX 1 1' }, /^17: This load acts out of the plane/],
    [{ loads: 'MEMBER LOAD\n1 CON GY -1 2.5' }, /^17: The load is beyond the end of member 1, which is 2 m long/],
    [{ loads: 'MEMBER LOAD\n1 UNI GY -1 2 3' }, /^17: The load starts beyond the end of member 1/],
  ])('refuses %j', (parts, reason) => {
    const found = refusals(fileWith(parts))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatch(reason)
  })
})

describe('notes on differences from STAAD', () => {
  const checks = (contents: string, sizes: [string, Sizes][] = []) => open(contents, sizes).notes.map(({ command }) => command)
  it('warns of shear deformation only where STAAD has it', () => {
    expect(checks(fileWith())).toEqual([])
    const deep = fileWith({ model: 'MEMBER PROPERTY\n2 PRIS YD 0.5 ZD 0.3' })
    expect(checks(deep)).toEqual(['Shear deformation'])
    expect(open(deep).notes[0]!.text).toContain('for 1 of 2 members')
    expect(checks(deep.replace('JOINT COORDINATES', 'SET SHEAR\nJOINT COORDINATES'))).toEqual([])
    expect(checks(fileWith({ model: 'MEMBER PROPERTY\nALL TABLE ST ISMB300' }), [['ST ISMB300', { A: 1, I: 1 }]])).toEqual(['Shear deformation'])
  })
  it('warns of loads on truss members', () => {
    expect(checks(fileWith({ model: 'MEMBER TRUSS\n2', loads: 'MEMBER LOAD\n2 UNI GY -1' }))).toEqual(['MEMBER TRUSS'])
  })
})

describe('the directions of loads on members', () => {
  // One member from the origin, 5 m long, drawn in each direction.
  const slopes: [x: number, y: number][] = [[5, 0], [4, 3], [3, 4], [0, 5], [-3, 4], [-4, 3], [-5, 0], [-4, -3], [0, -5], [4, -3]]
  const loaded = ([x, y]: [number, number], load: string) =>
    open(
      fileWith({
        start: `JOINT COORDINATES\n1 0 0 0; 2 ${x} ${y} 0\nMEMBER INCIDENCES\n1 1 2`,
        loads: `MEMBER LOAD\n1 ${load}`,
      }),
    ).frame.cases[0]!.loads[0]!

  // Local y points up whichever way the member runs. On an upright member it
  // is to the left going up, and to the right going down, so that local z
  // stays along global Z: for x = (0, 1), z × x = (−1, 0).
  const LOCAL_Y: [number, number][] = [[0, 1], [-0.6, 0.8], [-0.8, 0.6], [-1, 0], [0.8, 0.6], [0.6, 0.8], [0, 1], [-0.6, 0.8], [1, 0], [0.6, 0.8]]

  it.each(slopes.map((slope, n) => [slope, LOCAL_Y[n]!] as const))('local y of a member to (%s) is (%s)', (slope, [right, up]) => {
    const load = loaded(slope, 'UNI Y 10')
    if (load.type !== 'uniform') throw new Error('not uniform')
    expect(load.right).toBeCloseTo(10 * right, 12)
    expect(load.down).toBeCloseTo(-10 * up, 12)
  })

  it.each(slopes)('local x of a member to (%s, %s) runs along it', (x, y) => {
    expect(loaded([x, y], 'CON X 10 1')).toMatchObject({ type: 'point', at: 1, right: 2 * x, down: y === 0 ? 0 : -2 * y })
  })

  it('local z, and so a local moment, turns over on members drawn to the left', () => {
    for (const [x, y] of slopes) {
      const { x: along, y: across, z } = axesOf([0, 0], [x, y])
      // z is the cross product of x and y.
      expect(along[0] * across[1] - along[1] * across[0]).toBeCloseTo(z, 12)
      expect(loaded([x, y], 'CMOM Z 4 1')).toMatchObject({ type: 'moment', at: 1, moment: x < 0 ? -4 : 4 })
      expect(loaded([x, y], 'CMOM GZ 4 1')).toMatchObject({ moment: 4 })
    }
  })

  it('spreads a projected load over the width or height it covers', () => {
    // 5 m long, 4 m wide and 3 m high: 10 kN/m over 4 m is 40 kN, or 8 kN/m along it.
    expect(loaded([4, 3], 'UNI PY -10')).toMatchObject({ type: 'uniform', right: 0, down: 8 })
    // 10 kN/m over 3 m of height is 30 kN, or 6 kN/m along it.
    expect((loaded([4, 3], 'UNI PX 10') as { right: number }).right).toBeCloseTo(6, 12)
    expect(loaded([4, 3], 'UNI GY -10')).toMatchObject({ right: 0, down: 10 })
    expect(loaded([4, 3], 'CON PY -10 2')).toMatchObject({ type: 'point', at: 2, down: 10 })
  })

  it('puts a point load with no distance in the middle', () => {
    expect(loaded([5, 0], 'CON GY -10')).toMatchObject({ type: 'point', at: 2.5 })
  })

  it('ends a load at the end of the member, and measures it from the start', () => {
    expect(loaded([-5, 0], 'UNI GY -10 1 3')).toMatchObject({ type: 'part', from: 'J1', to: 'J2', start: 1, end: 3, down: 10 })
    expect(loaded([5, 0], 'UNI GY -10 2 9')).toMatchObject({ type: 'part', start: 2, end: 5 })
    expect(loaded([5, 0], 'UNI GY -10 0 5')).toMatchObject({ type: 'uniform', down: 10 })
  })
})

describe('answers from files with other loads', () => {
  const beam = (loads: string, members = '1 1 2') => `STAAD PLANE
UNIT METER KN
JOINT COORDINATES
1 0 0 0; 2 6 0 0
MEMBER INCIDENCES
${members}
MEMBER PROPERTY
1 PRIS AX 0.01 IZ 0.0001
CONSTANTS
E 200000000 ALL
SUPPORTS
1 PINNED
2 FIXED BUT FX MZ
LOAD 1
MEMBER LOAD
${loads}
PERFORM ANALYSIS
FINISH`
  const solve = (frame: Frame) => solvedFrame(frame)

  it.each(['1 1 2', '1 2 1'])('a load on part of a beam, and a moment, with members %s', (members) => {
    // 12 kN/m from 1 to 3 m of the left end: 24 kN at 2 m. Right = 24·2/6 = 8, left = 16.
    const places = members === '1 1 2' ? '1 3' : '3 5'
    const s = solve(open(beam(`1 UNI GY -12 ${places}`, members)).frame)
    expect(reactionAt(s, 'J1').up).toBeCloseTo(16, 9)
    expect(reactionAt(s, 'J2').up).toBeCloseTo(8, 9)
    // Shear is zero 16/12 m into the load, at 2.3333 m: M = 16·2.3333 − 12·1.3333²/2 = 26.6667.
    expect(valuesIn(s, 'J1', 'J2', 1 + 16 / 12).M).toBeCloseTo(26.6666667, 6)

    // 30 kN·m anticlockwise at 2 m from the left: left = 30/6 = 5 up, and the
    // moment goes from 5·2 = 10 to −20.
    const at = members === '1 1 2' ? 2 : 4
    const m = solve(open(beam(`1 CMOM GZ 30 ${at}`, members)).frame)
    expect(reactionAt(m, 'J1').up).toBeCloseTo(5, 9)
    expect(reactionAt(m, 'J2').up).toBeCloseTo(-5, 9)
    const { left, right } = frameValuesAt(m.members[0]!, 2)
    expect(left.M).toBeCloseTo(10, 9)
    expect(right.M).toBeCloseTo(-20, 9)
  })

  it('an unstable plane file says so, without numbers', () => {
    const { frame } = open(SAMPLES['case-3']!.replace('1 4 PINNED', '1 PINNED'))
    expect(solveFrame(frame, { kind: 'case', index: 0 })).toMatchObject({ ok: false, kind: 'unstable' })
  })
})

describe('damaged files all the way through', () => {
  it('open and solve, or are refused, but never throw or give a number that is not one', () => {
    let seed = 777
    const random = (max: number) => Math.floor((((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * max)
    const files = [...Object.values(SAMPLES), fileWith({ model: 'MEMBER RELEASE\n1 START MZ', loads: 'SELFWEIGHT\nMEMBER LOAD\n1 UNI Y -3 0.5 1.5\n2 CMOM GZ 4 1' })]
    const counts = { solved: 0, refused: 0 }
    for (let n = 0; n < 3000; n++) {
      const text = files[random(files.length)]!
      const at = random(text.length)
      const damaged = text.slice(0, at) + String.fromCharCode(32 + random(95)) + text.slice(at + random(3))
      const { model, isWhole } = readStd(damaged)
      const frame = isWhole ? toFrame(model, new Map()).frame : null
      const result = frame && solveFrame(frame, { kind: 'case', index: 0 })
      if (!result?.ok) {
        counts.refused++
        continue
      }
      counts.solved++
      for (const { right, up, moment } of result.reactions) expect([right, up, moment].every(Number.isFinite)).toBe(true)
    }
    // Both kinds must come up for this to have tested anything.
    expect(Math.min(counts.solved, counts.refused)).toBeGreaterThan(500)
  })
})
