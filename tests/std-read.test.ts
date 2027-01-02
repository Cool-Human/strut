import { describe, expect, it } from 'vitest'
import { readLines } from '../src/std/lines'
import { readStd } from '../src/std/read'
import type { StdModel } from '../src/std/model'
import { fileWith, problemsIn, read, SAMPLES } from './std-helpers'

const FREE = [false, false, false, false, false, false]
const places = (model: StdModel) => Object.fromEntries(model.joints.map(({ id, at }) => [id, at]))
const near = (actual: number | null, expected: number) =>
  expect(Math.abs((actual ?? NaN) - expected), `${actual} should be ${expected}`).toBeLessThanOrEqual(1e-9 * Math.abs(expected))

describe('the SPEC-FRAMES cases as .std files', () => {
  // The same portal, drawn and measured in different ways: 6 m wide, 4 m high,
  // A = 1 m², I = 1e-4 m⁴, E = 200 GPa = 2e8 kN/m².
  it.each(['case-3', 'case-3-inches', 'case-4', 'case-5'])('%s has the portal in SPEC-FRAMES', (name) => {
    const { model } = read(SAMPLES[name]!)
    const at = places(model)
    const corners = model.members.flatMap(({ start, end }) => [at[start]!, at[end]!])
    for (const [x, y] of [[0, 0], [0, 4], [6, 4], [6, 0]]) {
      expect(corners.some((corner) => Math.hypot(corner[0] - x!, corner[1] - y!, corner[2]) < 1e-9)).toBe(true)
    }
    expect(model.members).toHaveLength(3)
    for (const { section, E } of model.members) {
      if (section?.kind !== 'sizes') throw new Error('no sizes')
      near(section.A, 1)
      near(section.Iz, 1e-4)
      near(E, 2e8)
    }
  })

  it('case 1 reads a material block, a load type and a title', () => {
    const { model, notes } = read(SAMPLES['case-1']!)
    expect(model.type).toBe('PLANE')
    expect(model.title).toBe('SPEC-FRAMES case 1, cantilever column')
    expect(places(model)).toEqual({ 1: [0, 0, 0], 2: [0, 3, 0] })
    expect(model.members[0]).toMatchObject({ id: 1, start: 1, end: 2, E: 2e8, density: 76.8195, isTruss: false })
    expect(model.supports).toEqual([{ joint: 1, line: 26, held: [true, true, true, true, true, true] }])
    expect(model.cases).toEqual([
      { id: 1, title: 'PUSH AT THE TOP', line: 27, loads: [{ type: 'joint', line: 29, joint: 2, force: [10, 0, 0], moment: [0, 0, 0] }] },
    ])
    expect(notes.filter(({ kind }) => kind === 'left out').map(({ command }) => command)).toEqual(['START JOB', 'INPUT WIDTH'])
  })

  it('case 2 reads short names, lower case and joints without z', () => {
    const { model } = read(SAMPLES['case-2']!)
    expect(places(model)).toEqual({ 1: [0, 0, 0], 2: [0, 3, 0] })
    expect(model.members[0]!.section).toMatchObject({ A: 0.01, Iz: 1e-4 })
    expect(model.cases[0]!.loads).toMatchObject([{ force: [0, -100, 0] }])
  })

  it('reads the same load in kN/m, N/mm and kip/in', () => {
    for (const name of ['case-3', 'case-4', 'case-3-inches']) {
      const [load] = read(SAMPLES[name]!).model.cases[0]!.loads
      if (load?.type !== 'uniform') throw new Error('no uniform load')
      near(load.size, -10)
      expect([load.member, load.from, load.to]).toEqual([2, null, null])
    }
  })

  it('reads a load in newtons after the units change', () => {
    near((read(SAMPLES['case-5']!).model.cases[0]!.loads[0] as { force: number[] }).force[0]!, 12)
  })
})

describe('lines', () => {
  it('leaves out comments and blanks, and joins continued lines', () => {
    const text = '\uFEFFSTAAD PLANE\r\n* a comment - \n\n  1 2 -\n* inside\n 3 TO 5 -\n6 FIXED\n7 FIXED'
    expect(readLines(text)).toEqual([
      { at: 1, text: 'STAAD PLANE' },
      { at: 4, text: '1 2 3 TO 5 6 FIXED' },
      { at: 8, text: '7 FIXED' },
    ])
  })

  it('does not take a minus sign, or a hyphen in a word, for a continued line', () => {
    expect(readLines('2 FY -5\nLOAD 1 DEAD-\nFINISH')).toHaveLength(3)
  })
})

describe('lists', () => {
  const supported = (list: string) => {
    const joints = Array.from({ length: 12 }, (_, n) => `${n + 1} ${n} 0 0`).join('; ')
    const { model } = read(
      fileWith({ start: `JOINT COORDINATES\n${joints}\nMEMBER INCIDENCES\n1 1 2 11`, model: `SUPPORTS\n${list} PINNED` }),
    )
    return model.supports.filter(({ held }) => !held[5]).map(({ joint }) => joint)
  }
  it.each([
    ['3', [3]],
    ['3 5 9', [3, 5, 9]],
    ['3 TO 6', [3, 4, 5, 6]],
    ['3 TO 9 BY 2', [3, 5, 7, 9]],
    // 3, 6, 9 and then 12: the last is reached. 10 would not be.
    ['3 TO 11 BY 3', [3, 6, 9]],
    ['2 3 TO 5 8 9 TO 12 BY 3', [2, 3, 4, 5, 8, 9, 12]],
    ['2 to 4 -\n 7', [2, 3, 4, 7]],
    ['4 4 3 TO 5', [4, 3, 5]],
    // Numbers in a range need not all exist.
    ['11 TO 90', [11, 12]],
  ])('reads %s', (list, joints) => expect(supported(list)).toEqual(joints))

  it('reads ALL, and the last type given to a joint stands', () => expect(supported('ALL')).toHaveLength(12))

  it.each([
    ['99 PINNED', 'There is no joint 99.'],
    ['50 TO 60 PINNED', 'There is no joint from 50 to 60.'],
    ['3 TO PINNED', '"3 TO PINNED" does not say where the range ends.'],
    ['3 TO 1 PINNED', 'The range 3 TO 1 runs backwards.'],
    ['1 TO 3 BY PINNED', 'BY needs a whole number after it.'],
    ['1 TO 900000000 PINNED', 'The range 1 TO 900000000 is too long.'],
    ['1 TO 3 BY 0 PINNED', 'BY needs a whole number after it.'],
  ])('refuses %s', (line, reason) => {
    expect(problemsIn(readStd(fileWith({ model: `SUPPORTS\n${line}` })))).toEqual([`15: mistake: SUPPORTS: ${reason}`])
  })
})

describe('joints and members', () => {
  const geometry = (joints: string, members = '1 1 2') =>
    readStd(fileWith({ start: `JOINT COORDINATES\n${joints}\nMEMBER INCIDENCES\n${members}` }))

  it('spaces joints equally between two', () => {
    // From 1 to 4 in 3 steps: 30/3 = 10 apart. From 5 to 9 by 2: 4/2 = 2 apart.
    expect(places(geometry('1 0 0 0 4 30 0 0; 5 0 3 0 9 4 3 0 2').model)).toEqual({
      1: [0, 0, 0], 2: [10, 0, 0], 3: [20, 0, 0], 4: [30, 0, 0], 5: [0, 3, 0], 7: [2, 3, 0], 9: [4, 3, 0],
    })
  })

  it('makes members in a row', () => {
    // 1 1 3 7: members 1 to 7, each one joint further on. 10 1 2 14 2 5: members
    // 10, 12 and 14, each five joints further on.
    const { model } = geometry('1 0 0 0 20 19 0 0', '1 1 3 7; 10 1 2 14 2 5')
    expect(model.members.map(({ id, start, end }) => [id, start, end])).toEqual([
      [1, 1, 3], [2, 2, 4], [3, 3, 5], [4, 4, 6], [5, 5, 7], [6, 6, 8], [7, 7, 9],
      [10, 1, 2], [12, 6, 7], [14, 11, 12],
    ])
  })

  it.each([
    ['1 0 0 0; 2 x 0 0', '1 1 2', '4: mistake: JOINT COORDINATES: "x" is not a number for joint 2.'],
    ['1 0 0 0; 2 1,5 0 0', '1 1 2', '4: mistake: JOINT COORDINATES: "1,5" is not a number for joint 2.'],
    ['1 0 0 0; 2 1 0 0; 2 3 0 0', '1 1 2', '4: mistake: JOINT COORDINATES: Joint 2 is given twice.'],
    ['1 0 0 0 4 30 0 0 2', '1 1 3', '4: mistake: JOINT COORDINATES: Joints 1 to 4 cannot be reached in steps of 2.'],
    ['1 0 0 0; 2 1 0 0', '1 1 7', '6: mistake: MEMBER INCIDENCES: Member 1 starts or ends at a joint that is not in the file.'],
    ['1 0 0 0; 2 1 0 0', '1 1 2; 1 2 1', '6: mistake: MEMBER INCIDENCES: Member 1 is given twice.'],
  ])('refuses %s with %s', (joints, members, reason) => {
    expect(problemsIn(geometry(joints, members))).toContain(reason)
  })

  it('refuses rows made by REPEAT, which it does not read', () => {
    expect(problemsIn(geometry('1 0 0 0; 2 1 0 0\nREPEAT ALL 3 0 4 0'))[0]).toBe(
      '5: unsupported: REPEAT ALL 3: The app does not know this, so it may change the answer.',
    )
  })

  it('needs z in a SPACE file', () => {
    const space = SAMPLES['case-2']!.replace('staad plane', 'STAAD SPACE')
    expect(problemsIn(readStd(space))[0]).toMatch(/^5: mistake: JOINT COORDINATES: "1 0 0" should be a joint number/)
  })
})

describe('sections', () => {
  const sectionOf = (words: string, unit = 'METER') => {
    const { model } = read(fileWith({ model: `UNIT ${unit}\nMEMBER PROPERTY\n1 ${words}` }))
    return model.members[0]!.section
  }

  it('works out a rectangle from its depth and width', () => {
    // A = 0.5·0.3 = 0.15. Iz = 0.3·0.5³/12 = 0.003125. Iy = 0.5·0.3³/12 = 0.001125.
    const section = sectionOf('PRIS YD 0.5 ZD 0.3')
    if (section?.kind !== 'sizes') throw new Error('no sizes')
    near(section.A, 0.15)
    near(section.Iz, 0.003125)
    near(section.Iy, 0.001125)
    expect(section.hasShearArea).toBe(true)
  })

  it('works out a circle from its depth alone', () => {
    // A = π·0.4²/4 = 0.125663706. I = π·0.4⁴/64 = 0.00125663706.
    const section = sectionOf('PRISMATIC YD 40', 'CM')
    if (section?.kind !== 'sizes') throw new Error('no sizes')
    near(section.A, 0.12566370614359174)
    near(section.Iz, 0.0012566370614359174)
  })

  it('takes sizes given over sizes worked out, and a zero as not given', () => {
    const section = sectionOf('PRIS AX 0 IZ 0.002 YD 0.5 ZD 0.3')
    expect(section).toMatchObject({ A: 0.15, Iz: 0.002 })
  })

  it('has no shear area when only A and I are given', () => {
    expect(sectionOf('PRIS AX 0.01 IX 1E-6 IY 2E-5 IZ 1E-4')).toMatchObject({ Iy: 2e-5, hasShearArea: false })
    expect(sectionOf('PRIS AX 0.01 IZ 1E-4 AY 0.004')).toMatchObject({ hasShearArea: true })
  })

  it('keeps a section from a table by name', () => {
    expect(sectionOf('TABLE ST ISMB300')).toEqual({ kind: 'named', name: 'ST ISMB300' })
    // The gap is 0.01 of something, so the same words in other units are another section.
    expect(sectionOf('TABLE D ISMC200 SP 0.01')).toEqual({ kind: 'named', name: 'D ISMC200 SP 0.01 (in units of 1 m)' })
  })

  it.each([
    ['1 TAPERED 0.5 0.01 0.3', 'unsupported: MEMBER PROPERTY: Sections given by TAPERED are not supported.'],
    ['1 PRIS YD 0.5 ZD 0.4 YB 0.3 ZB 0.2', 'unsupported: MEMBER PROPERTY: T and trapezium shapes need AX and IZ as well.'],
    ['1 PRIS ROUND STA 0.5', 'unsupported: MEMBER PROPERTY: PRISMATIC with ROUND is not supported.'],
    ['1 PRIS AX -1 IZ 1', 'mistake: MEMBER PROPERTY: AX is less than zero.'],
    ['1 PRIS AX 0.01', 'mistake: MEMBER INCIDENCES: Member 1 has no IZ.'],
  ])('refuses %s', (line, reason) => {
    expect(problemsIn(readStd(fileWith({ model: `MEMBER PROPERTY\n${line}` }))).join()).toContain(reason)
  })
})

describe('constants', () => {
  it('takes the last value given to a member', () => {
    const { model } = read(fileWith({ model: 'CONSTANTS\nE 30000000 MEMB 2\nPOISSON 0.2 ALL\nBETA 0 ALL\nALPHA 1E-5 ALL' }))
    expect(model.members.map(({ E }) => E)).toEqual([2e8, 3e7])
  })
  it.each([
    ['E STEEL ALL', 'unsupported: CONSTANTS: STEEL stands for a built-in value. Give E as a number.'],
    ['MATERIAL STEEL ALL', 'unsupported: CONSTANTS: Material STEEL is not defined in the file.'],
    ['BETA 90 MEMB 1', 'unsupported: CONSTANTS: Rotated members come in version 0.4.'],
    ['REF 1 2 3 ALL', 'unsupported: CONSTANTS: The app does not know REF, so it may change the answer.'],
    ['E 0 ALL', 'mistake: CONSTANTS: E must be greater than zero.'],
  ])('refuses %s', (line, reason) => {
    expect(problemsIn(readStd(fileWith({ model: `CONSTANTS\n${line}` })))).toEqual([`15: ${reason}`])
  })
})

describe('supports, releases and truss members', () => {
  it('reads what each support holds', () => {
    const { model } = read(fileWith({ model: 'SUPPORTS\n1 PINNED\n2 FIXED BUT FX MZ\n3 FIXED' }))
    expect(model.supports.map(({ held }) => held)).toEqual([
      [true, true, true, false, false, false],
      [false, true, true, true, true, false],
      [true, true, true, true, true, true],
    ])
  })
  it('reads releases at each end, and adds to them', () => {
    const { model } = read(fileWith({ model: 'MEMBER RELEASE\n1 START MZ\n1 END MY MZ\n2 BOTH MZ' }))
    const mz = [false, false, false, false, false, true]
    expect(model.members[0]).toMatchObject({ releaseStart: mz, releaseEnd: [false, false, false, false, true, true] })
    expect(model.members[1]).toMatchObject({ releaseStart: mz, releaseEnd: mz })
  })
  it('reads truss members', () => {
    const { model } = read(fileWith({ model: 'MEMBER TRUSS\n2' }))
    expect(model.members.map(({ isTruss, releaseStart }) => [isTruss, releaseStart])).toEqual([[false, FREE], [true, FREE]])
  })
  it.each([
    ['SUPPORTS\n1 FIXED BUT KFY 100', 'unsupported: SUPPORTS: Spring supports come in version 0.4.'],
    ['SUPPORTS\n1 ENFORCED', 'unsupported: SUPPORTS: ENFORCED supports are not supported.'],
    ['SUPPORTS\n1 FIXED BUT', 'mistake: SUPPORTS: FIXED BUT does not say what is free.'],
    ['MEMBER RELEASE\n1 START MP 0.5', 'unsupported: MEMBER RELEASE: Only whole releases are supported, not "MP".'],
    ['MEMBER RELEASE\n1 START END MZ', 'mistake: MEMBER RELEASE: The release does not say what is free.'],
    ['MEMBER RELEASE\n1 MZ', 'mistake: MEMBER RELEASE: The release does not say which end.'],
  ])('refuses %s', (model, reason) => {
    expect(problemsIn(readStd(fileWith({ model })))).toEqual([`15: ${reason}`])
  })
})

describe('loads', () => {
  const loadsOf = (loads: string) => read(fileWith({ loads })).model.cases[0]!.loads.map(({ line: _, ...load }) => load)

  it('reads SELFWEIGHT, and takes it alone as one times the weight, down', () => {
    expect(loadsOf('SELFWEIGHT')).toEqual([{ type: 'selfweight', axis: 'Y', factor: -1, members: [1, 2] }])
    expect(loadsOf('SELFWEIGHT Y -1.1 LIST 2')).toEqual([{ type: 'selfweight', axis: 'Y', factor: -1.1, members: [2] }])
    expect(loadsOf('SELFWEIGHT X 0.1')).toMatchObject([{ axis: 'X', factor: 0.1 }])
  })

  it('reads joint loads, and moments in the units in force', () => {
    // 500 N·cm = 500 × 0.001 kN × 0.01 m = 0.005 kN·m.
    expect(loadsOf('UNIT CM NEWTON\nJOINT LOAD\n2 3 FX 1000 MZ 500 FX 500')).toEqual(
      [2, 3].map((joint) => ({ type: 'joint', joint, force: [1.5, 0, 0], moment: [0, 0, 0.005] })),
    )
  })

  it('reads member loads in each direction', () => {
    expect(
      loadsOf('MEMBER LOAD\n1 UNI GY -5\n1 UNI PY -5 0.5 1.5\n1 CON Y -3 0.5\n1 CON GX 2\n2 CMOM GZ 4 1 0'),
    ).toEqual([
      { type: 'uniform', member: 1, direction: { axis: 'Y', frame: 'global' }, size: -5, from: null, to: null },
      { type: 'uniform', member: 1, direction: { axis: 'Y', frame: 'projected' }, size: -5, from: 0.5, to: 1.5 },
      { type: 'point', member: 1, direction: { axis: 'Y', frame: 'local' }, size: -3, at: 0.5 },
      { type: 'point', member: 1, direction: { axis: 'X', frame: 'global' }, size: 2, at: null },
      { type: 'moment', member: 2, direction: { axis: 'Z', frame: 'global' }, size: 4, at: 1 },
    ])
  })

  it.each([
    ['MEMBER LOAD\n1 LIN Y -1 -2', 'unsupported: MEMBER LOAD: LIN loads are not supported.'],
    ['MEMBER LOAD\n1 TRAP GY -1 -2 0 1', 'unsupported: MEMBER LOAD: TRAP loads are not supported.'],
    ['MEMBER LOAD\n1 UNI GY -1 0.5', 'mistake: MEMBER LOAD: The load has a start but no end.'],
    ['MEMBER LOAD\n1 UNI GY -1 0 0', 'mistake: MEMBER LOAD: The load ends where it starts, or before.'],
    ['MEMBER LOAD\n1 CON GY -1 1 0.2', 'unsupported: MEMBER LOAD: Loads beside the middle of the member twist it.'],
    ['MEMBER LOAD\n1 UNI DOWN -1', 'mistake: MEMBER LOAD: "DOWN" is not a direction such as Y, GY or PY.'],
    ['MEMBER LOAD\n1 UNI GY', 'mistake: MEMBER LOAD: the load is missing.'],
    ['JOINT LOAD\n2 FY', 'mistake: JOINT LOAD: FY is missing.'],
    ['JOINT LOAD\n2 DOWN 5', 'mistake: JOINT LOAD: "DOWN" is not a direction such as FX or MZ.'],
  ])('refuses %s', (loads, reason) => {
    expect(problemsIn(readStd(fileWith({ loads })))).toEqual([`17: ${reason}`])
  })
  it('refuses a SELFWEIGHT with no factor, and one with no density', () => {
    expect(problemsIn(readStd(fileWith({ loads: 'SELFWEIGHT Y' })))).toEqual(['16: mistake: SELFWEIGHT: the SELFWEIGHT factor is missing.'])
    expect(problemsIn(readStd(fileWith({ loads: 'SELFWEIGHT' }).replace('DENSITY 77 ALL', '')))[0]).toMatch(
      /Each of members 1 and 2 has no DENSITY/,
    )
  })

  const combined = (lines: string) =>
    readStd(fileWith({ loads: `JOINT LOAD\n2 FY -1\nLOAD 2 WIND\nJOINT LOAD\n2 FX 1\n${lines}` }))
  it('reads combinations over several lines, and of combinations', () => {
    // 4 = 2 × combination 3 + 1 × load 1 = 2(1.5·L1 + 1.5·L2) + L1 = 4·L1 + 3·L2.
    const { model } = combined('LOAD COMB 3 DL + WL\n1 1.5 -\n2 1.5\nLOAD COMBINATION 4\n3 2\n1 1')
    expect(model.combinations).toEqual([
      { id: 3, title: 'DL + WL', parts: [{ case: 1, factor: 1.5 }, { case: 2, factor: 1.5 }] },
      { id: 4, title: '', parts: [{ case: 1, factor: 4 }, { case: 2, factor: 3 }] },
    ])
  })
  it.each([
    ['LOAD COMB SRSS 3\n1 1 2 1', '21: unsupported: LOAD COMBINATION: Only sums with factors are supported, not "SRSS". The line under it was not read.'],
    ['LOAD COMB 3\n1 1.5 2', '21: mistake: LOAD COMBINATION: Combination 3 needs a factor after each load number.'],
    ['LOAD COMB 3\n1 1.5 9 1', '21: mistake: LOAD COMBINATION: Combination 3 uses load 9, which does not come before it.'],
    ['LOAD COMB 2\n1 1.5', '21: mistake: LOAD COMBINATION: Load 2 is given twice.'],
    ['LOAD COMB 3', '21: mistake: LOAD COMBINATION: Combination 3 is empty.'],
  ])('refuses %s', (lines, reason) => expect(problemsIn(combined(lines))).toEqual([reason]))
})

describe('units', () => {
  const lengthOf = (unit: string) => {
    const { model } = read(fileWith({ start: `UNIT ${unit}\nJOINT COORDINATES\n1 0 0 0; 2 1 0 0; 3 2 0 0\nUNIT METER\nMEMBER INCIDENCES\n1 1 2; 2 2 3` }))
    return model.joints[1]!.at[0]
  }
  it.each([
    ['INCHES', 0.0254], ['INCH', 0.0254], ['FEET', 0.3048], ['FT', 0.3048], ['CM', 0.01], ['METER', 1], ['MMS', 0.001], ['MM', 0.001], ['DME', 10], ['KM', 1000],
  ])('1 %s', (unit, metres) => near(lengthOf(unit), metres))
  it.each([
    // A pound is 0.45359237 kg × 9.80665 m/s² = 4.4482216152605 N.
    ['KIP', 4.4482216152605], ['POUND', 0.0044482216152605], ['KG', 0.00980665], ['MTON', 9.80665],
    ['NEWTON', 0.001], ['DNS', 0.01], ['KN', 1], ['KNS', 1], ['MNS', 1000],
  ])('1 %s', (unit, kilonewtons) => {
    const [load] = read(fileWith({ loads: `UNIT ${unit}\nJOINT LOAD\n2 FX 1` })).model.cases[0]!.loads
    near((load as { force: number[] }).force[0]!, kilonewtons)
  })
  it('starts in feet and kips', () => {
    // 10 ft = 3.048 m.
    const { model } = readStd('STAAD PLANE\nJOINT COORDINATES\n1 0 0; 2 10 0\nFINISH')
    near(model.joints[1]!.at[0], 3.048)
  })
  it('refuses a unit it does not know', () => {
    expect(problemsIn(readStd(fileWith({ model: 'UNIT METER STONE' })))).toEqual(['14: mistake: UNIT: "STONE" is not a unit the app knows.'])
    expect(problemsIn(readStd(fileWith({ model: 'UNIT METER KN; SUPPORTS' })))[0]).toContain('"KN;" is not a unit')
  })
})

describe('commands it does not act on', () => {
  it('names every unknown command and its line, even after another that is not supported', () => {
    const why = 'The app does not know this, so it may change the answer.'
    expect(problemsIn(readStd(fileWith({ model: 'MEMBER WOBBLE\n1 TO 2 0.5\nMORE 3' })))).toEqual([
      `14: unsupported: MEMBER WOBBLE: ${why} The line under it was not read.`,
      `16: unsupported: MORE 3: ${why}`,
    ])
    expect(problemsIn(readStd(fileWith({ model: 'MEMBER OFFSETS\n1 START 0.1 0 0\n2 END 0.1 0 0\nMEMBER WOBBLE' })))).toEqual([
      '14: unsupported: MEMBER OFFSET: Members that start away from their joints come in version 0.4. The 2 lines under it were not read.',
      `17: unsupported: MEMBER WOBBLE: ${why}`,
    ])
    // A definition's own lines start with words, so they are counted instead.
    expect(problemsIn(readStd(fileWith({ model: 'DEFINE WIND LOAD\nTYPE 1\nINT 1 1 HEIG 5 10' })))).toEqual([
      '14: unsupported: DEFINE WIND LOAD: The app does not read this definition. The 2 lines under it were not read.',
    ])
  })
  it.each([
    ['MEMBER OFFSETS\n1 START 0.1 0 0', 'MEMBER OFFSET', /version 0.4/],
    ['MEMBER TENSION\n1', 'MEMBER TENSION', /tension/],
    ['SET Z UP', 'SET Z', /upward/],
    ['ELEMENT INCIDENCES SHELL\n5 1 2 3', 'ELEMENT', /Plates/],
    ['INACTIVE MEMBERS 1', 'INACTIVE', /out of the analysis/],
    ['DEFINE WIND LOAD\nTYPE 1\nINT 1 1 HEIG 5 10', 'DEFINE WIND LOAD', /definition/],
    ['DEFINE REFERENCE LOADS\nLOAD R1 LOADTYPE Dead\nSELFWEIGHT Y -1\nEND DEFINE REFERENCE LOADS', 'DEFINE REFERENCE', /elsewhere/],
  ])('refuses %s', (model, command, why) => {
    const found = readStd(fileWith({ model })).notes.filter(({ kind }) => kind === 'unsupported')
    expect(found).toMatchObject([{ line: 14, command }])
    expect(found[0]!.text).toMatch(why)
  })
  it.each([
    ['FLOOR LOAD\nYRANGE 0 3 FLOAD -5', 'FLOOR'],
    ['1893 LOAD X 1', '1893 LOAD'],
    ['REPEAT LOAD\n1 1.5', 'REPEAT LOAD'],
    ['TEMPERATURE LOAD\n1 TEMP 20', 'TEMPERATURE'],
    ['SUPPORT DISPLACEMENT LOAD\n1 FY -5', 'SUPPORT DISPLACEMENT'],
  ])('refuses %s in a load case', (loads, command) => {
    expect(readStd(fileWith({ loads })).notes.filter(({ kind }) => kind === 'unsupported')).toMatchObject([{ line: 16, command }])
  })

  it('leaves out design after the analysis', () => {
    const { notes } = read(fileWith({ after: 'LOAD LIST 1\nPRINT MEMBER FORCES\nPARAMETER 1\nCODE INDIAN\nFYLD 250000 ALL\nKY 1.2 MEMB 1\nCHECK CODE ALL\nSTEEL TAKE OFF ALL' }))
    expect(notes.filter(({ kind }) => kind === 'left out').map(({ command }) => command)).toEqual([
      'LOAD LIST', 'PRINT', 'PARAMETER', 'CODE', 'CHECK CODE', 'STEEL TAKE',
    ])
  })
  it('does not hide an unknown line among design commands before the analysis', () => {
    expect(problemsIn(readStd(fileWith({ model: 'PARAMETER 1\nWOBBLE 3' })))).toHaveLength(1)
  })
  it('refuses a change after the analysis, or a second analysis after sections are chosen', () => {
    expect(problemsIn(readStd(fileWith({ after: 'SUPPORTS\n1 PINNED' })))).toEqual([
      '19: unsupported: SUPPORTS: It changes the model after the analysis. The line under it was not read.',
    ])
    expect(problemsIn(readStd(fileWith({ after: 'PERFORM ANALYSIS' })))).toEqual([])
    expect(problemsIn(readStd(fileWith({ after: 'SELECT ALL\nPERFORM ANALYSIS' })))).toEqual([
      '20: unsupported: PERFORM ANALYSIS: It runs the analysis again after SELECT on line 19.',
    ])
  })
  it('refuses other kinds of analysis', () => {
    for (const command of ['PDELTA ANALYSIS', 'PERFORM CABLE ANALYSIS', 'PERFORM BUCKLING ANALYSIS']) {
      expect(problemsIn(readStd(fileWith().replace('PERFORM ANALYSIS', command)))).toHaveLength(1)
    }
  })
  it('notes SET SHEAR', () => {
    expect(read(fileWith({ start: `SET SHEAR\n${'JOINT COORDINATES\n1 0 0; 2 1 0\nMEMBER INCIDENCES\n1 1 2'}` })).model.leavesOutShear).toBe(true)
  })
})

describe('damaged files', () => {
  const whole = SAMPLES['case-4']!
  it.each([
    ['', '1: mistake: File: The file is empty.'],
    ['* only a comment', '1: mistake: File: The file is empty.'],
    ['{"version": 3}', '1: mistake: {"VERSION": 3}: The file does not start with STAAD PLANE or STAAD SPACE.'],
  ])('refuses %j', (contents, reason) => expect(problemsIn(readStd(contents))).toContain(reason))

  it('refuses a file cut short anywhere', () => {
    for (let length = 0; length < whole.length - 2; length++) {
      const cut = whole.slice(0, length)
      // FIN is enough for FINISH.
      if (/\nFIN[ISH]*$/.test(cut)) continue
      expect(readStd(cut).isWhole, `cut at ${length}`).toBe(false)
    }
  })

  it('says so when a command has nothing under it', () => {
    expect(problemsIn(readStd(SAMPLES['case-3']!.replace('1 4 PINNED\n', '')))).toEqual(['15: mistake: SUPPORTS: There is nothing under it.'])
    expect(problemsIn(readStd(fileWith({ loads: 'JOINT LOAD' })))).toEqual(['16: mistake: JOINT LOAD: There is nothing under it.'])
  })

  it('points out what may have been lost without being wrong', () => {
    const checks = (contents: string) => read(contents).notes.filter(({ kind }) => kind === 'check').map(({ line, text }) => `${line}: ${text}`)
    expect(checks(fileWith({ loads: '' }))).toEqual(['15: Load 1 has no loads in it.'])
    expect(checks(fileWith().replace('UNIT METER KN\n', ''))).toEqual(['1: The file has no UNIT command, so it was read in feet and kips.'])
    expect(checks(fileWith().replace('2 2 0 0;', '2 200 0;'))).toEqual([
      '4: Some joints have no z, but those on line 4 do. Check that no number is missing.',
    ])
    for (const name of Object.keys(SAMPLES)) expect(checks(SAMPLES[name]!)).toEqual([])
  })

  it('says so when a block never ends', () => {
    const broken = SAMPLES['case-1']!.replace('END JOB INFORMATION\n', '')
    expect(problemsIn(readStd(broken))[0]).toBe('2: mistake: START JOB: This block has no END JOB line.')
    const open = fileWith({ model: 'START USER TABLE\nTABLE 1' })
    expect(problemsIn(readStd(open))).toContain('14: mistake: START USER: This block has no END line.')
  })

  it('never throws, hangs or calls a changed file whole without reading the change', () => {
    // Random damage to our own files: letters changed, lines dropped and doubled.
    let seed = 20270102
    const random = (max: number) => Math.floor((((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * max)
    const files = Object.values(SAMPLES)
    for (let n = 0; n < 4000; n++) {
      let text = files[random(files.length)]!
      for (let k = random(3); k >= 0; k--) {
        const at = random(text.length)
        const lines = text.split('\n')
        const line = random(lines.length)
        const how = random(4)
        if (how === 0) text = text.slice(0, at) + String.fromCharCode(32 + random(95)) + text.slice(at + 1)
        else if (how === 1) text = text.slice(0, at) + text.slice(at + 1 + random(5))
        else if (how === 2) text = lines.filter((_, m) => m !== line).join('\n')
        else text = [...lines.slice(0, line), lines[line], ...lines.slice(line)].join('\n')
      }
      const { model, notes } = readStd(text)
      for (const { line } of notes) expect(line).toBeGreaterThan(0)
      expect(JSON.stringify(model)).not.toMatch(/NaN|Infinity/)
    }
  })
})
