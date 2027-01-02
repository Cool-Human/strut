// Further checks on frames that SPEC-FRAMES.md allows but gives no values for.
// EI = 20000 kN·m² (E = 200 GPa, I = 1e-4) and EA = 2e8 kN unless said.
import { describe, expect, it } from 'vitest'
import {
  findFramePeaks,
  frameValuesAt,
  memberPeaks,
  solveBeam,
  solveFrame,
  solveTruss,
  valuesOn,
} from '../src/solver'
import { evaluate } from '../src/solver/diagrams'
import type { Beam, Bar, Frame, FrameBar, FrameJoint, FrameLoad, FrameSolution, Joint, SupportType, Truss } from '../src/solver'
import {
  atJoint,
  bar,
  frame,
  joint,
  movementOf,
  near,
  pointOn,
  reactionAt,
  solvedFrame,
  uniform,
  valuesAtEnd,
  valuesIn,
} from './frame-helpers'

/** A repeatable stream of numbers from 0 to `max`. */
function generator(seed: number) {
  return (max: number) => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647) * max
  }
}

const portal = (loads: FrameLoad[], beamHinges = '') =>
  frame(
    [joint('A', 0, 0, 'fixed'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'fixed')],
    [bar('A', 'B'), bar('B', 'C', beamHinges), bar('C', 'D')],
    loads,
  )

const propped = (loads: FrameLoad[]) =>
  frame([joint('A', 0, 0, 'fixed'), joint('B', 4, 0, 'fixed')], [bar('A', 'B', 'B')], loads)

describe('hand-calculated frames', () => {
  it('1: a sloping member with a load per metre of member', () => {
    // L = 5, total 50, half to each support. Along and across the member the
    // load is 6 and 8, and the 25 at A is 15 and 20.
    // N = −15 + 6s, V = 20 − 8s, M(2.5) = 20·2.5 − 8·2.5²/2 = 25.
    const input = frame([joint('A', 0, 0, 'pin'), joint('B', 4, 3, 'roller')], [bar('A', 'B')], [uniform('A', 'B', 0, 10)])
    const s = solvedFrame(input)
    near(reactionAt(s, 'A').up, 25)
    near(reactionAt(s, 'B').up, 25)
    near(reactionAt(s, 'A').right, 0)
    near(valuesAtEnd(s, 'A', 'B').N, -15)
    near(valuesAtEnd(s, 'B', 'A').N, 15)
    near(valuesAtEnd(s, 'A', 'B').V, 20)
    near(valuesAtEnd(s, 'B', 'A').V, -20)
    near(valuesIn(s, 'A', 'B', 2.5).M, 25)
    const peaks = findFramePeaks(s)
    near(peaks.tension!.value, 15)
    near(peaks.compression!.value, -15)
    near(peaks.moment!.value, 25)
    near(peaks.moment!.x, 2.5)
  })

  it('2: a fixed beam with a point load', () => {
    // P = 27, a = 1, b = 2: MA = Pab²/L² = 12, MB = Pa²b/L² = 6,
    // RA = Pb²(3a + b)/L³ = 20, RB = 7, under the load −12 + 20 = 8.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 3, 0, 'fixed')], [bar('A', 'B')], [pointOn('A', 'B', 1, 0, 27)])
    const s = solvedFrame(input)
    near(valuesAtEnd(s, 'A', 'B').M, -12)
    near(valuesIn(s, 'A', 'B', 1).M, 8)
    near(valuesAtEnd(s, 'B', 'A').M, -6)
    near(reactionAt(s, 'A').up, 20)
    near(reactionAt(s, 'B').up, 7)
    const { left, right } = frameValuesAt(s.members[0]!, 1)
    near(left.V, 20)
    near(right.V, -7)
  })

  it('3: a fixed portal with the beam released at both ends', () => {
    // The beam is simply supported: wL²/8 = 45, and 30 goes down each column.
    const s = solvedFrame(portal([uniform('B', 'C', 0, 10)], 'BC'))
    near(valuesAtEnd(s, 'B', 'C').M, 0)
    near(valuesAtEnd(s, 'C', 'B').M, 0)
    near(valuesIn(s, 'B', 'C', 3).M, 45)
    near(valuesAtEnd(s, 'A', 'B').N, -30)
    near(valuesAtEnd(s, 'D', 'C').N, -30)
    near(reactionAt(s, 'A').right, 0)
    near(reactionAt(s, 'D').right, 0)
  })

  it('4: a propped cantilever with a uniform load', () => {
    // RA = 5wL/8 = 20, RB = 3wL/8 = 12, MA = −wL²/8 = −16. V = 20 − 8x is zero
    // at 2.5, where M = 9wL²/128 = 9. It sags most L(15 − √33)/16 = 2.314 from A:
    // wx²(L − x)(3L − 2x)/48EI = 0.5546 mm.
    const s = solvedFrame(propped([uniform('A', 'B', 0, 8)]))
    near(reactionAt(s, 'A').up, 20)
    near(reactionAt(s, 'B').up, 12)
    expect(reactionAt(s, 'B').moment).toBeCloseTo(0, 9)
    near(valuesAtEnd(s, 'A', 'B').M, -16)
    near(valuesIn(s, 'A', 'B', 2.5).M, 9)
    const { N, V, M } = memberPeaks(s.members[0]!)
    near(N.value, 0)
    near(V.value, 20)
    near(M.value, -16)
    near(M.x, 0)
    const sag = findFramePeaks(s).vertical!
    expect(sag.value * 1000).toBeCloseTo(-0.5546, 4)
    expect(sag.x).toBeCloseTo(2.314, 3)
    expect(findFramePeaks(s).sideways).toBeNull()
    expect(findFramePeaks(s).tension).toBeNull()
  })

  it('finds a moment peak between the ends exactly', () => {
    // Simply supported, L = 4, w = 8: wL²/8 = 16 at 2, and 5wL⁴/384EI = 4/3 mm.
    const s = solvedFrame(
      frame([joint('A', 0, 0, 'pin'), joint('B', 4, 0, 'roller')], [bar('A', 'B')], [uniform('A', 'B', 0, 8)]),
    )
    near(memberPeaks(s.members[0]!).M.value, 16)
    near(memberPeaks(s.members[0]!).M.x, 2)
    near(findFramePeaks(s).vertical!.value * 1000, -4 / 3)
  })

  it('5: a propped cantilever with a point load at midspan', () => {
    // MA = −3PL/16 = −12, midspan 5PL/32 = 10, RA = 11P/16 = 11.
    const s = solvedFrame(propped([pointOn('A', 'B', 2, 0, 16)]))
    near(valuesAtEnd(s, 'A', 'B').M, -12)
    near(valuesIn(s, 'A', 'B', 2).M, 10)
    near(reactionAt(s, 'A').up, 11)
  })

  it('6: a moment on the end of a cantilever', () => {
    // M = 10 throughout, turn ML/EI = 1.5e-3, rise ML²/2EI = 2.25 mm.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 3, 0)], [bar('A', 'B')], [atJoint('B', 0, 0, 10)])
    const s = solvedFrame(input)
    for (const x of [0, 1.5]) near(valuesIn(s, 'A', 'B', x).M, 10)
    near(valuesAtEnd(s, 'B', 'A').M, 10)
    near(reactionAt(s, 'A').moment, -10)
    near(movementOf(input, s, 'B').turn! * 1000, 1.5)
    near(movementOf(input, s, 'B').up * 1000, 2.25)
  })

  it('wind along a column pushes it the way it blows', () => {
    // w = 2 to the right, H = 3, EI = 20000: base shear wH = 6 to the left,
    // base moment wH²/2 = 9, sway wH⁴/8EI = 162/160000 = 1.0125 mm to the right.
    // The left side is in tension, so M is negative.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 0, 3)], [bar('A', 'B')], [uniform('A', 'B', 2, 0)])
    const s = solvedFrame(input)
    near(reactionAt(s, 'A').right, -6)
    near(reactionAt(s, 'A').up, 0)
    near(reactionAt(s, 'A').moment, 9)
    near(valuesAtEnd(s, 'A', 'B').M, -9)
    near(movementOf(input, s, 'B').right * 1000, 1.0125)
  })

  it('a sideways point load on a sloping member', () => {
    // Fixed at A(0,0), free at B(3,4), 10 to the right at the middle (1.5, 2).
    // Reactions −10 across, 0 up, moment 10·2 = 20. Along the member 10·0.6 = 6
    // in tension up to the load, and 10·0.8 = 8 of shear.
    const input = frame([joint('A', 0, 0, 'fixed'), joint('B', 3, 4)], [bar('A', 'B')], [pointOn('A', 'B', 2.5, 10, 0)])
    const s = solvedFrame(input)
    near(reactionAt(s, 'A').right, -10)
    near(reactionAt(s, 'A').up, 0)
    near(reactionAt(s, 'A').moment, 20)
    const { N, V, M } = valuesAtEnd(s, 'A', 'B')
    near(N, 6)
    near(V, 8)
    near(M, -20)
    near(valuesAtEnd(s, 'B', 'A').N, 0)
  })

  it('7: a combination adds its cases times their factors', () => {
    const input = portal([uniform('B', 'C', 0, 10)])
    input.cases.push({ name: 'Wind', loads: [atJoint('B', 12, 0, 3), pointOn('A', 'B', 1, 4, 0)] })
    input.combinations.push({ name: 'Both', factors: [1.5, -0.5] })
    const one = solvedFrame(input, 0)
    const two = solvedFrame(input, 1)
    const both = solvedFrame(input, 0, 'combination')
    const mixed = (a: number, b: number) => 1.5 * a - 0.5 * b
    for (const name of ['A', 'D']) {
      for (const part of ['right', 'up', 'moment'] as const) {
        near(reactionAt(both, name)[part], mixed(reactionAt(one, name)[part], reactionAt(two, name)[part]))
      }
    }
    for (const [a, b] of [['A', 'B'], ['B', 'C'], ['C', 'D']] as const) {
      near(valuesIn(both, a, b, 1.7).M, mixed(valuesIn(one, a, b, 1.7).M, valuesIn(two, a, b, 1.7).M))
    }
    expect(both.loads).toContainEqual({ type: 'joint', joint: 'B', right: -6, down: -0, moment: -1.5 })

    // A factor of zero, or none at all, leaves a case out.
    input.combinations[0]!.factors = [2]
    expect(solvedFrame(input, 0, 'combination').loads).toEqual([uniform('B', 'C', 0, 20)])
  })

  it('8: does not care which way a member was drawn', () => {
    const loads = [
      uniform('B', 'C', 0, 10),
      atJoint('B', 6, 0, 2),
      pointOn('A', 'B', 1, 5, 2),
      uniform('D', 'C', 3, 0),
      pointOn('B', 'C', 2, 0, 7),
    ]
    const drawn = portal(loads, 'B')
    const turned: Frame = {
      ...drawn,
      members: drawn.members.map((m) => ({
        ...m,
        from: m.to,
        to: m.from,
        releaseFrom: m.releaseTo,
        releaseTo: m.releaseFrom,
      })),
      cases: [
        {
          name: 'Case 1',
          loads: loads.map((load): FrameLoad => {
            if (load.type === 'joint') return load
            if (load.type === 'part' || load.type === 'moment') throw new Error('not in these frames')
            if (load.type === 'uniform') return { ...load, from: load.to, to: load.from }
            const length = load.from === 'A' ? 4 : 6
            return { ...load, from: load.to, to: load.from, at: length - load.at }
          }),
        },
      ],
    }
    const a = solvedFrame(drawn)
    const b = solvedFrame(turned)
    expect(b.members.map((m) => m.start + m.end)).toEqual(a.members.map((m) => m.start + m.end))
    for (const name of ['A', 'D']) {
      for (const part of ['right', 'up', 'moment'] as const) near(reactionAt(b, name)[part], reactionAt(a, name)[part])
    }
    for (const [n, member] of a.members.entries()) {
      for (const share of [0, 0.3, 0.71, 1]) {
        const x = share * member.length
        const [was, is] = [frameValuesAt(member, x), frameValuesAt(b.members[n]!, x)]
        for (const side of ['left', 'right'] as const) {
          for (const part of ['N', 'V', 'M'] as const) near(is[side][part], was[side][part])
          expect(is[side].u).toBeCloseTo(was[side].u, 10)
          expect(is[side].y).toBeCloseTo(was[side].y, 10)
        }
      }
    }
  })
})

describe('9: frames that cannot be solved', () => {
  const A = joint('A', 0, 0, 'fixed')
  const B = joint('B', 4, 0)
  const simple = (loads: FrameLoad[] = []) => frame([A, B], [bar('A', 'B')], loads)
  const withGroup = (part: object): Frame => ({ ...simple(), groups: [{ name: 'Columns', E: 200, A: 1, I: 1e-4, ...part }] })
  const column = [bar('A', 'B', '', 'Columns')]

  it.each<[string, Frame, string]>([
    ['nothing drawn', frame([], [], []), 'Start with at least two joints.'],
    ['no members', frame([A, B], [], []), 'No members yet. Connect the joints with members.'],
    ['two names', frame([A, A], [bar('A', 'A')], []), 'Two joints have the same name.'],
    ['no position', frame([A, joint('B', NaN, 0)], [bar('A', 'B')], []), 'Joint B has no position. Enter a number.'],
    ['joints together', frame([A, B, joint('C', 4, 0)], [bar('A', 'B')], []), 'Joints B and C are in the same place. Move or delete one.'],
    ['a dangling member', frame([A, B], [bar('A', 'Z')], []), 'A member is not connected at both ends.'],
    ['a member twice', frame([A, B], [bar('A', 'B'), bar('B', 'A')], []), 'Joints B and A are connected twice. Delete one of the members.'],
    [
      'a member through a joint',
      frame([A, B, joint('C', 2, 0)], [bar('A', 'B')], []),
      'Member AB runs through joint C without connecting to it. Move C, or delete AB and connect it to C.',
    ],
    ['a loose joint', frame([A, B, joint('C', 2, 2)], [bar('A', 'B')], []), 'Joint C is not connected to anything. Connect it, or delete it.'],
    ['no E', { ...withGroup({ E: 0 }), members: column }, 'Group Columns needs an E greater than zero.'],
    ['no A', { ...withGroup({ A: -1 }), members: column }, 'Group Columns needs an A greater than zero.'],
    ['no I', { ...withGroup({ I: NaN }), members: column }, 'Group Columns needs an I greater than zero.'],
    ['no group', frame([A, B], [bar('A', 'B', '', 'Gone')], []), 'Member AB has no group. Choose one.'],
    ['a load past the end', simple([pointOn('A', 'B', 5, 0, 1)]), 'A load on AB is not on the member.'],
    ['a load without a size', simple([uniform('A', 'B', 0, NaN)]), 'A load has no size. Enter a number.'],
    ['a joint load without a size', simple([atJoint('B', NaN, 0)]), 'A load has no size. Enter a number.'],
    ['a load on a deleted joint', simple([atJoint('Z', 1, 0)]), 'A load is on something that was deleted. Remove it.'],
    ['a load on a deleted member', simple([uniform('A', 'Z', 0, 1)]), 'A load is on something that was deleted. Remove it.'],
    [
      'a moment with nothing to act on',
      frame([A, B, joint('C', 8, 0, 'fixed')], [bar('A', 'B', 'B'), bar('B', 'C', 'B')], [atJoint('B', 0, 0, 5)]),
      'The moment at B has nothing to act on, because every member end there is released. Remove the moment or a release.',
    ],
  ])('invalid: %s', (_, input, message) => {
    expect(solveFrame(input, { kind: 'case', index: 0 })).toEqual({ ok: false, kind: 'invalid', message })
  })

  const end = ' Add a support or a diagonal member, or remove a release.'
  const rollers = frame([joint('A', 0, 0, 'roller'), joint('B', 4, 0, 'roller')], [bar('A', 'B')], [])
  const oneRoller = frame([joint('A', 0, 0, 'roller'), B], [bar('A', 'B')], [])

  it.each<[string, Frame, string]>([
    ['no supports', frame([joint('A', 0, 0), B], [bar('A', 'B')], []), 'the frame has no supports, so nothing holds it up. Add a fixed support, or a pin and a roller.'],
    ['one roller', oneRoller, 'one roller cannot hold the frame still. Add a pin or fixed support at another joint.'],
    ['only rollers', rollers, 'every support is a roller. Rollers hold the frame up but let it slide sideways, so nothing stops it rolling away. Change one roller to a pin.'],
    ['one pin', frame([joint('A', 0, 0, 'pin'), B], [bar('A', 'B')], []), 'with only one pin, the frame can spin around A. Add another support, or make this one fixed.'],
    [
      'two hinged joints that can sway',
      frame(
        [joint('A', 0, 0, 'pin'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'pin')],
        [bar('A', 'B'), bar('B', 'C', 'BC'), bar('C', 'D')],
        [],
      ),
      `the frame can move, because joints B and C can move without bending or stretching any member.${end}`,
    ],
    [
      'a hinge in the middle of a straight line',
      frame([joint('A', 0, 0, 'pin'), joint('B', 2, 0), joint('C', 4, 0, 'pin')], [bar('A', 'B', 'AB'), bar('B', 'C', 'BC')], []),
      `the frame can move, because joint B can move without bending or stretching any member.${end}`,
    ],
  ])('unstable: %s', (_, input, reason) => {
    expect(solveFrame(input, { kind: 'case', index: 0 })).toEqual({ ok: false, kind: 'unstable', message: `Unstable: ${reason}` })
  })

  it('does not list more than four moving joints', () => {
    // Five posts released at both ends, tied at the top: all five tops sway.
    const xs = [0, 1, 2, 3, 4]
    const input = frame(
      [...xs.map((x) => joint(`A${x}`, x, 0, 'pin')), ...xs.map((x) => joint(`B${x}`, x, 3))],
      [
        ...xs.map((x) => bar(`A${x}`, `B${x}`, `A${x} B${x}`)),
        ...xs.slice(1).map((x) => bar(`B${x - 1}`, `B${x}`, `B${x - 1} B${x}`)),
      ],
      [],
    )
    expect(solveFrame(input, { kind: 'case', index: 0 })).toMatchObject({
      kind: 'unstable',
      message: `Unstable: the frame can move, because several joints can move without bending or stretching any member.${end}`,
    })
  })

  it('leaves the turn out where every member end is released', () => {
    const input = frame(
      [joint('A', 0, 0, 'fixed'), joint('B', 4, 0), joint('C', 8, 0, 'fixed')],
      [bar('A', 'B', 'B'), bar('B', 'C', 'B')],
      [atJoint('B', 0, 10)],
    )
    expect(movementOf(input, solvedFrame(input), 'B').turn).toBeNull()
  })
})

describe('10: level frames agree with the beam solver', () => {
  it('on 200 generated beams', () => {
    const random = generator(11)
    const types: SupportType[] = ['pin', 'roller', 'fixed']
    for (let run = 0; run < 200; run++) {
      const xs = [0]
      for (let n = 1 + Math.floor(random(4)); n > 0; n--) xs.push(xs.at(-1)! + 1 + random(5))
      const length = xs.at(-1)!
      const supports = xs.map((x) => ({ x, type: types[Math.floor(random(3))]! }))
      // Rollers alone would let it slide.
      if (supports.every((s) => s.type === 'roller')) supports[0]!.type = 'pin'

      const beam: Beam = { length, E: 200, I: 1e-4, supports, loads: [] }
      const loads: FrameLoad[] = []
      const names = xs.map((_, n) => `J${n}`)
      for (let n = 0; n + 1 < xs.length; n++) {
        const [a, b] = [names[n]!, names[n + 1]!]
        const span = xs[n + 1]! - xs[n]!
        if (random(1) < 0.6) {
          const w = random(30) - 10
          beam.loads.push({ type: 'udl', start: xs[n]!, end: xs[n + 1]!, w })
          loads.push(uniform(a, b, 0, w))
        }
        for (let p = Math.floor(random(3)); p > 0; p--) {
          const at = span * (0.05 + random(0.9))
          const P = random(40) - 15
          beam.loads.push({ type: 'point', x: xs[n]! + at, P })
          loads.push(pointOn(a, b, at, 0, P))
        }
      }
      const input = frame(
        xs.map((x, n) => joint(names[n]!, x, 0, supports[n]!.type)),
        names.slice(1).map((name, n) => bar(names[n]!, name)),
        loads,
      )
      const b = solveBeam(beam)
      if (!b.ok) throw new Error(b.message)
      const s = solvedFrame(input)

      b.reactions.forEach((reaction, n) => {
        near(s.reactions[n]!.up, reaction.force)
        near(s.reactions[n]!.moment, reaction.moment)
      })
      for (let k = 0; k < 9; k++) {
        const x = ((k + 0.5) / 9) * length
        const span = xs.findIndex((end) => end > x) - 1
        const is = frameValuesAt(s.members[span]!, x - xs[span]!).right
        const was = valuesOn(b, x).right
        near(is.V, was.V)
        near(is.M, was.M)
        expect(is.y).toBeCloseTo(was.y, 9)
        near(is.N, 0)
      }
    }
  })
})

describe('11: fully released frames agree with the truss solver', () => {
  it('on 100 generated trusses', () => {
    const random = generator(23)
    for (let run = 0; run < 100; run++) {
      const count = 1 + (run % 10)
      const joints: Joint[] = []
      const members: Bar[] = []
      for (let n = 0; n <= count; n++) {
        const low: Joint = { name: `A${n + 2}`, x: n * 2 + random(0.8), y: random(0.5), support: null, right: 0, down: 0 }
        const high: Joint = {
          name: `B${n + 2}`,
          x: n * 2 + random(0.8),
          y: 2 + random(1),
          support: null,
          right: random(20) - 10,
          down: random(20),
        }
        joints.push(low, high)
        members.push({ from: low.name, to: high.name })
        if (n === 0) continue
        members.push({ from: `A${n + 1}`, to: low.name }, { from: `B${n + 1}`, to: high.name })
        members.push({ from: `A${n + 1}`, to: high.name })
        // A second diagonal makes some of them indeterminate.
        if (run % 2 === 0 && n % 2 === 0) members.push({ from: `B${n + 1}`, to: low.name })
      }
      joints[0]!.support = 'pin'
      joints[2 * count]!.support = 'roller'

      const truss: Truss = { E: 200, A: 1000, joints, members }
      const expected = solveTruss(truss)
      if (!expected.ok) throw new Error(expected.message)
      const input = frame(
        joints.map(({ name, x, y, support }) => joint(name, x, y, support)),
        members.map(({ from, to }) => bar(from, to, from + to)),
        joints.filter((j) => j.right || j.down).map((j) => atJoint(j.name, j.right, j.down)),
        { A: 1e-3 },
      )
      // Names such as A2 and B2 never contain one another, so both ends release.
      const s = solvedFrame(input)
      expected.members.forEach((member, n) => {
        const solved = s.members[n]!
        for (const x of [0, solved.length]) {
          const { left, right } = frameValuesAt(solved, x)
          const values = x === 0 ? right : left
          near(values.N, member.force)
          near(values.V, 0)
          near(values.M, 0)
        }
      })
    }
  })
})

describe('12: consistency on generated frames', () => {
  const random = generator(37)

  /** Bays and storeys of leaning members, with some diagonals and hinges. */
  function building(): Frame {
    const bays = 1 + Math.floor(random(3))
    const storeys = 1 + Math.floor(random(3))
    const name = (i: number, level: number) => `N${i}_${level}`
    const joints: FrameJoint[] = []
    const members: FrameBar[] = []
    const loads: FrameLoad[] = []
    const places = new Map<string, FrameJoint>()
    const connect = (a: string, b: string) => {
      const swap = random(1) < 0.5
      const member: FrameBar = {
        from: swap ? b : a,
        to: swap ? a : b,
        group: 'Main',
        releaseFrom: random(1) < 0.15,
        releaseTo: random(1) < 0.15,
      }
      members.push(member)
      const [from, to] = [places.get(member.from)!, places.get(member.to)!]
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const { from: f, to: t } = member
      if (random(1) < 0.4) loads.push(uniform(f, t, random(10) - 5, random(20) - 5))
      if (random(1) < 0.4) loads.push(pointOn(f, t, length * (0.1 + random(0.8)), random(20) - 10, random(20) - 5))
    }

    for (let level = 0; level <= storeys; level++) {
      for (let i = 0; i <= bays; i++) {
        const support = level > 0 ? null : (['fixed', 'fixed', 'pin', 'roller'] as const)[Math.floor(random(4))]!
        const at = joint(name(i, level), i * 4 + random(1), level * 3 + random(0.8), support)
        joints.push(at)
        places.set(at.name, at)
      }
    }
    for (let level = 1; level <= storeys; level++) {
      for (let i = 0; i <= bays; i++) connect(name(i, level - 1), name(i, level))
      for (let i = 0; i < bays; i++) {
        connect(name(i, level), name(i + 1, level))
        if (random(1) < 0.3) connect(name(i, level - 1), name(i + 1, level))
      }
    }
    for (const at of joints) {
      const rigid = members.some((m) => (m.from === at.name && !m.releaseFrom) || (m.to === at.name && !m.releaseTo))
      if (random(1) < 0.3) loads.push(atJoint(at.name, random(20) - 10, random(20), rigid ? random(10) - 5 : 0))
    }
    return frame(joints, members, loads)
  }

  function check(input: Frame, s: FrameSolution) {
    for (const [n, { name }] of input.joints.entries()) {
      // What the joint is given, less what it passes to its members.
      const sum = [0, 0, 0]
      const reaction = s.reactions.find((r) => r.joint === name)
      if (reaction) [sum[0], sum[1], sum[2]] = [reaction.right, reaction.up, reaction.moment]
      for (const load of s.loads) {
        if (load.type !== 'joint' || load.joint !== name) continue
        sum[0]! += load.right
        sum[1]! -= load.down
        sum[2]! += load.moment
      }
      for (const member of s.members) {
        for (const atStart of [true, false]) {
          if ((atStart ? member.start : member.end) !== name) continue
          const { left, right } = frameValuesAt(member, atStart ? 0 : member.length)
          const { N, V, M } = atStart ? right : left
          // Forces on the member at this end, along and to its left.
          const [along, across, turn] = atStart ? [-N, V, -M] : [N, -V, M]
          sum[0]! -= along * member.cos - across * member.sin
          sum[1]! -= along * member.sin + across * member.cos
          sum[2]! -= turn
        }
      }
      for (const total of sum) expect(total).toBeCloseTo(0, 5)

      const moved = s.movements[n]!
      for (const member of s.members) {
        const atStart = member.start === name
        if (!atStart && member.end !== name) continue
        const x = atStart ? 0 : member.length
        const { left, right } = frameValuesAt(member, x)
        const { u, y } = atStart ? right : left
        expect(u).toBeCloseTo(moved.right * member.cos + moved.up * member.sin, 8)
        expect(y).toBeCloseTo(-moved.right * member.sin + moved.up * member.cos, 8)
        if (atStart ? member.releaseStart : member.releaseEnd) continue
        const segment = member.segments[atStart ? 0 : member.segments.length - 1]!
        expect(evaluate(segment, x, member.EI).slope).toBeCloseTo(moved.turn!, 8)
      }
    }
  }

  /** All loads and reactions together, straight from the input: no solver parts. */
  function checkWhole(input: Frame, s: FrameSolution) {
    const at = (name: string) => input.joints.find((j) => j.name === name)!
    let [right, up, turn] = [0, 0, 0]
    const push = (x: number, y: number, fx: number, fy: number) => {
      right += fx
      up += fy
      turn += x * fy - y * fx
    }
    for (const { joint: name, right: fx, up: fy, moment } of s.reactions) {
      push(at(name).x, at(name).y, fx, fy)
      turn += moment
    }
    for (const load of input.cases[0]!.loads) {
      if (load.type === 'joint') {
        push(at(load.joint).x, at(load.joint).y, load.right, -load.down)
        turn += load.moment
        continue
      }
      if (load.type === 'part' || load.type === 'moment') throw new Error('not in these frames')
      const [a, b] = [at(load.from), at(load.to)]
      const length = Math.hypot(b.x - a.x, b.y - a.y)
      const [share, size] = load.type === 'uniform' ? [0.5, length] : [load.at / length, 1]
      push(a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share, load.right * size, -load.down * size)
    }
    for (const total of [right, up, turn]) expect(total).toBeCloseTo(0, 5)
  }

  it('balances every joint and joins up its members, on 100 stable frames', () => {
    let solved = 0
    let released = 0
    for (let run = 0; solved < 100 && run < 400; run++) {
      const input = building()
      const result = solveFrame(input, { kind: 'case', index: 0 })
      if (!result.ok) {
        expect(result.kind).toBe('unstable')
        continue
      }
      solved++
      released += input.members.filter((m) => m.releaseFrom || m.releaseTo).length
      check(input, result)
      checkWhole(input, result)
    }
    expect(solved).toBe(100)
    expect(released).toBeGreaterThan(100)
  })
})
