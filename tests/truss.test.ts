// Further checks on trusses that SPEC-2A.md allows but gives no values for.
import { describe, expect, it } from 'vitest'
import { solveTruss } from '../src/solver'
import type { Bar, Joint, Truss } from '../src/solver'
import { bar, forcesOf, joint, load, near, pin, reactionAt, roller, solvedTruss, truss } from './truss-helpers'

describe('hand-calculated trusses', () => {
  it('stretches a single member by FL/EA', () => {
    // 20 kN over 4 m with EA = 200000: 20·4/200000 = 0.4 mm. The post stands on
    // a pin and leans on nothing, so a second member holds it sideways:
    // C is straight below A, and B to C is level and unloaded.
    const s = solvedTruss(
      truss([pin('A', 0, 4), pin('B', 3, 0), load('C', 0, 0, 0, 20)], [bar('A', 'C'), bar('B', 'C')]),
    )
    near(forcesOf(s).AC, 20)
    near(forcesOf(s).BC, 0)
    near(s.displacements[2]!.up * 1000, -0.4)
  })

  it('finds movement from both members at a joint', () => {
    // Bracket, SPEC case 3. Virtual work with 1 down at C: BC = 5/3, AC = −4/3.
    // d = (15·(5/3)·5 + 12·(4/3)·4)/EA = (125 + 64)/200000 = 0.945 mm.
    const s = solvedTruss(
      truss([pin('A', 0, 0), pin('B', 0, 3), load('C', 4, 0, 0, 9)], [bar('A', 'C'), bar('B', 'C')]),
    )
    near(s.displacements[2]!.up * 1000, -0.945)
    // Across: AC shortens by 12·4/200000 = 0.24 mm.
    near(s.displacements[2]!.right * 1000, -0.24)
  })

  it('sends a load on a support straight into it', () => {
    const s = solvedTruss(
      truss(
        [{ ...pin('A', 0, 0), right: 3, down: 7 }, roller('B', 4, 0), joint('C', 2, 1.5)],
        [bar('A', 'B'), bar('B', 'C'), bar('A', 'C')],
      ),
    )
    near(reactionAt(s, 'A').right, -3)
    near(reactionAt(s, 'A').up, 7)
    near(reactionAt(s, 'B').up, 0)
    for (const member of s.members) near(member.force, 0)
  })

  it('knows a determinate truss from an indeterminate one', () => {
    const square = [pin('A', 0, 0), roller('B', 3, 0), joint('C', 3, 3), load('D', 0, 3, 5, 0)]
    const sides = [bar('A', 'B'), bar('B', 'C'), bar('C', 'D'), bar('D', 'A'), bar('A', 'C')]
    expect(solvedTruss(truss(square, sides)).isDeterminate).toBe(true)
    expect(solvedTruss(truss(square, [...sides, bar('B', 'D')])).isDeterminate).toBe(false)
  })
})

describe('trusses that cannot be solved', () => {
  const triangle = (a: Joint, b: Joint) =>
    truss([a, b, load('C', 2, 1.5, 0, 5)], [bar('A', 'B'), bar('B', 'C'), bar('A', 'C')])
  const A = joint('A', 0, 0)
  const B = joint('B', 4, 0)

  it.each<[string, Truss, RegExp]>([
    ['no supports', triangle(A, B), /no supports.*pin.*roller/],
    ['only rollers', triangle(roller('A', 0, 0), roller('B', 4, 0)), /every support is a roller.*Change one roller to a pin/],
    ['one roller', triangle(roller('A', 0, 0), B), /one roller/],
    ['one pin', triangle(pin('A', 0, 0), B), /spin around A/],
    [
      'a roller straight above the pin',
      truss([pin('A', 0, 0), roller('B', 0, 4), joint('C', 2, 2)], [bar('A', 'B'), bar('B', 'C'), bar('A', 'C')]),
      /can move/,
    ],
    [
      'a rectangle, naming the joints that move',
      truss(
        [pin('A', 0, 0), roller('B', 4, 0), joint('C', 4, 3), joint('D', 0, 3)],
        [bar('A', 'B'), bar('B', 'C'), bar('C', 'D'), bar('D', 'A')],
      ),
      /joints C and D can move without stretching.*triangle/,
    ],
  ])('unstable: %s', (_, input, words) => {
    expect(solveTruss(input)).toEqual({ ok: false, kind: 'unstable', message: expect.stringMatching(words) })
  })

  const pair = [pin('A', 0, 0), roller('B', 4, 0)]
  it.each<[string, Truss, RegExp]>([
    ['nothing drawn', truss([], []), /at least two joints/],
    ['no members', truss(pair, []), /No members/],
    ['a loose joint', truss([...pair, joint('C', 2, 2)], [bar('A', 'B')]), /Joint C is not connected/],
    ['joints together', truss([...pair, joint('C', 4, 0)], [bar('A', 'B')]), /B and C are in the same place/],
    ['a member drawn twice', truss(pair, [bar('A', 'B'), bar('B', 'A')]), /connected twice/],
    ['a member through a joint', truss([...pair, joint('C', 2, 0)], [bar('A', 'B')]), /AB runs through joint C/],
    ['no area', { ...truss(pair, [bar('A', 'B')]), A: 0 }, /A must/],
    ['a load without a size', truss([pin('A', 0, 0), load('B', 1, 1, NaN, 0)], [bar('A', 'B')]), /no size/],
  ])('invalid: %s', (_, input, words) => {
    expect(solveTruss(input)).toEqual({ ok: false, kind: 'invalid', message: expect.stringMatching(words) })
  })
})

describe('consistency on generated trusses', () => {
  let seed = 7
  const random = (max: number) => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647) * max
  }

  /** A row of panels. Each has one diagonal, or none if it is `missing`. */
  function panels(count: number, missing = -1, extra = false): Truss {
    const joints: Joint[] = []
    const members: Bar[] = []
    for (let n = 0; n <= count; n++) {
      const low = joint(`A${n + 2}`, n * 2 + random(0.8), random(0.5))
      const high = load(`B${n + 2}`, n * 2 + random(0.8), 2 + random(1), random(20) - 10, random(20))
      joints.push(low, high)
      members.push(bar(low.name, high.name))
      if (n === 0) continue
      const [oldLow, oldHigh] = [`A${n + 1}`, `B${n + 1}`]
      members.push(bar(oldLow, low.name), bar(oldHigh, high.name))
      if (n - 1 !== missing) members.push(bar(oldLow, high.name))
      if (extra && n % 2 === 0) members.push(bar(oldHigh, low.name))
    }
    joints[0] = { ...joints[0]!, support: 'pin' }
    joints[2 * count] = { ...joints[2 * count]!, support: 'roller' }
    return truss(joints, members)
  }

  it('balances every joint and the whole truss', () => {
    for (let run = 0; run < 100; run++) {
      const input = panels(1 + (run % 10), -1, run % 2 === 0)
      const s = solvedTruss(input)
      for (const { name, right, down } of input.joints) {
        const reaction = s.reactions.find((r) => r.joint === name)
        let across = right + (reaction?.right ?? 0)
        let up = -down + (reaction?.up ?? 0)
        for (const m of s.members) {
          if (m.from === name) [across, up] = [across + m.force * m.cos, up + m.force * m.sin]
          if (m.to === name) [across, up] = [across - m.force * m.cos, up - m.force * m.sin]
        }
        near(across, 0)
        near(up, 0)
      }
      // Each member's force matches how far its ends really moved apart.
      const at = (joint: string) => input.joints.findIndex((j) => j.name === joint)
      for (const m of s.members) {
        const [a, b] = [s.displacements[at(m.from)]!, s.displacements[at(m.to)]!]
        near(((b.right - a.right) * m.cos + (b.up - a.up) * m.sin) * (s.EA / m.length), m.force)
      }
    }
  })

  it('spots a missing diagonal anywhere, even in a long truss', () => {
    for (const count of [2, 5, 20, 50]) {
      expect(solveTruss(panels(count)).ok).toBe(true)
      for (const missing of [0, Math.floor(count / 2), count - 1]) {
        expect(solveTruss(panels(count, missing))).toMatchObject({ ok: false, kind: 'unstable' })
      }
    }
  })
})
