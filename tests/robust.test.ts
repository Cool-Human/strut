// Attempts to break the app: absurd sizes and numbers, and thousands of edits at random.
import { describe, expect, it } from 'vitest'
import { frameToFile } from '../src/io/frameFile'
import { toFile } from '../src/io/project'
import { openProject, trussToFile } from '../src/io/trussFile'
import { explain, explainFrame, explainTruss, solveBeam, solveFrame, solveTruss } from '../src/solver'
import type { Beam, Frame, Truss } from '../src/solver'
import { Boxes } from '../src/ui/boxes'
import { drawBeam } from '../src/ui/draw'
import * as beams from '../src/ui/edits'
import * as frames from '../src/ui/frameEdits'
import { drawFrame } from '../src/ui/frameDraw'
import { layoutFor } from '../src/ui/layout'
import { drawGrid, drawTruss } from '../src/ui/trussDraw'
import * as trusses from '../src/ui/trussEdits'
import { exaggeration, roundScale } from '../src/ui/trussForces'
import { fitView, keepOrFit } from '../src/ui/trussView'
import { atJoint, bar, frame, joint, solvedFrame, uniform } from './frame-helpers'
import { bar as tie, joint as free, load, pin, roller, truss } from './truss-helpers'

const TOO_LARGE = { ok: false, kind: 'invalid', message: 'This is too large. Keep everything within 100 km.' }
const FAILED = { ok: false, kind: 'invalid', message: 'This could not be solved. Check for very large or very small values.' }
const FIRST = { kind: 'case', index: 0 } as const

/** A portal 4 high and 6 wide, scaled by k, its left foot at x. */
const portal = (k: number, x = 0, w = 10) =>
  frame(
    [joint('A', x, 0, 'fixed'), joint('B', x, 4 * k), joint('C', x + 6 * k, 4 * k), joint('D', x + 6 * k, 0, 'fixed')],
    [bar('A', 'B'), bar('B', 'C'), bar('C', 'D')],
    [uniform('B', 'C', 0, w)],
    { A: 0.01 },
  )
const triangle = (k: number, x = 0): Truss =>
  truss(
    [pin('A', x, 0), roller('B', x + 4 * k, 0), load('C', x + 2 * k, 1.5 * k, 0, 12)],
    [tie('A', 'B'), tie('A', 'C'), tie('B', 'C')],
  )
const span = (length: number, w = 10, I = 1e-4): Beam => ({
  length,
  E: 200,
  I,
  supports: [
    { type: 'pin', x: 0 },
    { type: 'roller', x: length },
  ],
  loads: [{ type: 'udl', start: 0, end: length, w }],
})

const propped = (length: number, w = 10, I = 1e-4): Beam => ({
  ...span(length, w, I),
  supports: [
    { type: 'fixed', x: 0 },
    { type: 'roller', x: length },
  ],
})

describe('sizes that no structure has', () => {
  it('refuses anything over 100 km from the origin, before other checks on size', () => {
    for (const k of [1e6, 1e9, 1e300]) {
      expect(solveFrame(portal(k), FIRST)).toEqual(TOO_LARGE)
      expect(solveTruss(triangle(k))).toEqual(TOO_LARGE)
      expect(solveBeam(span(6 * k))).toEqual(TOO_LARGE)
    }
    // Far away but small. Rounding would otherwise put two joints in one place.
    expect(solveTruss(triangle(1, 1e15))).toEqual(TOO_LARGE)
    expect(solveFrame(portal(1, 1e15), FIRST)).toEqual(TOO_LARGE)
    // Both ways at once: each under 100 km, the point is 113 km away.
    expect(solveTruss(truss([pin('A', 0, 0), roller('B', 8e4, 8e4)], [tie('A', 'B')]))).toEqual(TOO_LARGE)
    // A support off a short beam, and a bad E that would otherwise be named.
    expect(solveBeam({ ...span(6), supports: [{ type: 'fixed', x: -2e5 }] })).toEqual(TOO_LARGE)
    expect(solveBeam({ ...span(2e5), E: 0 })).toEqual(TOO_LARGE)
  })

  it('still solves a span of exactly 100 km', () => {
    // wL/2 = 10 × 100000 / 2 = 500000 kN at each end.
    const result = solveBeam(span(1e5))
    expect(result.ok && result.reactions.map((r) => r.force / 5e5)).toEqual([expect.closeTo(1, 9), expect.closeTo(1, 9)])
  })

  it('opens an old file of that size, and says why there are no numbers', () => {
    const opened = openProject(toFile(span(1e9)))
    expect(opened.ok && opened.kind === 'beam' && solveBeam(opened.beam)).toEqual(TOO_LARGE)
    const other = openProject(frameToFile(portal(1e9)))
    expect(other.ok && other.kind === 'frame' && solveFrame(other.frame, FIRST)).toEqual(TOO_LARGE)
  })
})

describe('numbers that are not finite', () => {
  it('gives a message, never NaN, for a beam with next to no stiffness', () => {
    expect(solveBeam(span(6, 10, 5e-324))).toEqual(FAILED)
    // A propped cantilever: its stiffness table used to come out as NaN.
    expect(solveBeam(propped(6, 10, 5e-324))).toEqual(FAILED)
  })

  it('gives the same message for a truss or frame that moves past all numbers', () => {
    // EA = 1e-310 kN: the movements are about 1e311 m.
    expect(solveTruss({ ...triangle(1), E: 1e-155, A: 1e-155 })).toEqual(FAILED)
    expect(solveFrame({ ...portal(1), groups: [{ name: 'Main', E: 1e-161, A: 1e-161, I: 1e-161 }] }, FIRST)).toEqual(FAILED)
  })

  it('gives it for a factor that takes a load past the largest number', () => {
    const factored = (factor: number, w: number): Frame => ({
      ...portal(1, 0, w),
      combinations: [{ name: 'Big', factors: [factor] }],
    })
    const COMBINATION = { kind: 'combination', index: 0 } as const
    expect(solveFrame(factored(1e300, 1e10), COMBINATION)).toEqual(FAILED)
    // 1e290 leaves room to work in: 1e291 kN/m × 6 m / 2 = 3e291 kN each.
    const result = solveFrame(factored(1e290, 10), COMBINATION)
    expect(result.ok && result.reactions[0]!.up / 3e291).toBeCloseTo(1, 9)
  })

  it('writes no NaN or infinity in the working, whatever the magnitudes', () => {
    const sizes = [5e-324, 1e-300, 1e-200, 1e-100, 1e-20, 1e-9, 1, 1e9, 1e20, 1e100, 1e200, 1e300, 1.7e308]
    const bad = /NaN|Infinity|∞|undefined/
    let solved = 0
    const read = (result: { ok: boolean }, working: () => unknown, what: string) => {
      if (!result.ok) return
      solved++
      expect(JSON.stringify(working()), what).not.toMatch(bad)
    }
    for (const a of sizes) {
      for (const b of sizes) {
        for (const beam of [span(6, a, b), span(6, a, 1e-4), { ...span(6, a), E: b }, propped(6, a, b)]) {
          const result = solveBeam(beam)
          read(result, () => result.ok && explain(beam, result), `beam ${a} ${b}`)
        }
        const t = { ...triangle(1), E: a, A: b }
        t.joints[2]!.down = b
        const tr = solveTruss(t)
        read(tr, () => tr.ok && explainTruss(t, tr), `truss ${a} ${b}`)
        const f = { ...portal(1, 0, a), groups: [{ name: 'Main', E: b, A: 0.01, I: 1e-4 }] }
        const fr = solveFrame(f, FIRST)
        read(fr, () => fr.ok && explainFrame(f, FIRST, fr), `frame ${a} ${b}`)
      }
    }
    expect(solved).toBeGreaterThan(100)
  })
})

/** A canvas that counts what is asked of it, and gives up if that never ends. */
function canvas() {
  const counted = { calls: 0 }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key]
      return () => {
        if (++counted.calls > 1e6) throw new Error('drawing does not end')
        return { width: 40 }
      }
    },
    set(target, key: string, value) {
      target[key] = value
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, counted }
}

describe('drawing anything that can be typed or opened', () => {
  const far = [1e9, 1e15, 1e300, 1.7e308, -1.7e308]

  it('keeps a view with numbers in it, fitted to what is within reach', () => {
    for (const x of far) {
      const t = triangle(1)
      t.joints[1]!.x = x
      const view = fitView(t, 900, 600)
      // As if the far joint were not there.
      expect(view.scale).toBe(fitView({ joints: [t.joints[0]!, t.joints[2]!] }, 900, 600).scale)
      expect(Number.isFinite(view.toMetres({ x: 10, y: 10 }).x)).toBe(true)
      expect(keepOrFit(view, t)).toBe(view)
      const { ctx, counted } = canvas()
      drawGrid(ctx, view)
      expect(counted.calls).toBeLessThan(2000)
    }
    // Nothing within reach at all.
    expect(fitView({ joints: [free('A', 1e300, 1e300)] }, 900, 600).scale).toBe(fitView({ joints: [] }, 900, 600).scale)
  })

  it('draws a structure of the full 100 km with a readable grid', () => {
    const { ctx, counted } = canvas()
    drawGrid(ctx, fitView(triangle(2.4e4), 900, 600))
    expect(counted.calls).toBeLessThan(500)
  })

  it('finishes drawing with a joint or load far off the screen', () => {
    for (const x of far) {
      const f = portal(1)
      f.joints[2]!.x = x
      const loads = [...f.cases[0]!.loads, atJoint('C', 5, 5, 5)]
      const view = fitView(f, 900, 600)
      drawFrame(canvas().ctx, canvas().ctx, { frame: f, loads, result: null, view, selected: null, from: null })
      const beam: Beam = { ...span(6), loads: [{ type: 'udl', start: -x, end: x, w: 1 }] }
      drawBeam(canvas().ctx, beam, null, layoutFor(beam, 900, 600), null)
    }
    for (const length of [5e-324, 1e-310, 1.7e308]) {
      drawBeam(canvas().ctx, span(length), null, layoutFor(span(length), 900, 600), null)
    }
  })

  it('files nothing so far off the screen that it could not be counted', () => {
    const boxes = new Boxes<number>(6, 6)
    for (const x of [1e300, Infinity, -1e300, NaN]) {
      boxes.add(1, x, x, 0, 0)
      expect(boxes.some(x, x, 0, 0, () => true)).toBe(false)
    }
  })

  it('takes a structure too big to spread into one call', () => {
    const joints = Array.from({ length: 300000 }, (_, n) => free(`J${n}`, n % 500, Math.floor(n / 500)))
    expect(fitView({ joints }, 900, 600).scale).toBeGreaterThan(0)
    const displacements = joints.map(() => ({ right: 0.001, up: 0 }))
    expect(exaggeration({ displacements } as never, 100)).toBe(200)
    // Too small to divide by.
    expect(roundScale(5e-324, 1e-3)).toBe(1)
  })

  it('draws a zoomed out truss while the selected joint is newer than it', () => {
    // 41 joints half a metre apart at 10 px a metre: zoomed out.
    const joints = Array.from({ length: 41 }, (_, n) => ({ ...pin(`A${n}`, n / 2, 0) }))
    const t = truss(joints, joints.slice(1).map((j, n) => tie(joints[n]!.name, j.name)))
    const view = { ...fitView(t, 900, 600), scale: 10 }
    const result = { ok: true, members: t.members.map((m) => ({ ...m, force: 1 })), reactions: [] } as never
    const selected = { kind: 'joint', name: 'Z' } as const
    drawTruss(canvas().ctx, canvas().ctx, { truss: t, result, view, selected, from: null, showDeflected: false })
  })
})

describe('changes made at the wrong moment', () => {
  it('treats a drag of a deleted item as no change', () => {
    const f = portal(1)
    expect(frames.moveJoint(f, 'Z', { x: 1, y: 1 })).toBe(f)
    const t = triangle(1)
    expect(trusses.moveJoint(t, 'Z', { x: 1, y: 1 })).toBe(t)
    const b = span(6)
    expect(beams.dragTo(b, { kind: 'load', index: 3, part: 'whole', offset: 0 }, 2)).toBe(b)
    expect(beams.dragTo(b, { kind: 'support', index: 3, part: 'whole', offset: 0 }, 2)).toBe(b)
  })

  it('keeps a name with an underscore as it was typed in the working', () => {
    const f = { ...portal(1), combinations: [{ name: 'Sum', factors: [1.5] }] }
    f.cases[0]!.name = 'DL_A1'
    const choice = { kind: 'combination', index: 0 } as const
    const block = explainFrame(f, choice, solvedFrame(f, 0, 'combination'))[0]!.blocks[0]
    expect(block).toEqual({ kind: 'equation', text: '1.5 × DL_A1', plain: true })
  })
})

// --- Thousands of edits at random ---

/** The same numbers every run. */
function random(seed: number) {
  const next = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647)
  const up = (n: number) => Math.floor(next() * n)
  const of = <T>(list: readonly T[]) => list[up(list.length)]!
  /** A place on a small grid, so joints often meet and lie on members. */
  const place = () => ({ x: up(9) / 2, y: up(7) / 2 })
  const size = () => of([0, 0, 1, -5, 10, 0.25, 1e4])
  return { next, up, of, place, size }
}
type Random = ReturnType<typeof random>

const SUPPORTS = ['pin', 'roller', 'fixed', null] as const
const NAMES = ['', ' ', 'Dead', 'Live load', 'Case 1', 'x'.repeat(2000), '<img src=x onerror=alert(1)>', '__proto__', '🙂']

function editFrame(f: Frame, r: Random): Frame {
  const { up, of, place, size } = r
  const joints = f.joints
  const c = up(f.cases.length)
  const k = up(Math.max(f.combinations.length, 1))
  const hasJoint = joints.length > 0
  const member = f.members.length ? of(f.members) : null
  const edits: (() => Frame)[] = [
    () => (jointNear(f, place) ? f : frames.addJoint(f, place()).frame),
    () => (jointNear(f, place) ? f : frames.addJoint(f, place()).frame),
    () => {
      const [a, b] = hasJoint ? [of(joints).name, of(joints).name] : ['', '']
      return a === b ? f : frames.addMember(f, a, b, frames.nextGroup(f))
    },
    () => (hasJoint ? frames.moveJoint(f, of(joints).name, place()) : f),
    () => (hasJoint ? frames.toggleSupport(f, of(joints).name, of(['pin', 'roller', 'fixed'] as const)) : f),
    () => (hasJoint ? frames.setSupport(f, of(joints).name, of(SUPPORTS)) : f),
    () => (member ? frames.setMember(f, member.from, member.to, { releaseFrom: r.next() < 0.3, releaseTo: r.next() < 0.3 }) : f),
    () => (hasJoint && up(3) === 0 ? frames.removePart(f, { kind: 'joint', name: of(joints).name }) : f),
    () => (member && up(3) === 0 ? frames.removePart(f, { kind: 'member', from: member.from, to: member.to }) : f),
    () => (hasJoint ? frames.setJointLoad(f, c, of(joints).name, { right: size(), down: size(), moment: size() }) : f),
    () => (hasJoint ? frames.addJointLoad(f, c, of(joints).name) : f),
    () => (member ? frames.setUniform(f, c, member.from, member.to, { right: size(), down: size() }) : f),
    () => (member ? frames.addPointLoad(f, c, member.from, member.to) : f),
    () => (f.cases[c]!.loads.length ? frames.removeLoad(f, c, up(f.cases[c]!.loads.length)) : f),
    () => (f.cases.length < 4 ? frames.addCase(f) : frames.removeCase(f, c)),
    () => frames.renameCase(f, c, of(NAMES)),
    () => (f.combinations.length < 3 ? frames.addCombination(f) : frames.removeCombination(f, k)),
    () => (f.combinations.length ? frames.setFactor(f, k, c, of([0, 1, 1.5, -1, 0.9])) : f),
    () => (f.combinations.length ? frames.renameCombination(f, k, of(NAMES)) : f),
    () => (f.groups.length < 3 ? frames.addGroup(f) : frames.removeGroup(f, up(f.groups.length))),
    () => frames.renameGroup(f, up(f.groups.length), of(NAMES)),
    () => frames.setGroup(f, up(f.groups.length), { [of(['E', 'A', 'I'])]: of([200, 0.01, 1e-4, 0, -1]) }),
    () => (member ? frames.setMember(f, member.from, member.to, { group: of(f.groups).name }) : f),
  ]
  return of(edits)()
}

const jointNear = (s: { joints: { x: number; y: number }[] }, place: () => { x: number; y: number }) =>
  s.joints.length >= 8 || trusses.jointAt(s, place()) !== undefined

function editTruss(t: Truss, r: Random): Truss {
  const { up, of, place, size } = r
  const joints = t.joints
  const has = joints.length > 0
  const member = t.members.length ? of(t.members) : null
  const edits: (() => Truss)[] = [
    () => (jointNear(t, place) ? t : trusses.addJoint(t, place()).truss),
    () => (jointNear(t, place) ? t : trusses.addJoint(t, place()).truss),
    () => {
      const [a, b] = has ? [of(joints).name, of(joints).name] : ['', '']
      return a === b ? t : trusses.addMember(t, a, b)
    },
    () => {
      const [a, b] = has ? [of(joints).name, of(joints).name] : ['', '']
      return a === b ? t : trusses.addMember(t, a, b)
    },
    () => (has ? trusses.moveJoint(t, of(joints).name, place()) : t),
    () => (has ? trusses.toggleSupport(t, of(joints).name, of(['pin', 'roller'] as const)) : t),
    () => (has ? trusses.addJointLoad(t, of(joints).name) : t),
    () => (has ? trusses.setJoint(t, of(joints).name, { right: size(), down: size() }) : t),
    () => (has && up(3) === 0 ? trusses.removePart(t, { kind: 'joint', name: of(joints).name }) : t),
    () => (member && up(3) === 0 ? trusses.removePart(t, { kind: 'member', ...member }) : t),
  ]
  return of(edits)()
}

function editBeam(b: Beam, r: Random): Beam {
  const { up, of, next, size } = r
  const x = () => beams.onBeam(up(30) / 2 - 1, b)
  const s = b.supports.length
  const l = b.loads.length
  const edits: (() => Beam)[] = [
    () => (s < 5 ? beams.addSupport(b, of(['pin', 'roller', 'fixed'] as const)) : b),
    () => (l < 6 ? beams.addLoad(b, of(['point', 'udl', 'moment'] as const)) : b),
    () => (s ? beams.setSupport(b, up(s), { type: of(['pin', 'roller', 'fixed'] as const), x: x() }) : b),
    () => (l ? beams.setLoad(b, up(l), { type: 'point', x: x(), P: size() }) : b),
    () => (l ? beams.setLoad(b, up(l), { type: 'udl', start: x(), end: x(), w: size() }) : b),
    () => (s ? beams.removeItem(b, { kind: 'support', index: up(s) }) : b),
    () => (l ? beams.removeItem(b, { kind: 'load', index: up(l) }) : b),
    () => beams.setLength(b, of([1, 2, 6, 6, 12, 40])),
    () => {
      if (!s && !l) return b
      const kind = s && (next() < 0.5 || !l) ? 'support' : 'load'
      const part = of(['whole', 'start', 'end'] as const)
      return beams.dragTo(b, { kind, index: up(kind === 'support' ? s : l), part, offset: 0 }, up(30) / 2 - 1)
    },
  ]
  return of(edits)()
}

/** Forces and moments about the origin add to nothing, within rounding. */
function expectBalance(parts: [right: number, up: number, moment: number][], what: string) {
  const sum = [0, 1, 2].map((n) => parts.reduce((total, p) => total + p[n]!, 0))
  const size = [0, 1, 2].map((n) => parts.reduce((total, p) => total + Math.abs(p[n]!), 0))
  const largest = Math.max(...size)
  for (const n of [0, 1, 2]) expect(Math.abs(sum[n]!), what).toBeLessThanOrEqual(1e-7 * Math.max(largest, 1))
}

describe('thousands of edits at random', () => {
  it('frames: every state saves, reopens the same and balances', () => {
    const r = random(7)
    let solved = 0
    let f = frames.emptyFrame()
    for (let n = 0; n < 6000; n++) {
      if (n % 150 === 0) f = n % 300 === 0 ? frames.emptyFrame() : portal(1)
      f = editFrame(f, r)
      const saved = frameToFile(f)
      const opened = openProject(saved)
      expect(opened.ok && opened.kind, `edit ${n}: ${saved.slice(0, 500)}`).toBe('frame')
      if (!opened.ok || opened.kind !== 'frame') continue
      expect(opened.frame, `edit ${n}`).toEqual(f)
      const choice = f.combinations.length && n % 2 ? ({ kind: 'combination', index: 0 } as const) : FIRST
      const result = solveFrame(f, choice)
      if (!result.ok) continue
      solved++
      if (n % 7 === 0) explainFrame(f, choice, result)
      const at = new Map(f.joints.map((j) => [j.name, j]))
      expectBalance(
        [
          ...result.reactions.map(({ joint, right, up, moment }): [number, number, number] => {
            const { x, y } = at.get(joint)!
            return [right, up, moment + x * up - y * right]
          }),
          ...result.loads.map((load): [number, number, number] => {
            let x: number
            let y: number
            if (load.type === 'joint') ({ x, y } = at.get(load.joint)!)
            else {
              if (load.type === 'part' || load.type === 'moment') throw new Error('not in these frames')
              const [a, b] = [at.get(load.from)!, at.get(load.to)!]
              const length = Math.hypot(b.x - a.x, b.y - a.y)
              const share = load.type === 'uniform' ? 0.5 : load.at / length
              ;[x, y] = [a.x + (b.x - a.x) * share, a.y + (b.y - a.y) * share]
              const total = load.type === 'uniform' ? length : 1
              return [load.right * total, -load.down * total, (-x * load.down - y * load.right) * total]
            }
            return [load.right, -load.down, load.moment - x * load.down - y * load.right]
          }),
        ],
        `edit ${n}: ${saved}`,
      )
    }
    expect(solved).toBeGreaterThan(200)
  })

  it('trusses: every state saves, reopens the same and balances', () => {
    const r = random(11)
    let solved = 0
    let t = trusses.emptyTruss()
    for (let n = 0; n < 6000; n++) {
      if (n % 150 === 0) t = n % 300 === 0 ? trusses.emptyTruss() : triangle(1)
      t = editTruss(t, r)
      const opened = openProject(trussToFile(t))
      expect(opened.ok && opened.kind === 'truss' && opened.truss, `edit ${n}`).toEqual(t)
      const result = solveTruss(t)
      if (!result.ok) continue
      solved++
      if (n % 7 === 0) explainTruss(t, result)
      const at = new Map(t.joints.map((j) => [j.name, j]))
      expectBalance(
        [
          ...result.reactions.map(({ joint, right, up }): [number, number, number] => {
            const { x, y } = at.get(joint)!
            return [right, up, x * up - y * right]
          }),
          ...t.joints.map(({ x, y, right, down }): [number, number, number] => [right, -down, -x * down - y * right]),
        ],
        `edit ${n}: ${trussToFile(t)}`,
      )
    }
    expect(solved).toBeGreaterThan(100)
  })

  it('beams: every state saves, reopens the same and balances', () => {
    const r = random(13)
    let solved = 0
    let b = beams.emptyBeam()
    for (let n = 0; n < 6000; n++) {
      if (n % 100 === 0) b = n % 200 === 0 ? beams.emptyBeam() : span(6)
      b = editBeam(b, r)
      const opened = openProject(toFile(b))
      expect(opened.ok && opened.kind === 'beam' && opened.beam, `edit ${n}`).toEqual(b)
      const result = solveBeam(b)
      if (!result.ok) continue
      solved++
      if (n % 7 === 0) explain(b, result)
      expectBalance(
        [
          ...result.reactions.map(({ x, force, moment }): [number, number, number] => [0, force, moment + x * force]),
          ...b.loads.map((load): [number, number, number] => {
            if (load.type === 'moment') return [0, 0, load.M]
            if (load.type === 'point') return [0, -load.P, -load.P * load.x]
            const total = load.w * (load.end - load.start)
            return [0, -total, (-total * (load.start + load.end)) / 2]
          }),
        ],
        `edit ${n}: ${toFile(b)}`,
      )
    }
    expect(solved).toBeGreaterThan(200)
  })
})
