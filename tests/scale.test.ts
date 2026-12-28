// Large structures: the faster checks and formatting give what the simple ones
// gave, and long output is cut at the stated limits.
import { describe, expect, it } from 'vitest'
import { explain, explainFrame, explainTruss, findFramePeaks, solveBeam } from '../src/solver'
import type { Beam, Frame, Joint, Truss, WorkingStep } from '../src/solver'
import { evaluate } from '../src/solver/diagrams'
import { format } from '../src/solver/format'
import { checkLayout, isBetween, list } from '../src/solver/layout'
import { thinned } from '../src/ui/diagrams'
import { udlLevel } from '../src/ui/layout'
import { shortlist, showing } from '../src/ui/shortlist'
import { atJoint, bar, frame, joint, pointOn, solvedFrame, uniform, within } from './frame-helpers'
import { bar as tie, joint as free, pin, roller, solvedTruss, truss } from './truss-helpers'

/** The same numbers every run. */
function random(seed: number) {
  return () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
}

// --- Number formatting ---

/** format as it was, building a formatter each time. */
function oldFormat(value: number): string {
  const size = Number(Math.abs(value).toPrecision(10))
  if (size < 5e-7) return '0'
  const text = size < 0.1 ? String(Number(size.toPrecision(2))) : size.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  return value < 0 ? `−${text}` : text
}

describe('format', () => {
  it('writes 10,000 numbers of all sizes and signs as before', () => {
    const next = random(1)
    const values = Array.from({ length: 10000 }, (_, n) => (next() - 0.5) * 10 ** ((n % 34) - 12))
    values.push(0, -0, 10.875, -10.875, 1234567.895, 0.1, 0.09999999999, 5e-7, 4.9e-7, 1e21, -1e300, Infinity, -Infinity, NaN)
    expect(values.map(format)).toEqual(values.map(oldFormat))
  })
})

// --- Layout check ---

type Place = { name: string; x: number; y: number }
type Ends = { from: string; to: string }

/** checkLayout as it was, comparing everything with everything. */
function oldCheck(joints: Place[], members: Ends[], checkJoint: (j: Place) => string | null): string | null {
  if (joints.length < 2) return 'Start with at least two joints.'
  if (members.length === 0) return 'No members yet. Connect the joints with members.'
  const byName = new Map(joints.map((j) => [j.name, j]))
  if (byName.size < joints.length) return 'Two joints have the same name.'
  for (const [n, a] of joints.entries()) {
    if (![a.x, a.y].every(Number.isFinite)) return `Joint ${a.name} has no position. Enter a number.`
    const problem = checkJoint(a)
    if (problem) return problem
    const twin = joints.slice(n + 1).find((b) => Math.hypot(b.x - a.x, b.y - a.y) < 1e-6)
    if (twin) return `Joints ${a.name} and ${twin.name} are in the same place. Move or delete one.`
  }
  const seen = new Set<string>()
  for (const { from, to } of members) {
    const a = byName.get(from)
    const b = byName.get(to)
    if (!a || !b || a === b) return 'A member is not connected at both ends.'
    const key = [from, to].sort().join(' ')
    if (seen.has(key)) return `Joints ${from} and ${to} are connected twice. Delete one of the members.`
    seen.add(key)
    const passed = joints.find((j) => isBetween(j, a, b))
    if (passed) {
      return `Member ${from}${to} runs through joint ${passed.name} without connecting to it. Move ${passed.name}, or delete ${from}${to} and connect it to ${passed.name}.`
    }
  }
  const isJoined = ({ name }: Place) => members.some((m) => m.from === name || m.to === name)
  const loose = joints.filter((j) => !isJoined(j)).map((j) => j.name)
  if (loose.length > 0) {
    const [are, them] =
      loose.length === 1
        ? ['Joint', 'is not connected to anything. Connect it, or delete it.']
        : ['Joints', 'are not connected to anything. Connect them, or delete them.']
    return `${are} ${list(loose)} ${them}`
  }
  return null
}

describe('checkLayout', () => {
  it('gives the same message on 2,000 layouts, many of them bad', () => {
    const next = random(7)
    const up = (n: number) => Math.floor(next() * n)
    const messages = new Set<string>()
    for (let trial = 0; trial < 2000; trial++) {
      // A coarse grid makes joints coincide and lie on members often. Some
      // layouts are huge, tiny, sheared or nudged about the tolerance.
      const size = 2 + up(30)
      const span = [3, 6, 20, 200][up(4)]!
      const scale = [1, 1, 1, 1e-4, 1e5, 0.1][up(6)]!
      const nudge = () => (next() < 0.1 ? (next() - 0.5) * 4e-6 : 0)
      const shear = next() < 0.3 ? up(3) - 1 : 0
      const joints: Place[] = Array.from({ length: size }, (_, n) => {
        const [x, y] = [up(span), up(span)]
        return { name: `J${n}`, x: x * scale + nudge(), y: (y + shear * x) * scale + nudge() }
      })
      if (next() < 0.03) joints[up(size)]!.x = [NaN, Infinity, 1e308, -1e308, 1e18][up(5)]!
      if (next() < 0.03) joints[up(size)]!.name = 'J0'
      const name = () => (next() < 0.005 ? 'none' : joints[up(size)]!.name)
      let members: Ends[] = Array.from({ length: up(2 * size) }, () => ({ from: name(), to: name() }))
      if (next() < 0.7) {
        // Mostly sound: no member from a joint to itself or given twice, and
        // each joint joined on, so later checks are reached.
        const chain = joints.slice(1).map((j, n) => ({ from: joints[n]!.name, to: j.name }))
        const seen = new Set<string>()
        members = [...chain.slice(0, next() < 0.8 ? chain.length : up(chain.length)), ...members].filter(({ from, to }) => {
          const key = [from, to].sort().join(' ')
          if (from === to || seen.has(key)) return false
          seen.add(key)
          return true
        })
      }
      const bad = next() < 0.1 ? joints[up(size)]!.name : ''
      const check = (j: Place) => (j.name === bad ? `bad ${j.name}` : null)
      const expected = oldCheck(joints, members, check)
      expect(checkLayout(joints, members, check), `layout ${trial}`).toBe(expected)
      messages.add((expected ?? 'sound').replace(/J\d+/g, '').slice(0, 30))
    }
    // Every kind of answer turned up.
    expect(messages.size).toBeGreaterThanOrEqual(10)
  })
})

// --- Largest movement ---

describe('largest movement', () => {
  it('finds the turning point inside a member', () => {
    // Simply supported, L = 6, P = 30 at a = 4, b = 2, EI = 20000 kN·m².
    // The largest deflection is at x = √((L² − b²)/3) = √(32/3) = 3.266 m,
    // and is P b (L² − b²)^1.5 / (9√3 L EI) = 60 × 181.02 / 1871 × 10⁻³ = 5.805 mm.
    const beam = frame(
      [joint('A', 0, 0, 'pin'), joint('B', 6, 0, 'roller')],
      [bar('A', 'B')],
      [pointOn('A', 'B', 4, 0, 30)],
    )
    const sag = findFramePeaks(solvedFrame(beam)).vertical!
    within(sag.x, Math.sqrt(32 / 3))
    within(sag.value * 1000, -(30 * 2 * 32 ** 1.5) / (9 * Math.sqrt(3) * 6 * 20000) * 1000)
  })

  it('agrees with the old 40-step search to 1e-9 on random frames', () => {
    const next = random(3)
    const load = () => (next() - 0.5) * 100
    for (let trial = 0; trial < 60; trial++) {
      // A two-bay portal with joints moved about, random loads and hinges.
      const at = (x: number, y: number) => [x + next() - 0.5, y + next() - 0.5] as const
      const input = frame(
        [
          joint('A', 0, 0, 'fixed'),
          joint('B', ...at(0, 4)),
          joint('C', ...at(5, 4)),
          joint('D', 5, 0, 'fixed'),
          joint('E', ...at(10, 4)),
          joint('F', 10, 0, 'fixed'),
        ],
        [bar('A', 'B'), bar('B', 'C', next() < 0.3 ? 'C' : ''), bar('D', 'C'), bar('C', 'E'), bar('F', 'E')],
        [
          atJoint('B', load(), load(), load()),
          uniform('B', 'C', load(), load()),
          uniform('A', 'B', load(), load()),
          pointOn('C', 'E', 1 + next() * 2, load(), load()),
          pointOn('C', 'E', 1 + next() * 2, load(), load()),
        ],
      )
      const solution = solvedFrame(input)
      // The old search: 40 steps a segment, then halving where the rate changes sign.
      let sideways = 0
      let vertical = 0
      for (const member of solution.members) {
        const { cos, sin, EA, EI } = member
        for (const segment of member.segments) {
          const { x0, x1, N0, p } = segment
          const moved = (x: number) => {
            const s = x - x0
            const u = segment.u0 + (N0 * s - (p * s ** 2) / 2) / EA
            const { y } = evaluate(segment, x, EI)
            return [u * cos - y * sin, u * sin + y * cos] as const
          }
          for (const part of [0, 1] as const) {
            const [a, b] = part === 0 ? [cos, -sin] : [sin, cos]
            const rate = (x: number) => (a * (N0 - p * (x - x0))) / EA + b * evaluate(segment, x, EI).slope
            let largest = Math.max(Math.abs(moved(x0)[part]), Math.abs(moved(x1)[part]))
            for (let n = 0; n < 40; n++) {
              let low = x0 + ((x1 - x0) * n) / 40
              let high = x0 + ((x1 - x0) * (n + 1)) / 40
              largest = Math.max(largest, Math.abs(moved(high)[part]))
              if (Math.sign(rate(low)) * Math.sign(rate(high)) >= 0) continue
              const rising = rate(high) > 0
              for (let step = 0; step < 50; step++) {
                const middle = (low + high) / 2
                if (rate(middle) > 0 === rising) high = middle
                else low = middle
              }
              largest = Math.max(largest, Math.abs(moved((low + high) / 2)[part]))
            }
            if (part === 0) sideways = Math.max(sideways, largest)
            else vertical = Math.max(vertical, largest)
          }
        }
      }
      const peaks = findFramePeaks(solution)
      const scale = 1e-9 * Math.max(sideways, vertical)
      expect(Math.abs(Math.abs(peaks.sideways!.value) - sideways), `frame ${trial}`).toBeLessThanOrEqual(scale)
      expect(Math.abs(Math.abs(peaks.vertical!.value) - vertical), `frame ${trial}`).toBeLessThanOrEqual(scale)
    }
  })
})

// --- Written working ---

const step = (steps: WorkingStep[], title: string) => steps.find((s) => s.title === title)!
const words = (s: WorkingStep) => s.blocks.flatMap((b) => (b.kind === 'table' ? [] : [b.text]))
const tables = (s: WorkingStep) => s.blocks.flatMap((b) => (b.kind === 'table' ? [b] : []))
const rest = (s: WorkingStep) => words(s).filter((w) => w.startsWith('The other'))

/** A beam of 5 m spans with a load on each. */
const spans = (count: number): Beam => ({
  length: 5 * count,
  E: 200,
  I: 1e-4,
  supports: Array.from({ length: count + 1 }, (_, n) => ({ type: n === 0 ? ('pin' as const) : ('roller' as const), x: 5 * n })),
  loads: Array.from({ length: count }, (_, n) => ({ type: 'udl' as const, start: 5 * n, end: 5 * n + 5, w: 10 })),
})

function beamSteps(beam: Beam) {
  const solution = solveBeam(beam)
  if (!solution.ok) throw new Error(solution.message)
  return explain(beam, solution).steps
}

describe('long beam working', () => {
  it('keeps 40 of everything', () => {
    // 39 spans: 40 nodes and supports, 39 members.
    const steps = beamSteps(spans(39))
    expect(tables(step(steps, 'Split the beam into members'))[0]!.rows).toHaveLength(40)
    for (const title of ['Split the beam into members', 'Write each member’s stiffness', 'Find the reactions']) {
      expect(rest(step(steps, title))).toEqual([])
    }
    // The pin does not hold the turn, nor does any roller: 40 free movements.
    expect(words(step(steps, 'Add the members together'))).toContain('There are 40 equations, too many to show as a table.')
  })

  it('cuts the 41st, and says how many are left out', () => {
    const steps = beamSteps(spans(41))
    expect(tables(step(steps, 'Split the beam into members'))[0]!.rows).toHaveLength(40)
    expect(rest(step(steps, 'Split the beam into members'))).toEqual(['The other 2 nodes follow in the same way.'])
    expect(rest(step(steps, 'Hold every node and find the fixed-end forces'))).toEqual(['The other member follows in the same way.'])
    expect(tables(step(steps, 'Write each member’s stiffness'))).toHaveLength(40)
    expect(rest(step(steps, 'Solve for the movements'))).toEqual(['The other 2 movements follow in the same way.'])
    expect(rest(step(steps, 'Find the reactions'))).toEqual(['The other 2 supports follow in the same way.'])
    expect(rest(step(steps, 'Cut the beam and write section equations'))).toEqual(['The other segment follows in the same way.'])
    expect(words(step(steps, 'Count the unknowns'))).toContain('The other 2 unknowns follow in the same way.')
  })

  it('shows the stiffness table for 30 free movements but not 31', () => {
    expect(tables(step(beamSteps(spans(29)), 'Add the members together'))).toHaveLength(1)
    expect(words(step(beamSteps(spans(30)), 'Add the members together'))).toContain(
      'There are 31 equations, too many to show as a table.',
    )
  })

  it('cuts the list of distributed loads replaced by one force', () => {
    const beam = (count: number): Beam => ({
      ...spans(1),
      length: 100,
      supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 100 }],
      loads: Array.from({ length: count }, (_, n) => ({ type: 'udl' as const, start: n, end: n + 1, w: 1 })),
    })
    const title = 'Replace each distributed load by one force'
    expect(rest(step(beamSteps(beam(40)), title))).toEqual([])
    expect(rest(step(beamSteps(beam(41)), title))).toEqual(['The other distributed load follows in the same way.'])
  })
})

/** A cantilever truss of triangles: each new joint hangs off the two before it. */
function chain(joints: number): Truss {
  const placed: Joint[] = Array.from({ length: joints }, (_, n) => free(`J${n}`, n, n % 2))
  placed[0] = pin('J0', 0, 0)
  placed[1] = pin('J1', 1, 1)
  placed[joints - 1]!.down = 1
  const members = placed.slice(2).flatMap((j, n) => [tie(`J${n}`, j.name), tie(`J${n + 1}`, j.name)])
  return truss(placed, members)
}

/** A square grid cross-braced in every panel, so joints alone cannot solve it. */
function grid(bays: number): Truss {
  const name = (i: number, j: number) => `${i}-${j}`
  const places = [0, 1].flatMap((j) =>
    Array.from({ length: bays + 1 }, (_, i) => (j === 0 && (i === 0 || i === bays) ? (i ? roller : pin) : free)(name(i, j), i, j)),
  )
  places.at(-1)!.down = 1
  const members = Array.from({ length: bays }, (_, i) => [
    tie(name(i, 0), name(i + 1, 0)),
    tie(name(i, 1), name(i + 1, 1)),
    tie(name(i, 0), name(i + 1, 1)),
    tie(name(i, 1), name(i + 1, 0)),
  ]).flat()
  members.push(...Array.from({ length: bays + 1 }, (_, i) => tie(name(i, 0), name(i, 1))))
  return truss(places, members)
}

const trussSteps = (input: Truss) => explainTruss(input, solvedTruss(input))

describe('long truss working', () => {
  const joints = (steps: WorkingStep[]) => steps.filter((s) => s.title.startsWith('Joint '))

  it('goes through 40 joints and stops at the 41st', () => {
    // Every joint but the two pins and the last has something to find; the
    // pins give their reactions, and are worked too.
    const short = trussSteps(chain(40))
    expect(short.method).toBe('joints')
    expect(joints(short.steps)).toHaveLength(40)
    expect(joints(short.steps).flatMap(rest)).toEqual([])
    const long = trussSteps(chain(42))
    expect(long.method).toBe('joints')
    expect(joints(long.steps)).toHaveLength(40)
    expect(rest(joints(long.steps).at(-1)!)).toEqual(['The other 2 joints follow in the same way.'])
    // Only the far end has two unknowns to begin with.
    expect(joints(long.steps)[0]!.title).toBe('Joint J41')
  })

  it('cuts the stiffness method at 40 members and leaves out a wide table', () => {
    // 8 bays: 41 members. 7 bays: 36 members.
    const short = trussSteps(grid(7)).steps
    expect(tables(step(short, 'Find each member’s stiffness'))[0]!.rows).toHaveLength(36)
    // 16 joints × 2 less 3 held = 29 free movements.
    expect(tables(step(short, 'Add the members together'))).toHaveLength(1)
    const long = trussSteps(grid(8)).steps
    expect(tables(step(long, 'Find each member’s stiffness'))[0]!.rows).toHaveLength(40)
    expect(rest(step(long, 'Find each member’s stiffness'))).toEqual(['The other member follows in the same way.'])
    expect(rest(step(long, 'Find the member forces'))).toEqual(['The other member follows in the same way.'])
    // 18 × 2 − 3 = 33.
    expect(words(step(long, 'Add the members together'))).toContain('There are 33 equations, too many to show as a table.')
    expect(rest(step(long, 'Solve for the movements'))).toEqual([])
    expect(rest(step(trussSteps(grid(10)).steps, 'Solve for the movements'))).toEqual(['The other movement follows in the same way.'])
  })

  it('cuts 41 support reactions and their parts', () => {
    const supported = (count: number) =>
      truss(
        [...Array.from({ length: count }, (_, n) => pin(`P${n}`, n, 0)), free('T', 0, 1)],
        Array.from({ length: count }, (_, n) => tie(`P${n}`, 'T')),
      )
    expect(rest(step(trussSteps(supported(40)).steps, 'Find the reactions'))).toEqual([])
    const long = trussSteps(supported(41)).steps
    expect(rest(step(long, 'Find the reactions'))).toEqual(['The other support follows in the same way.'])
    expect(rest(step(long, 'Count the unknowns'))).toEqual(['The other 42 reaction parts follow in the same way.'])
  })
})

/** A row of fixed columns, or a continuous run of loaded beams on rollers. */
function run(count: number): Frame {
  const joints = Array.from({ length: count + 1 }, (_, n) => joint(`J${n}`, 4 * n, 0, n === 0 ? 'pin' : 'roller'))
  return frame(
    joints,
    joints.slice(1).map((j, n) => bar(`J${n}`, j.name)),
    joints.slice(1).map((j, n) => uniform(`J${n}`, j.name, 0, 10)),
  )
}

describe('long frame working', () => {
  const steps = (input: Frame) => explainFrame(input, { kind: 'case', index: 0 }, solvedFrame(input))

  it('keeps 40 members, joints and supports', () => {
    const short = steps(run(39))
    for (const title of ['Describe each member', 'Solve for the movements', 'Find the reactions']) {
      expect(rest(step(short, title))).toEqual([])
    }
    expect(tables(step(short, 'Solve for the movements'))[0]!.rows).toHaveLength(40)
  })

  it('cuts the 41st', () => {
    const long = steps(run(41))
    for (const title of ['Describe each member', 'Write each member’s stiffness', 'Find the member forces']) {
      expect(tables(step(long, title))[0]!.rows).toHaveLength(40)
      expect(rest(step(long, title))).toEqual(['The other member follows in the same way.'])
    }
    expect(rest(step(long, 'Hold every joint and find the fixed-end forces'))).toEqual(['The other loaded member follows in the same way.'])
    expect(rest(step(long, 'Solve for the movements'))).toEqual(['The other 2 joints follow in the same way.'])
    expect(rest(step(long, 'Find the reactions'))).toEqual(['The other 2 supports follow in the same way.'])
    // Shear passes through zero once in every span.
    expect(rest(step(long, 'Find the largest moment'))).toEqual(['The other point follows in the same way.'])
  })
})

// --- Screen lists and drawing ---

describe('side lists', () => {
  const items = Array.from({ length: 150 }, (_, n) => n)

  it('shows everything up to 100', () => {
    expect(shortlist(items.slice(0, 100), 99).map((s) => s.item)).toEqual(items.slice(0, 100))
  })

  it('shows the first 100 of more', () => {
    expect(shortlist(items.slice(0, 101)).map((s) => s.index)).toEqual(items.slice(0, 100))
    expect(showing(5041)).toBe('Showing 100 of 5,041.')
  })

  it('puts a selected item from further on first', () => {
    const listed = shortlist(items, 120)
    expect(listed).toHaveLength(100)
    expect(listed.map((s) => s.index).slice(0, 3)).toEqual([120, 0, 1])
    expect(shortlist(items, 99)[99]!.index).toBe(99)
  })
})

describe('stacking of distributed loads', () => {
  it('counts the earlier loads each one overlaps, up to two', () => {
    const next = random(11)
    for (let trial = 0; trial < 500; trial++) {
      const loads: Beam['loads'] = Array.from({ length: 1 + Math.floor(next() * 30) }, () => {
        if (next() < 0.2) return { type: 'point', x: next() * 20, P: 1 }
        const start = Math.floor(next() * 20)
        // Now and then one that runs backwards, as while typing.
        const end = start + Math.floor(next() * 6) + (next() < 0.01 ? -3 : 1)
        return { type: 'udl', start, end, w: 1 }
      })
      loads.forEach((load, n) => {
        const under = loads
          .slice(0, n)
          .filter((o) => load.type === 'udl' && o.type === 'udl' && o.start < load.end && o.end > load.start)
        expect(udlLevel(loads, n)).toBe(Math.min(under.length, 2))
      })
    }
  })
})

describe('curves with more points than pixels', () => {
  it('keeps the ends and extremes of each pixel column, in order', () => {
    const points: [number, number][] = [[0, 5], [0.2, 1], [0.4, 9], [0.6, 4], [0.8, 3], [1.5, 2]]
    expect(thinned(points)).toEqual([[0, 5], [0.2, 1], [0.4, 9], [0.8, 3], [1.5, 2]])
  })
})
