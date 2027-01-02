import { describe, expect, it } from 'vitest'
import { frameToFile, readFrame } from '../src/io/frameFile'
import { toFile } from '../src/io/project'
import { openProject, trussToFile } from '../src/io/trussFile'
import { solveFrame, type Frame, type FrameLoad, type FrameSolution, type LoadChoice } from '../src/solver'
import { EXAMPLES } from '../src/ui/examples'
import { FrameEditor } from '../src/ui/frameEditor.svelte'
import { FRAME_EXAMPLES } from '../src/ui/frameExamples'
import { TRUSS_EXAMPLES } from '../src/ui/trussExamples'
import { atJoint, bar, joint, near, pointOn, reactionAt, solvedFrame, uniform } from './frame-helpers'

// Half drawn: a joint on its own, odd numbers, an empty case and a hinge.
const messy: Frame = {
  joints: [joint('A', -1.234567, 0.1, 'roller'), joint('B2', 2, 1 / 3, 'fixed'), joint('C', 9, 9)],
  members: [bar('B2', 'A', 'A', 'Odd one')],
  groups: [
    { name: 'Odd one', E: 70, A: 0.00123, I: 3.3e-7 },
    { name: 'Spare', E: 200, A: 1, I: 1e-4 },
  ],
  cases: [
    { name: 'Case 1', loads: [atJoint('C', 1, -2, 3), pointOn('B2', 'A', 0.7, -0.3, 5), uniform('B2', 'A', 0, 1 / 7)] },
    { name: 'Nothing yet', loads: [] },
  ],
  combinations: [{ name: 'Lift', factors: [-1.5, 0] }],
}

const example = (name: string) => FRAME_EXAMPLES.find((e) => e.name === name)!.project

describe('frame .civ files', () => {
  it.each<[string, Frame]>([
    ['an unfinished frame', messy],
    ...FRAME_EXAMPLES.map(({ name, project }): [string, Frame] => [name, project]),
  ])('reopens identically: %s', (_, original) => {
    const contents = frameToFile(original)
    expect(JSON.parse(contents).version).toBe(3)
    const opened = openProject(contents)
    expect(opened).toEqual({ ok: true, kind: 'frame', frame: original })
    if (opened.ok && opened.kind === 'frame') expect(frameToFile(opened.frame)).toBe(contents)
  })

  it('writes fields in one order and drops unknown ones', () => {
    const shuffled = {
      note: 'x',
      combinations: messy.combinations,
      cases: messy.cases,
      groups: messy.groups,
      members: messy.members,
      joints: messy.joints.map(({ name, x, y, support }) => ({ colour: 'red', support, y, x, name })),
    }
    expect(frameToFile(shuffled)).toBe(frameToFile(messy))
    expect(readFrame(shuffled)).toEqual(messy)
  })

  it('still opens beam and truss files from versions 1 and 2', () => {
    for (const { beam } of EXAMPLES) expect(openProject(toFile(beam))).toEqual({ ok: true, kind: 'beam', beam })
    for (const { project } of TRUSS_EXAMPLES) {
      expect(openProject(trussToFile(project))).toEqual({ ok: true, kind: 'truss', truss: project })
    }
  })

  const file = (change: object) => JSON.stringify({ version: 3, frame: { ...messy, ...change } })
  const [a, b, c] = messy.joints
  const [member] = messy.members
  const [group] = messy.groups
  const withLoad = (load: object) =>
    file({ cases: [{ name: 'Case 1', loads: [load] }], combinations: [] })
  // B2 to A is sqrt(3.234567² + (1/3 − 0.1)²) long.
  const length = Math.hypot(3.234567, 1 / 3 - 0.1)

  it('reopens a frame saved with a mistake in it, so no work is lost', () => {
    // A distance typed past the end. The app explains it instead of solving.
    const frame: Frame = { ...messy, cases: [{ name: 'Case 1', loads: [pointOn('B2', 'A', length + 5, 0, 1)] }], combinations: [] }
    expect(openProject(frameToFile(frame))).toEqual({ ok: true, kind: 'frame', frame })
  })

  it.each([
    ['no joints', file({ joints: undefined })],
    ['no members', file({ members: undefined })],
    ['no groups', file({ groups: [], members: [] })],
    ['no cases', file({ cases: [], combinations: [] })],
    ['no combinations list', file({ combinations: undefined })],
    ['a mistyped position', file({ joints: [{ ...a, x: '0' }, b, c] })],
    ['a position that is not a number', file({ joints: [{ ...a, x: NaN }, b, c] })],
    ['a number too big to hold', file({}).replace('-1.234567', '1e999')],
    ['an unknown support', file({ joints: [{ ...a, support: 'spring' }, b, c] })],
    ['a bad joint name', file({ joints: [a, b, { ...c, name: 'c' }] })],
    ['two joints with one name', file({ joints: [a, b, c, a] })],
    ['two groups with one name', file({ groups: [group, group] })],
    ['two cases with one name', file({ cases: [messy.cases[1], messy.cases[1]] })],
    ['a combination named like a case', file({ combinations: [{ name: 'Case 1', factors: [1, 1] }] })],
    ['a member to nowhere', file({ members: [{ ...member, to: 'Z' }] })],
    ['a member from a joint to itself', file({ members: [{ ...member, to: 'B2' }] })],
    ['a member with no release flag', file({ members: [{ ...member, releaseTo: undefined }] })],
    ['a group that is not there', file({ members: [{ ...member, group: 'Gone' }] })],
    ['no area', file({ groups: [{ ...group, A: 0 }] })],
    ['a negative E', file({ groups: [{ ...group, E: -1 }] })],
    ['no I', file({ groups: [{ ...group, I: undefined }] })],
    ['a load on a missing joint', withLoad(atJoint('Z', 1, 0))],
    ['a load on a missing member', withLoad(uniform('A', 'C', 0, 1))],
    ['a load named backwards', withLoad(uniform('A', 'B2', 0, 1))],
    ['an unknown load', withLoad({ type: 'thermal', from: 'B2', to: 'A' })],
    ['a load without a size', withLoad({ type: 'joint', joint: 'C', right: 1, down: 0 })],
    ['too few factors', file({ combinations: [{ name: 'Lift', factors: [1] }] })],
    ['a factor that is not a number', file({ combinations: [{ name: 'Lift', factors: [1, null] }] })],
  ])('refuses %s', (_, contents) => {
    expect(openProject(contents)).toEqual({ ok: false, message: expect.stringMatching(/damaged/) })
  })

  it('says a version 3 file without a frame is from a newer app', () => {
    expect(openProject(JSON.stringify({ version: 3 }))).toEqual({
      ok: false,
      message: expect.stringMatching(/newer version/),
    })
  })

  it('opens on the first combination if there is one, else the first case', () => {
    const editor = new FrameEditor(messy)
    editor.open(example('Pipe rack bent'))
    expect(editor.choice).toEqual({ kind: 'combination', index: 0 })
    expect(editor.hasUnsavedWork).toBe(false)
    editor.open({ ...example('Portal'), combinations: [] })
    expect(editor.choice).toEqual({ kind: 'case', index: 0 })
  })
})

/** Total load right and up, and its moment about the origin. */
function totalLoad(frame: Frame, loads: FrameLoad[]) {
  const places = new Map(frame.joints.map((j) => [j.name, j]))
  let [right, up, moment] = [0, 0, 0]
  for (const load of loads) {
    let x: number, y: number, size: number
    if (load.type === 'joint') {
      ;({ x, y } = places.get(load.joint)!)
      size = 1
      moment += load.moment
    } else {
      if (load.type === 'part' || load.type === 'moment') throw new Error('not in these frames')
      const from = places.get(load.from)!
      const to = places.get(load.to)!
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      // A uniform load acts at the middle of its member.
      const share = load.type === 'point' ? load.at / length : 0.5
      x = from.x + share * (to.x - from.x)
      y = from.y + share * (to.y - from.y)
      size = load.type === 'point' ? 1 : length
    }
    right += load.right * size
    up -= load.down * size
    moment += (-x * load.down - y * load.right) * size
  }
  return { right, up, moment }
}

function totalReaction(frame: Frame, { reactions }: FrameSolution) {
  let [right, up, moment] = [0, 0, 0]
  for (const reaction of reactions) {
    const { x, y } = frame.joints.find((j) => j.name === reaction.joint)!
    right += reaction.right
    up += reaction.up
    moment += reaction.moment + x * reaction.up - y * reaction.right
  }
  return { right, up, moment }
}

describe('frame examples', () => {
  const choices = FRAME_EXAMPLES.flatMap(({ name, project }) => [
    ...project.cases.map((c, index) => [name, c.name, project, { kind: 'case', index }] as const),
    ...project.combinations.map((c, index) => [name, c.name, project, { kind: 'combination', index }] as const),
  ])

  it.each(choices)('%s solves and balances under %s', (_, __, project, choice) => {
    const result = solveFrame(project, choice as LoadChoice)
    if (!result.ok) throw new Error(result.message)
    const load = totalLoad(project, result.loads)
    const reaction = totalReaction(project, result)
    near(load.right + reaction.right, 0)
    near(load.up + reaction.up, 0)
    near(load.moment + reaction.moment, 0)
  })

  it('has no factors other than 0 and 1', () => {
    for (const { project } of FRAME_EXAMPLES) {
      for (const { factors } of project.combinations) expect(factors.every((f) => f === 0 || f === 1)).toBe(true)
    }
  })

  it('pipe rack: each base takes half the weight', () => {
    // Down: (3 + 12)·6 on BE + (3 + 8)·6 on CD = 90 + 66 = 156, so 78 each by symmetry.
    const solution = solvedFrame(example('Pipe rack bent'), 0, 'combination')
    near(reactionAt(solution, 'A').up, 78)
    near(reactionAt(solution, 'F').up, 78)
  })

  it('pipe rack: the bases hold back all the wind', () => {
    // Right: 1.5·(4 + 3) on AB and BC + 6 at B + 4 at C = 10.5 + 10 = 20.5.
    const solution = solvedFrame(example('Pipe rack bent'), 2)
    near(reactionAt(solution, 'A').right + reactionAt(solution, 'F').right, -20.5)
  })
})
