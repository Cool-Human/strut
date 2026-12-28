// The thin lines drawn under a force diagram: where they stand and how far they reach.
import { describe, expect, it } from 'vitest'
import { evenPositions, ordinates } from '../src/ui/frameDiagrams'
import { bar, joint, near, pointOn, solvedFrame, frame } from './frame-helpers'

describe('the lines under a diagram', () => {
  it('stand about 10 px apart, from end to end', () => {
    // 6 m over 62 px: 6 spaces of 1 m, each 10.3 px.
    expect(evenPositions(6, 62)).toEqual([0, 1, 2, 3, 4, 5, 6])
    // The line 2.9 px from the jump gives way to it: 2.72 m is 0.28 × 62/6 px from 3 m.
    expect(evenPositions(6, 62, [2.72])).toEqual([0, 1, 2, 4, 5, 6])
    // Too short for more than its ends.
    expect(evenPositions(6, 4)).toEqual([0, 6])
  })

  it('reach both sides of a jump', () => {
    // 12 kN down at 2 m on a 6 m span: RA = 12 × 4/6 = 8, RB = 4, so V is 8
    // before the load and −4 after it.
    const solution = solvedFrame(
      frame([joint('A', 0, 0, 'pin'), joint('B', 6, 0, 'roller')], [bar('A', 'B')], [pointOn('A', 'B', 2, 0, 12)]),
    )
    // 60 px: a line every metre, but the one at 2 m is replaced by the pair.
    const lines = ordinates(solution.members[0]!, 'shear', 60).sort((a, b) => a.x - b.x)
    expect(lines.map(({ x }) => x)).toEqual([0, 1, 2, 2, 3, 4, 5, 6])
    const values = [8, 8, 8, -4, -4, -4, -4, -4]
    lines.forEach(({ value }, n) => near(value, values[n]!))
  })
})
