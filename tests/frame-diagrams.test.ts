import { describe, expect, it } from 'vitest'
import { findFramePeaks, type FrameSolution } from '../src/solver'
import {
  catchPositions,
  diagramHeight,
  diagramScale,
  keyValues,
  labelBox,
  largestMovement,
  memberValueText,
  movementText,
  overlaps,
  plotWay,
  readingPosition,
  readingText,
  valueText,
} from '../src/ui/frameDiagrams'
import { roundScale } from '../src/ui/trussForces'
import { atJoint, bar, frame, joint, near, pointOn, solvedFrame, uniform, within } from './frame-helpers'

// SPEC-FRAMES case 3: pinned portal, 4 high, 6 span, 10 kN/m on the beam.
// H = 5.192, V = 30, knee moment H·4 = 20.77, midspan 10·6²/8 − 20.77 = 24.23.
const portal = () =>
  solvedFrame(
    frame(
      [joint('A', 0, 0, 'pin'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'pin')],
      [bar('A', 'B'), bar('B', 'C'), bar('C', 'D')],
      [uniform('B', 'C', 0, 10)],
    ),
  )
// Members as listed: left column AB, beam BC, right column CD (read from D up).

const momentAt = (solution: FrameSolution, member: number, x: number) => {
  const found = keyValues(solution.members[member]!, 'moment').find((key) => Math.abs(key.x - x) < 1e-6)!
  return { value: found.value, way: plotWay(solution.members[member]!, 'moment', found.value) }
}

describe('sides of the pinned portal moment diagram', () => {
  const solution = portal()

  it('is above the beam at its ends and below at midspan', () => {
    for (const x of [0, 6]) {
      const end = momentAt(solution, 1, x)
      within(end.value, -20.77)
      near(end.way.y, 1)
    }
    const middle = momentAt(solution, 1, 3)
    within(middle.value, 24.23)
    near(middle.way.y, -1)
  })

  it('is outside both columns', () => {
    // Left column: outside is to the left. Right column: to the right.
    near(momentAt(solution, 0, 4).way.x, -1)
    near(momentAt(solution, 2, 4).way.x, 1)
  })

  it('plots positive shear and axial force above a beam and left of a column', () => {
    near(plotWay(solution.members[1]!, 'shear', 30).y, 1)
    near(plotWay(solution.members[0]!, 'axial', 30).x, -1)
    near(plotWay(solution.members[0]!, 'axial', -30).x, 1)
  })

  it('labels a changing value at its ends and peak, and a constant one once', () => {
    const beam = keyValues(solution.members[1]!, 'moment')
    expect(beam.map((key) => [Math.round(key.x * 100) / 100, key.lean])).toEqual([[0, 1], [3, 0], [6, -1]])
    // Each column carries 30 kN down its whole height.
    const column = keyValues(solution.members[0]!, 'axial')
    expect(column).toHaveLength(1)
    near(column[0]!.x, 2)
    within(column[0]!.value, -30)
  })
})

describe('size of a diagram', () => {
  it('is 60 px, a quarter of the shortest member if smaller, but never under 24 px', () => {
    expect(diagramHeight(400)).toBe(60)
    expect(diagramHeight(120)).toBe(30)
    expect(diagramHeight(40)).toBe(24)
  })

  it('gives the largest value that height', () => {
    // At 100 px/m the columns are 400 px, so the midspan 24.23 takes 60 px.
    within(diagramScale(portal().members, 'moment', 100), 60 / 24.23)
    // At 30 px/m they are 120 px: 30 px.
    within(diagramScale(portal().members, 'moment', 30), 30 / 24.23)
  })
})

describe('words for values', () => {
  it('shows the size of a moment, the sign of shear and the kind of axial force', () => {
    expect(valueText('moment', -20.77, true)).toBe('20.77 kN·m')
    expect(valueText('shear', -5.192, true)).toBe('−5.19 kN')
    expect(valueText('axial', -30, true)).toBe('−30 kN C')
    expect(valueText('axial', 8)).toBe('8 T')
    expect(movementText(0.0032, -0.0011)).toBe('3.2 mm right, 1.1 mm down')
  })

  it('gives each member its largest', () => {
    const [column, beam] = portal().members
    expect(memberValueText(beam!, 'moment')).toBe('24.23 kN·m')
    expect(memberValueText(column!, 'axial')).toBe('−30 kN C')
  })
})

describe('reading under the pointer', () => {
  const solution = portal()
  const beam = solution.members[1]!

  it('catches within 7 px of a peak, and otherwise rounds the distance', () => {
    const catches = catchPositions(solution, 1, 'moment')
    // At 100 px/m, 3.05 m is 5 px from midspan and 3.1 m is 10 px from it.
    near(readingPosition(beam, 'B', 3.05, 100, catches), 3)
    near(readingPosition(beam, 'B', 3.1234, 100, catches), 3.12)
  })

  it('measures from the from joint', () => {
    expect(readingText(beam, 'B', 'moment', 3)).toEqual({ words: 'M 24.23 kN·m', where: '3 m from B' })
    // The right column is read from D, but measured from C.
    expect(readingText(solution.members[2]!, 'C', 'axial', 3)).toEqual({ words: 'N −30 kN C', where: '1 m from C' })
  })

  it('shows both sides of a jump, but not the ends of a member', () => {
    // 12 kN at 2 m on a 6 m beam: V = 12·4/6 = 8 before it and −4 after.
    const loaded = solvedFrame(
      frame(
        [joint('A', 0, 0, 'pin'), joint('B', 6, 0, 'roller')],
        [bar('A', 'B')],
        [pointOn('A', 'B', 2, 0, 12)],
      ),
    ).members[0]!
    expect(readingText(loaded, 'A', 'shear', 2).words).toBe('V before 8 kN, after −4 kN')
    expect(readingText(loaded, 'B', 'shear', 2).words).toBe('V before −4 kN, after 8 kN')
    expect(readingText(loaded, 'A', 'shear', 0).words).toBe('V 8 kN')
    expect(readingText(loaded, 'A', 'shear', 6).words).toBe('V −4 kN')
  })
})

describe('the moved shape', () => {
  // SPEC-FRAMES case 1: cantilever, H = 3, 10 kN at the top, EI = 10 000,
  // which with E = 200 GPa is I = 5e-5 m⁴.
  const cantilever = () =>
    solvedFrame(frame([joint('A', 0, 0, 'fixed'), joint('B', 0, 3)], [bar('A', 'B')], [atJoint('B', 10, 0)], { I: 5e-5 }))

  it('reads the movement part-way up', () => {
    // v(x) = P·x²·(3H − x) / 6EI = 10 × 2.25 × 7.5 / 60 000 = 2.8125 mm
    const member = cantilever().members[0]!
    expect(readingText(member, 'A', 'deflected', 1.5)).toEqual({ words: '2.81 mm right', where: '1.5 m from A' })
  })

  it('is exaggerated by a round number', () => {
    // 9 mm at 100 px/m: 32 / 0.9 = 35.6, so ×20.
    const largest = largestMovement(cantilever())
    within(largest, 0.009)
    expect(roundScale(largest, 100)).toBe(20)
    within(findFramePeaks(cantilever()).sideways!.value, 0.009)
  })
})

describe('labels', () => {
  it('sit beyond the diagram and step inwards from an end', () => {
    // Above the start of a beam, 40 px wide: 8 + 3 up, and 20 + 2 along.
    const box = labelBox({ x: 100, y: 100 }, { x: 0, y: -1 }, { x: 1, y: 0 }, 1, 40)
    expect(box).toEqual({ x: 122, y: 89, halfWidth: 20, halfHeight: 8 })
    expect(overlaps(box, { x: 150, y: 89, halfWidth: 20, halfHeight: 8 })).toBe(true)
    expect(overlaps(box, { x: 122, y: 110, halfWidth: 20, halfHeight: 8 })).toBe(false)
  })
})
