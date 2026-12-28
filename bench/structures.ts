// Regular structures of a chosen size, for timing and for comparing solvers.
import type { Beam, Frame, FrameLoad, Truss } from '../src/solver'

/** A continuous beam with this many spans, loaded on each one. */
export function beamOf(spans: number): Beam {
  const span = 5
  return {
    length: spans * span,
    E: 200,
    I: 1e-4,
    supports: Array.from({ length: spans + 1 }, (_, n) => ({
      type: n === 0 ? ('pin' as const) : ('roller' as const),
      x: n * span,
    })),
    loads: Array.from({ length: spans }, (_, n) =>
      n % 2 === 0
        ? { type: 'udl' as const, start: n * span, end: (n + 1) * span, w: 5 + (n % 7) }
        : { type: 'point' as const, x: (n + 0.4) * span, P: 10 + (n % 5) },
    ),
  }
}

const at = (i: number, level: number, bays: number) => level * (bays + 1) + i
/** Joint names as the app gives them: A to Z, then A2 to Z2 and so on. */
const named = (n: number) => String.fromCharCode(65 + (n % 26)) + (n < 26 ? '' : Math.floor(n / 26) + 1)

/** Bays and storeys that come closest to a number of members, about as wide as tall. */
function gridFor(members: number, count: (bays: number, storeys: number) => number) {
  let best = { bays: 1, storeys: 1, off: Infinity }
  for (let bays = 1; count(bays, 1) <= members * 2; bays++) {
    const storeys = Math.max(1, Math.round((members / count(bays, 1)) * 1))
    const off = Math.abs(count(bays, storeys) - members) + Math.abs(bays - storeys)
    if (off < best.off) best = { bays, storeys, off }
  }
  return best
}

/** A rigid-jointed building frame: columns and beams, fixed at the ground. */
export function frameOf(members: number): Frame {
  const { bays, storeys } = gridFor(members, (b, s) => s * (2 * b + 1))
  const joints: Frame['joints'] = []
  const bars: Frame['members'] = []
  const loads: FrameLoad[] = []
  for (let level = 0; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) {
      joints.push({ name: named(at(i, level, bays)), x: i * 6, y: level * 3.5, support: level === 0 ? 'fixed' : null })
    }
  }
  const add = (a: number, b: number, group: string) => {
    const [from, to] = [named(a), named(b)]
    bars.push({ from, to, group, releaseFrom: false, releaseTo: false })
    return { from, to }
  }
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) add(at(i, level - 1, bays), at(i, level, bays), 'Columns')
    for (let i = 0; i < bays; i++) {
      const beam = add(at(i, level, bays), at(i + 1, level, bays), 'Beams')
      loads.push({ type: 'uniform', ...beam, right: 0, down: 10 + ((i + level) % 5) })
    }
    loads.push({ type: 'joint', joint: named(at(0, level, bays)), right: 12, down: 0, moment: 0 })
  }
  return {
    joints,
    members: bars,
    groups: [
      { name: 'Columns', E: 200, A: 0.012, I: 2e-4 },
      { name: 'Beams', E: 200, A: 0.008, I: 1.5e-4 },
    ],
    cases: [{ name: 'Case 1', loads }],
    combinations: [],
  }
}

/** A braced grid: columns, beams and one diagonal in every panel, pinned at the ground. */
export function trussOf(members: number): Truss {
  const { bays, storeys } = gridFor(members, (b, s) => s * (3 * b + 1))
  const joints: Truss['joints'] = []
  const bars: Truss['members'] = []
  for (let level = 0; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) {
      joints.push({
        name: named(at(i, level, bays)),
        x: i * 3,
        y: level * 3,
        support: level === 0 ? 'pin' : null,
        right: level > 0 && i === 0 ? 5 : 0,
        down: level > 0 ? 4 + ((i + level) % 3) : 0,
      })
    }
  }
  const add = (a: number, b: number) => bars.push({ from: named(a), to: named(b) })
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) add(at(i, level - 1, bays), at(i, level, bays))
    for (let i = 0; i < bays; i++) {
      add(at(i, level, bays), at(i + 1, level, bays))
      add(at(i, level - 1, bays), at(i + 1, level, bays))
    }
  }
  return { E: 200, A: 2000, joints, members: bars }
}

export const SIZES = [50, 500, 2000, 10000]
