import { describe, expect, it } from 'vitest'
import type { Frame, FrameLoad, FrameSolution } from '../src/solver'
import {
  addCase,
  addCombination,
  addGroup,
  addJoint,
  addJointLoad,
  addMember,
  addPointLoad,
  addUniform,
  emptyFrame,
  hasPart,
  moveJoint,
  nextGroup,
  removeCase,
  removeCombination,
  removeGroup,
  removeLoad,
  removePart,
  renameCase,
  renameCombination,
  renameGroup,
  setFactor,
  setGroup,
  setJointLoad,
  setJointPlace,
  setLoad,
  setMember,
  setSupport,
  setUniform,
  toggleSupport,
  totalLoads,
} from '../src/ui/frameEdits'
import { FrameEditor } from '../src/ui/frameEditor.svelte'
import { FRAME_EXAMPLES } from '../src/ui/frameExamples'

const joint = (name: string, x: number, y: number) => ({ name, x, y, support: null })
const bar = (from: string, to: string, releaseFrom = false, releaseTo = false) => ({
  from,
  to,
  group: 'Main',
  releaseFrom,
  releaseTo,
})
const point = (from: string, to: string, at: number, right = 0, down = 10): FrameLoad => ({
  type: 'point',
  from,
  to,
  at,
  right,
  down,
})
const uniform = (from: string, to: string, right = 0, down = 10): FrameLoad => ({
  type: 'uniform',
  from,
  to,
  right,
  down,
})
const atJoint = (name: string, right: number, down: number, moment = 0): FrameLoad => ({
  type: 'joint',
  joint: name,
  right,
  down,
  moment,
})

/** A single 6 m level member AB, with these loads in each case. */
const span = (...cases: FrameLoad[][]): Frame => ({
  ...emptyFrame(),
  joints: [joint('A', 0, 0), joint('B', 6, 0)],
  members: [bar('A', 'B')],
  cases: (cases.length ? cases : [[]]).map((loads, n) => ({ name: `Case ${n + 1}`, loads })),
})
const loadsOf = (frame: Frame, index = 0) => frame.cases[index]!.loads

describe('new frames', () => {
  it('starts with one group, one empty case and nothing else', () => {
    expect(emptyFrame()).toEqual({
      joints: [],
      members: [],
      groups: [{ name: 'Main', E: 200, A: 0.01, I: 1e-4 }],
      cases: [{ name: 'Case 1', loads: [] }],
      combinations: [],
    })
  })
})

describe('adding joints and members', () => {
  it('names joints in order and reuses a letter that was freed', () => {
    let frame = emptyFrame()
    for (const x of [0, 1, 2]) frame = addJoint(frame, { x, y: 0 }).frame
    expect(frame.joints.map((j) => j.name)).toEqual(['A', 'B', 'C'])
    frame = removePart(frame, { kind: 'joint', name: 'B' })
    expect(addJoint(frame, { x: 5, y: 0 }).name).toBe('B')
  })

  it('splits a member, keeping its group and outer releases, with rigid new ends', () => {
    const released: Frame = { ...span(), members: [{ ...bar('A', 'B', true, true), group: 'Beams' }] }
    expect(addJoint(released, { x: 2, y: 0 }).frame.members).toEqual([
      { ...bar('A', 'C', true, false), group: 'Beams' },
      { ...bar('C', 'B', false, true), group: 'Beams' },
    ])
    expect(addJoint(released, { x: 2, y: 1 }).frame.members).toEqual(released.members)
  })

  it('puts a uniform load on both halves, in every case', () => {
    const split = addJoint(span([uniform('A', 'B', 2, 5)], [uniform('A', 'B')]), { x: 2, y: 0 }).frame
    expect(loadsOf(split)).toEqual([uniform('A', 'C', 2, 5), uniform('C', 'B', 2, 5)])
    expect(loadsOf(split, 1)).toEqual([uniform('A', 'C'), uniform('C', 'B')])
  })

  it('keeps each point load on the half it falls on', () => {
    // A joint at 2 m: the load at 1 m stays, and the one at 5 m is 3 m along CB.
    const split = addJoint(span([point('A', 'B', 1), point('A', 'B', 5)]), { x: 2, y: 0 }).frame
    expect(loadsOf(split)).toEqual([point('A', 'C', 1), point('C', 'B', 3)])
  })

  it('turns a point load at the new joint into a joint load, adding them up', () => {
    const before = span([point('A', 'B', 2, 3, 4), point('A', 'B', 2, 1, 1)], [point('A', 'B', 2)])
    const split = addJoint(before, { x: 2, y: 0 }).frame
    // 3 + 1 across and 4 + 1 down.
    expect(loadsOf(split)).toEqual([atJoint('C', 4, 5)])
    expect(loadsOf(split, 1)).toEqual([atJoint('C', 0, 10)])
  })

  it('measures along sloping members', () => {
    // AB is a 3-4-5 triangle. The joint is half way, 2.5 m along.
    const slope: Frame = { ...span([point('A', 'B', 4)]), joints: [joint('A', 0, 0), joint('B', 3, 4)] }
    const split = addJoint(slope, { x: 1.5, y: 2 }).frame
    // 4 m along AB is 1.5 m along CB.
    expect(loadsOf(split)).toEqual([point('C', 'B', 1.5)])
  })

  it('connects through joints on the way, rigidly, and never twice', () => {
    const row: Frame = {
      ...emptyFrame(),
      joints: [joint('A', 0, 0), joint('B', 4, 0), joint('C', 3, 0), joint('D', 1, 0)],
      members: [bar('C', 'D', true)],
    }
    expect(addMember(row, 'A', 'B', 'Main').members).toEqual([bar('C', 'D', true), bar('A', 'D'), bar('C', 'B')])
    const one = span()
    expect(addMember(one, 'B', 'A', 'Main')).toBe(one)
  })
})

describe('moving joints', () => {
  it('keeps a point load at the same share of the length', () => {
    // 2 m along 6 m is a third. A third of 9 m is 3 m.
    const moved = moveJoint(span([point('A', 'B', 2), uniform('A', 'B')]), 'B', { x: 9, y: 0 })
    expect(loadsOf(moved)).toEqual([point('A', 'B', 3), uniform('A', 'B')])
  })

  it('rounds to six decimals without passing the end', () => {
    // B at (1, 1) makes AB √2 m long. 4 m of 6 m is 2√2/3 = 0.9428090…
    expect(loadsOf(setJointPlace(span([point('A', 'B', 4)]), 'B', { x: 1, y: 1 }))).toEqual([
      point('A', 'B', 0.942809),
    ])
    // A load at the end stays at the end: √2, not the 1.414214 it would round to.
    const [end] = loadsOf(setJointPlace(span([point('A', 'B', 6)]), 'B', { x: 1, y: 1 }))
    expect(end).toMatchObject({ at: Math.SQRT2 })
  })

  it('leaves the distance alone while a typed position gives the member no length', () => {
    const flat = setJointPlace(span([point('A', 'B', 2)]), 'B', { x: 0 })
    expect(loadsOf(flat)).toEqual([point('A', 'B', 2)])
    expect(loadsOf(setJointPlace(flat, 'B', { x: 6 }))).toEqual([point('A', 'B', 2)])
  })

  it('will not drag one joint onto another', () => {
    const frame = span()
    expect(moveJoint(frame, 'A', { x: 6, y: 0 })).toBe(frame)
    expect(moveJoint(frame, 'A', { x: 1, y: 2 }).joints[0]).toMatchObject({ x: 1, y: 2 })
  })
})

describe('supports, members and deleting', () => {
  it('switches supports', () => {
    const fixed = toggleSupport(span(), 'A', 'fixed')
    expect(fixed.joints[0]!.support).toBe('fixed')
    expect(toggleSupport(fixed, 'A', 'pin').joints[0]!.support).toBe('pin')
    expect(toggleSupport(fixed, 'A', 'fixed').joints[0]!.support).toBe(null)
    expect(setSupport(fixed, 'B', 'roller').joints[1]!.support).toBe('roller')
  })

  it('sets a member’s group and releases, from either end order', () => {
    expect(setMember(span(), 'B', 'A', { releaseTo: true, group: 'Beams' }).members).toEqual([
      { ...bar('A', 'B', false, true), group: 'Beams' },
    ])
  })

  it('takes a member’s loads with it, and leaves joint loads', () => {
    const frame = span([uniform('A', 'B'), point('A', 'B', 2), atJoint('B', 0, 5)])
    const without = removePart(frame, { kind: 'member', from: 'B', to: 'A' })
    expect(without.members).toEqual([])
    expect(loadsOf(without)).toEqual([atJoint('B', 0, 5)])
  })

  it('takes a joint’s members and every load on them', () => {
    const frame = span([uniform('A', 'B'), atJoint('A', 1, 0), atJoint('B', 0, 5)], [point('A', 'B', 2)])
    const without = removePart(frame, { kind: 'joint', name: 'B' })
    expect(without.joints.map((j) => j.name)).toEqual(['A'])
    expect(without.members).toEqual([])
    expect(loadsOf(without)).toEqual([atJoint('A', 1, 0)])
    expect(loadsOf(without, 1)).toEqual([])
    expect(hasPart(without, { kind: 'joint', name: 'B' })).toBe(false)
  })
})

describe('loads', () => {
  it('keeps one joint load per joint in each case, and drops an empty one', () => {
    let frame = addJointLoad(span([], []), 1, 'A')
    expect([loadsOf(frame), loadsOf(frame, 1)]).toEqual([[], [atJoint('A', 0, 10)]])
    expect(addJointLoad(frame, 1, 'A')).toStrictEqual(frame)
    frame = setJointLoad(frame, 1, 'A', { right: 3, moment: -2 })
    expect(loadsOf(frame, 1)).toEqual([atJoint('A', 3, 10, -2)])
    frame = setJointLoad(frame, 1, 'A', { right: 0, down: 0 })
    expect(loadsOf(frame, 1)).toEqual([atJoint('A', 0, 0, -2)])
    expect(loadsOf(setJointLoad(frame, 1, 'A', { moment: 0 }), 1)).toEqual([])
  })

  it('keeps one uniform load per member, and drops an empty one', () => {
    let frame = addUniform(span(), 0, 'A', 'B')
    expect(loadsOf(frame)).toEqual([uniform('A', 'B')])
    frame = setUniform(frame, 0, 'A', 'B', { right: 4 })
    expect(addUniform(frame, 0, 'A', 'B')).toBe(frame)
    expect(loadsOf(frame)).toEqual([uniform('A', 'B', 4, 10)])
    expect(loadsOf(setUniform(frame, 0, 'A', 'B', { right: 0, down: 0 }))).toEqual([])
  })

  it('adds point loads at mid-length, then changes and removes them by position', () => {
    // Half of 6 m.
    let frame = addPointLoad(addPointLoad(span([uniform('A', 'B')]), 0, 'A', 'B'), 0, 'A', 'B')
    expect(loadsOf(frame)).toEqual([uniform('A', 'B'), point('A', 'B', 3), point('A', 'B', 3)])
    frame = setLoad(frame, 0, 2, point('A', 'B', 1, 2, 3))
    expect(loadsOf(frame)[2]).toEqual(point('A', 'B', 1, 2, 3))
    expect(loadsOf(removeLoad(frame, 0, 1))).toEqual([uniform('A', 'B'), point('A', 'B', 1, 2, 3)])
  })
})

describe('frame editor', () => {
  const example = FRAME_EXAMPLES[0]!.project
  const portal: Frame = { ...example, cases: example.cases.slice(0, 1), combinations: [] }
  const twoCases: Frame = {
    ...portal,
    cases: [...portal.cases, { name: 'Wind', loads: [atJoint('B', 12, 0)] }],
    combinations: [{ name: 'Both', factors: [1.5, 1] }],
  }
  const upAt = (editor: FrameEditor) => (editor.result as FrameSolution).reactions.map((r) => r.up)

  it('solves whichever case or combination is chosen', () => {
    const editor = new FrameEditor(twoCases)
    expect(editor.caseIndex).toBe(0)
    // 10 kN/m over 6 m, shared equally.
    expect(upAt(editor)[0]).toBeCloseTo(30)
    editor.choice = { kind: 'combination', index: 0 }
    expect(editor.caseIndex).toBe(null)
    // 1.5 × 30 = 45, less the 8 kN that 12 kN sideways at 4 m lifts over 6 m.
    expect(upAt(editor)[0]).toBeCloseTo(37)
    expect(upAt(editor)[1]).toBeCloseTo(53)
    expect(editor.canUndo).toBe(false)
  })

  it('falls back to the first case when the choice is gone', () => {
    const editor = new FrameEditor(portal)
    editor.change(twoCases)
    editor.choice = { kind: 'case', index: 1 }
    expect(editor.caseIndex).toBe(1)
    editor.undo()
    expect(editor.choice).toEqual({ kind: 'case', index: 0 })
    expect(upAt(editor)[0]).toBeCloseTo(30)
    editor.choice = { kind: 'combination', index: 0 }
    expect(editor.caseIndex).toBe(0)
  })

  it('starts a loaded frame on its first case, and forgets an undone selection', () => {
    const editor = new FrameEditor(twoCases)
    editor.choice = { kind: 'case', index: 1 }
    editor.load(twoCases)
    expect(editor.caseIndex).toBe(0)

    const added = addJoint(twoCases, { x: 9, y: 0 })
    editor.change(added.frame)
    editor.select({ kind: 'joint', name: added.name })
    expect(editor.hasUnsavedWork).toBe(true)
    editor.undo()
    expect(editor.selected).toBe(null)
    expect(editor.hasUnsavedWork).toBe(false)
  })
})

describe('load cases and combinations', () => {
  const names = (list: { name: string }[]) => list.map((item) => item.name)
  const factors = (frame: Frame, index = 0) => frame.combinations[index]!.factors

  it('names a new case with the first free number, at factor 0 in every combination', () => {
    let frame = addCase(addCombination(span()))
    expect(names(frame.cases)).toEqual(['Case 1', 'Case 2'])
    expect(loadsOf(frame, 1)).toEqual([])
    expect(factors(frame)).toEqual([1, 0])
    frame = addCase(removeCase(addCase(frame), 1))
    expect(names(frame.cases)).toEqual(['Case 1', 'Case 3', 'Case 2'])
  })

  it('starts a new combination at 1 for every case', () => {
    let frame = addCombination(addCombination(span([], [])))
    expect(names(frame.combinations)).toEqual(['Combination 1', 'Combination 2'])
    expect(factors(frame, 1)).toEqual([1, 1])
    frame = setFactor(frame, 1, 0, 1.5)
    expect([factors(frame), factors(frame, 1)]).toEqual([[1, 1], [1.5, 1]])
    frame = removeCombination(frame, 0)
    expect(names(frame.combinations)).toEqual(['Combination 2'])
  })

  it('takes a case’s factor out with it, and keeps the last case', () => {
    let frame = addCombination(span([], [atJoint('B', 0, 5)], []))
    frame = setFactor(setFactor(frame, 0, 1, 2), 0, 2, 3)
    frame = removeCase(frame, 0)
    expect(names(frame.cases)).toEqual(['Case 2', 'Case 3'])
    expect(factors(frame)).toEqual([2, 3])
    const one = span()
    expect(removeCase(one, 0)).toBe(one)
  })

  it('trims names, and refuses empty or taken ones across both lists', () => {
    const frame = addCombination(span([], []))
    expect(names(renameCase(frame, 0, '  Dead ').cases)).toEqual(['Dead', 'Case 2'])
    expect(names(renameCombination(frame, 0, ' Service ').combinations)).toEqual(['Service'])
    for (const name of ['', '   ', 'Case 2', ' Combination 1 ']) {
      expect(renameCase(frame, 0, name)).toBe(frame)
    }
    expect(renameCombination(frame, 0, 'Case 1')).toBe(frame)
    // A name in use by the other list is skipped.
    const taken = renameCase(frame, 0, 'Combination 2')
    expect(names(addCombination(taken).combinations)).toEqual(['Combination 1', 'Combination 3'])
  })

  it('combines two solved cases', () => {
    // A 3 m cantilever: case 1 is 10 kN down at the tip, case 2 is 4 kN right.
    let frame: Frame = { ...span(), joints: [{ ...joint('A', 0, 0), support: 'fixed' }, joint('B', 3, 0)] }
    frame = addCombination(addCase(frame))
    frame = setJointLoad(setJointLoad(frame, 0, 'B', { down: 10 }), 1, 'B', { right: 4 })
    frame = setFactor(setFactor(frame, 0, 0, 1.5), 0, 1, 2)
    const result = new FrameEditor(frame)
    result.choice = { kind: 'combination', index: 0 }
    const [base] = (result.result as FrameSolution).reactions
    // Moment 1.5 × 10 × 3 = 45, anticlockwise. Horizontal −2 × 4 = −8. Up 1.5 × 10 = 15.
    expect(base!.moment).toBeCloseTo(45)
    expect(base!.right).toBeCloseTo(-8)
    expect(base!.up).toBeCloseTo(15)
  })
})

describe('member groups', () => {
  const groupsOf = (frame: Frame) => frame.members.map((member) => member.group)
  const two = (): Frame => {
    const frame = addGroup(span())
    return { ...frame, members: [...frame.members, { ...bar('B', 'C'), group: 'Group 2' }] }
  }

  it('copies the last group into a new one', () => {
    let frame = addGroup(setGroup(emptyFrame(), 0, { E: 210, A: 0.02, I: 2e-4 }))
    expect(frame.groups[1]).toEqual({ name: 'Group 2', E: 210, A: 0.02, I: 2e-4 })
    frame = addGroup(renameGroup(frame, 0, 'Group 3'))
    expect(frame.groups.map((group) => group.name)).toEqual(['Group 3', 'Group 2', 'Group 4'])
  })

  it('renames a group along with its members', () => {
    const frame = renameGroup(two(), 1, ' Columns ')
    expect(frame.groups[1]!.name).toBe('Columns')
    expect(groupsOf(frame)).toEqual(['Main', 'Columns'])
    const same = two()
    expect(renameGroup(same, 1, '  ')).toBe(same)
    expect(renameGroup(same, 1, 'Main')).toBe(same)
  })

  it('takes only values above zero', () => {
    const frame = two()
    expect(setGroup(frame, 1, { I: 5e-5 }).groups.map((group) => group.I)).toEqual([1e-4, 5e-5])
    for (const E of [0, -1, NaN]) expect(setGroup(frame, 0, { E })).toBe(frame)
  })

  it('moves a removed group’s members to the first one left, and keeps the last group', () => {
    const frame = removeGroup(two(), 0)
    expect(frame.groups.map((group) => group.name)).toEqual(['Group 2'])
    expect(groupsOf(frame)).toEqual(['Group 2', 'Group 2'])
    expect(removeGroup(frame, 0)).toBe(frame)
  })

  it('gives new members the group of the last one added', () => {
    expect(nextGroup(emptyFrame())).toBe('Main')
    expect(nextGroup(two())).toBe('Group 2')
  })
})

describe('the choice on screen', () => {
  const base = addCombination(addCombination(span([], [], [])))
  const chosenName = (editor: FrameEditor) => {
    const { kind, index } = editor.choice
    return (kind === 'case' ? editor.frame.cases : editor.frame.combinations)[index]!.name
  }

  it('stays on the same item when an earlier one is removed, renamed or restored', () => {
    const editor = new FrameEditor(base)
    editor.choice = { kind: 'case', index: 1 }
    editor.change(renameCase(editor.frame, 1, 'Wind'))
    expect(chosenName(editor)).toBe('Wind')
    editor.change(removeCase(editor.frame, 0))
    expect(editor.choice).toEqual({ kind: 'case', index: 0 })
    expect(chosenName(editor)).toBe('Wind')
    editor.undo()
    expect(chosenName(editor)).toBe('Wind')
    editor.undo()
    expect(chosenName(editor)).toBe('Case 2')
    editor.redo()
    expect(chosenName(editor)).toBe('Wind')

    editor.choice = { kind: 'combination', index: 1 }
    editor.change(removeCombination(editor.frame, 0))
    expect(chosenName(editor)).toBe('Combination 2')
  })
})

describe('loads shown for a combination', () => {
  it('adds up what the cases put in the same place', () => {
    // Joint: 30 + 45 = 75 down, 10 right, moment 2 − 5 = −3. Uniform: 3 + 12 = 15.
    // Points 2 m along add to 4 + 6 = 10; the one at 3 m stays apart.
    expect(
      totalLoads([
        atJoint('E', 0, 30, 2),
        uniform('A', 'B', 0, 3),
        point('A', 'B', 2, 0, 4),
        atJoint('E', 0, 45, -5),
        uniform('A', 'B', 1, 12),
        point('A', 'B', 2, 0, 6),
        point('A', 'B', 3, 0, 6),
        atJoint('E', 10, 0),
        atJoint('F', 1, 0),
      ]),
    ).toEqual([
      atJoint('E', 10, 75, -3),
      uniform('A', 'B', 1, 15),
      point('A', 'B', 2, 0, 10),
      point('A', 'B', 3, 0, 6),
      atJoint('F', 1, 0),
    ])
  })
})
