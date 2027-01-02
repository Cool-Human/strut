// The arithmetic behind the frame diagrams: what to plot, which side, how big,
// where to label and what the pointer reads. Drawing is in frameDiagramDraw.ts.

import { frameValuesAt, memberPeaks, type FramePeak, type FrameSegment, type FrameSolution, type SolvedFrameBar } from '../solver'
import { evaluate } from '../solver/diagrams'
import { format } from '../solver/format'
import { forceLabel } from './trussForces'

export type Diagram = 'axial' | 'shear' | 'moment'
export type FrameView = 'loads' | Diagram | 'deflected'

export interface Vector {
  x: number
  y: number
}

/** Anything smaller is rounding, not a result. */
export const isZero = (value: number) => Math.abs(value) < 5e-7

// +1 plots positive values to the member's left, which is its upper side.
// Moment is positive with tension on the other side, and is drawn there.
const SIDE: Record<Diagram, 1 | -1> = { axial: 1, shear: 1, moment: -1 }

/** The unit way a value is plotted from its member, with y upwards. */
export function plotWay({ cos, sin }: { cos: number; sin: number }, kind: Diagram, value: number): Vector {
  const side = SIDE[kind] * (value < 0 ? -1 : 1)
  return { x: -sin * side, y: cos * side }
}

function valueOn(segment: FrameSegment, kind: Diagram, x: number, EI: number): number {
  if (kind === 'axial') return segment.N0 - segment.p * (x - segment.x0)
  const { V, M } = evaluate(segment, x, EI)
  return kind === 'shear' ? V : M
}

/** Where a value crosses zero, or moment peaks, inside a segment. */
function turningPoint({ x0, x1, N0, V0, p, w }: FrameSegment, kind: Diagram): number | null {
  const x = kind === 'axial' ? x0 + N0 / p : x0 + V0 / w
  return x > x0 && x < x1 ? x : null
}

const STEPS = 24

/** Pixels between the thin lines drawn under a force diagram. */
const ORDINATE_GAP = 10

/**
 * Where those lines stand on a member `length` long and `px` pixels on screen:
 * evenly spaced, leaving room for the pair at each of the `jumps`.
 */
export function evenPositions(length: number, px: number, jumps: number[] = []): number[] {
  // A member to a joint far off the screen must not mean millions of lines.
  const count = Math.min(Math.max(1, Math.round(px / ORDINATE_GAP)), 2000)
  return Array.from({ length: count + 1 }, (_, n) => (n === count ? length : (length * n) / count)).filter((x) =>
    jumps.every((jump) => (Math.abs(x - jump) * px) / length > 3),
  )
}

/** The values the lines under a diagram reach, including both sides of every jump. */
export function ordinates(member: SolvedFrameBar, kind: Diagram, px: number): { x: number; value: number }[] {
  const { segments, EI, length } = member
  const jumps: number[] = []
  const sides = segments.slice(1).flatMap((segment, n) => {
    const x = segment.x0
    const [before, after] = [valueOn(segments[n]!, kind, x, EI), valueOn(segment, kind, x, EI)]
    if (isZero(before - after)) return []
    jumps.push(x)
    return [{ x, value: before }, { x, value: after }]
  })
  const even = evenPositions(length, px, jumps).map((x) => ({
    x,
    value: valueOn(segments.find((segment) => x <= segment.x1) ?? segments.at(-1)!, kind, x, EI),
  }))
  return [...even, ...sides]
}

/** The outline of a diagram along a member. A jump is two points at one x. */
export function samples(member: SolvedFrameBar, kind: Diagram, steps = STEPS): { x: number; value: number }[] {
  return member.segments.flatMap((segment) => {
    const { x0, x1 } = segment
    const xs = Array.from({ length: steps + 1 }, (_, n) => (n === steps ? x1 : x0 + ((x1 - x0) * n) / steps))
    const turn = turningPoint(segment, kind)
    if (turn !== null) xs.push(turn)
    return xs.sort((a, b) => a - b).map((x) => ({ x, value: valueOn(segment, kind, x, member.EI) }))
  })
}

export interface KeyValue {
  x: number
  value: number
  /** Which way along the member its label leans: −1 to the start, +1 to the end. */
  lean: -1 | 0 | 1
}

/** The values worth writing: ends, jumps, load points and moment peaks. */
export function keyValues(member: SolvedFrameBar, kind: Diagram): KeyValue[] {
  // Ends and turning points are enough to tell what never changes.
  const all = samples(member, kind, 1)
  const first = all[0]!.value
  // A value that never changes is written once, in the middle.
  if (all.every(({ value }) => isZero(value - first))) return [{ x: member.length / 2, value: first, lean: 0 }]

  const found: KeyValue[] = []
  member.segments.forEach((segment, n) => {
    const { x0, x1 } = segment
    const start = valueOn(segment, kind, x0, member.EI)
    const before = member.segments[n - 1]
    if (!before) found.push({ x: x0, value: start, lean: 1 })
    else {
      const left = valueOn(before, kind, x0, member.EI)
      if (isZero(left - start)) found.push({ x: x0, value: start, lean: 0 })
      else found.push({ x: x0, value: left, lean: -1 }, { x: x0, value: start, lean: 1 })
    }
    const turn = kind === 'moment' ? turningPoint(segment, kind) : null
    if (turn !== null) found.push({ x: turn, value: valueOn(segment, kind, turn, member.EI), lean: 0 })
    if (n === member.segments.length - 1) found.push({ x: x1, value: valueOn(segment, kind, x1, member.EI), lean: -1 })
  })
  return found
}

/** A diagram's words: moment shows its size only, because its side says the rest. */
export function valueText(kind: Diagram, value: number, unit = false): string {
  if (kind === 'axial') return forceLabel(value, unit ? ' kN' : '')
  if (kind === 'shear') return `${format(value)}${unit ? ' kN' : ''}`
  return `${format(Math.abs(value))}${unit ? ' kN·m' : ''}`
}

/** The height in pixels given to the largest value, from the shortest member that has one. */
export const diagramHeight = (shortest: number) => Math.max(24, Math.min(60, shortest / 4))

/** The largest value of each diagram, and the shortest member that has one. */
const sized = new WeakMap<SolvedFrameBar[], Partial<Record<Diagram, { most: number; shortest: number }>>>()

function sizeOf(members: SolvedFrameBar[], kind: Diagram) {
  const known = sized.get(members) ?? {}
  sized.set(members, known)
  let found = known[kind]
  if (!found) {
    found = { most: 0, shortest: Infinity }
    for (const member of members) {
      // Ends and turning points hold the largest values.
      const size = samples(member, kind, 1).reduce((most, { value }) => Math.max(most, Math.abs(value)), 0)
      if (isZero(size)) continue
      found.most = Math.max(found.most, size)
      found.shortest = Math.min(found.shortest, member.length)
    }
    known[kind] = found
  }
  return found
}

/** Pixels per kN or kN·m, or zero if there is nothing to draw. */
export function diagramScale(members: SolvedFrameBar[], kind: Diagram, pixelsPerMetre: number): number {
  const { most, shortest } = sizeOf(members, kind)
  return most === 0 ? 0 : diagramHeight(shortest * pixelsPerMetre) / most
}

/** How far a point x along the member is from its `from` joint. */
export const fromDistance = (member: SolvedFrameBar, from: string, x: number) =>
  from === member.start ? x : member.length - x

/** The movement of a point on a member, to the right and upward, in m. */
export function movementAt(member: SolvedFrameBar, x: number): { right: number; up: number } {
  const { left, right } = frameValuesAt(member, x)
  const { u, y } = x < member.length ? right : left
  return { right: u * member.cos - y * member.sin, up: u * member.sin + y * member.cos }
}

/** Points along the moved member, close enough together to draw as a curve. */
export function movedPoints(member: SolvedFrameBar, steps = STEPS) {
  const even = Array.from({ length: steps }, (_, n) => (member.length * n) / steps)
  const xs = [...even, ...member.segments.map((s) => s.x1)].sort((a, b) => a - b)
  return xs.map((x) => ({ x, ...movementAt(member, x) }))
}

const furthest = new WeakMap<FrameSolution, number>()

export function largestMovement(solution: FrameSolution): number {
  let largest = furthest.get(solution)
  if (largest === undefined) {
    // Not Math.max(...), which runs out of stack on a large frame.
    largest = 0
    for (const member of solution.members) {
      for (const { right, up } of movedPoints(member)) largest = Math.max(largest, Math.hypot(right, up))
    }
    furthest.set(solution, largest)
  }
  return largest
}

/** Steps along a line `px` pixels long: no closer than a pixel apart. */
export const stepsFor = (px: number, most: number) => Math.min(most, Math.max(2, Math.ceil(px)))

/** "3.2 mm right, 1.1 mm down", from metres. */
export function movementText(right: number, up: number): string {
  const parts = [
    { mm: right * 1000, ways: ['right', 'left'] },
    { mm: up * 1000, ways: ['up', 'down'] },
  ]
    .filter(({ mm }) => !isZero(mm))
    .map(({ mm, ways }) => `${format(Math.abs(mm))} mm ${ways[mm > 0 ? 0 : 1]}`)
  return parts.join(', ') || '0 mm'
}

/** Ends, jumps and peaks, which the pointer catches on. */
export function catchPositions(solution: FrameSolution, index: number, view: Diagram | 'deflected', peaks: FramePeak[] = []): number[] {
  const member = solution.members[index]!
  const own = view === 'deflected' ? peaks.filter((peak) => peak.member === index) : keyValues(member, view)
  const ends = member.segments.flatMap((s) => [s.x0, s.x1])
  return [...new Set([...ends, ...own.map(({ x }) => x)])]
}

/** The position read for a pointer x m along the member, caught within 7 px. */
export function readingPosition(
  member: SolvedFrameBar,
  from: string,
  x: number,
  pixelsPerMetre: number,
  catches: number[],
): number {
  const near = [...catches].sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]
  if (near !== undefined && Math.abs(near - x) * pixelsPerMetre <= 7) return near
  const distance = Number(fromDistance(member, from, x).toFixed(2))
  const clamped = Math.min(Math.max(distance, 0), member.length)
  return from === member.start ? clamped : member.length - clamped
}

/** What the pointer reads x m along a member. */
export function readingText(member: SolvedFrameBar, from: string, view: Diagram | 'deflected', x: number): { words: string; where: string } {
  const place = `${format(fromDistance(member, from, x))} m from ${from}`
  // A member with a name of its own is named, so it can be looked up in the list.
  const where = member.name === undefined ? place : `${member.name}, ${place}`
  if (view === 'deflected') {
    const { right, up } = movementAt(member, x)
    return { words: movementText(right, up), where }
  }

  const letter = { axial: 'N', shear: 'V', moment: 'M' }[view]
  const key = { axial: 'N', shear: 'V', moment: 'M' } as const
  const { left, right } = frameValuesAt(member, x)
  // Past the ends there is no member, so only the inner side counts.
  const atStart = x <= 0
  const atEnd = x >= member.length
  const a = (atStart ? right : left)[key[view]]
  const b = (atEnd ? left : right)[key[view]]
  if (isZero(a - b)) return { words: `${letter} ${valueText(view, a, true)}`, where }

  const [before, after] = from === member.start ? [a, b] : [b, a]
  return { words: `${letter} before ${valueText(view, before, true)}, after ${valueText(view, after, true)}`, where }
}

/** The largest value of a diagram on one member, for its row in the list. */
export const memberValueText = (member: SolvedFrameBar, kind: Diagram) =>
  valueText(kind, memberPeaks(member)[({ axial: 'N', shear: 'V', moment: 'M' } as const)[kind]].value, true)

export interface LabelBox {
  x: number
  y: number
  halfWidth: number
  halfHeight: number
}

/**
 * Where a label goes, on screen: just beyond the diagram in the `out`
 * direction, leaning along the member so ends at one joint stay apart.
 */
export function labelBox(tip: Vector, out: Vector, along: Vector, lean: number, width: number, extra = 0): LabelBox {
  const reach = (way: Vector) => (Math.abs(way.x) * width) / 2 + Math.abs(way.y) * 8
  const outward = reach(out) + 3
  const sideways = lean * (reach(along) + 2 + extra)
  return {
    x: tip.x + out.x * outward + along.x * sideways,
    y: tip.y + out.y * outward + along.y * sideways,
    halfWidth: width / 2,
    halfHeight: 8,
  }
}

export const overlaps = (a: LabelBox, b: LabelBox) =>
  Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + 2 && Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight
