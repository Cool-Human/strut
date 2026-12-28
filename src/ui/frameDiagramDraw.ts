// Draws one result over the frame: a force or moment diagram, or the moved shape.

import { findFramePeaks, type Frame, type FrameSolution, type SolvedFrameBar } from '../solver'
import { format } from '../solver/format'
import { Boxes } from './boxes'
import { inFull, MOST_VALUES } from './crowding'
import { DIAGRAM_COLOURS, ORDINATE_ALPHA } from './diagrams'
import { COLOURS, FONT, line, lines, text, type Context } from './draw'
import {
  catchPositions,
  diagramScale,
  isZero,
  keyValues,
  labelBox,
  largestMovement,
  movedPoints,
  movementAt,
  ordinates,
  plotWay,
  readingPosition,
  readingText,
  samples,
  stepsFor,
  valueText,
  type Diagram,
  type LabelBox,
  type Vector,
} from './frameDiagrams'
import { drawAllReleases, drawSupports } from './frameDraw'
import { writeLabels, type Label } from './labels'
import { CROWDED, directionsByJoint, drawGrid, drawJoint, JOINT_RADIUS } from './trussDraw'
import type { Part, Point } from './trussEdits'
import { FORCE_COLOURS, forceKind, roundScale } from './trussForces'
import { isZoomedOut, byName, type View } from './trussView'
import { drawDots } from './zoomedDraw'

export interface ResultDrawing {
  frame: Frame
  solution: FrameSolution
  show: Diagram | 'deflected'
  view: View
  selected: Part | null
}

const ORIGINAL = '#a9b0b7'

export function drawFrameResult(ctx: Context, { frame, solution, show, view, selected }: ResultDrawing) {
  drawGrid(ctx, view)
  const at = new Map(frame.joints.map((joint) => [joint.name, view.toPx(joint)]))
  const isMoved = show === 'deflected'

  const isZoomed = isZoomedOut(frame, view.scale)
  const full = inFull(selected)
  const isSelectedMember = (from: string, to: string) =>
    selected?.kind === 'member' && selected.from === from && selected.to === to
  /** The member of the solution that is selected, which is in the frame's order. */
  const chosen = frame.members.findIndex(({ from, to }) => isSelectedMember(from, to))

  drawSupports(ctx, frame, at, directionsByJoint(frame, at), isZoomed ? full : null)
  for (const { from, to } of frame.members) {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const isSelected = selected?.kind === 'member' && selected.from === from && selected.to === to
    if (isSelected) line(ctx, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
  }
  if (show !== 'deflected') drawAreas(ctx, solution, show, view, at, isZoomed, chosen)
  const colour = isMoved ? ORIGINAL : COLOURS.ink
  const ends: [Point, Point][] = []
  for (const bar of frame.members) {
    const [a, b] = [at.get(bar.from)!, at.get(bar.to)!]
    if (isZoomed && isSelectedMember(bar.from, bar.to)) line(ctx, [[a.x, a.y], [b.x, b.y]], colour, 2)
    else if (isZoomed || frame.members.length > CROWDED) ends.push([a, b])
    else line(ctx, [[a.x, a.y], [b.x, b.y]], colour, 2)
  }
  lines(ctx, ends, colour, isZoomed ? 1 : 2)
  drawAllReleases(ctx, frame, at, selected, isZoomed)
  const factor = isMoved ? roundScale(largestMovement(solution), view.scale) : 1
  if (isMoved) drawMoved(ctx, solution, view, at, factor, isZoomed, chosen)
  if (isZoomed) drawDots(ctx, frame.joints.flatMap(({ name }) => (full.has(name) ? [] : [at.get(name)!])))
  for (const joint of frame.joints) {
    if (isZoomed && !full.has(joint.name)) continue
    const isSelected = selected?.kind === 'joint' && selected.name === joint.name
    drawJoint(ctx, joint, at.get(joint.name)!, isSelected)
  }
  // What labels keep off: the joint circles that are drawn.
  const joints = [...at].flatMap(([name, { x, y }]) =>
    isZoomed && !full.has(name) ? [] : [{ x, y, halfWidth: JOINT_RADIUS, halfHeight: JOINT_RADIUS }],
  )
  if (show === 'deflected') drawMovedLabels(ctx, solution, view, at, factor, joints)
  else drawValueLabels(ctx, solution, show, view, at, joints, isZoomed, chosen)
}

/** A member on screen: the point x m along it, and the way it runs. */
function onScreen(member: SolvedFrameBar, view: View, at: Map<string, Point>) {
  const start = at.get(member.start)!
  return fromStart(member, view, start)
}

function fromStart(member: SolvedFrameBar, view: View, start: Point) {
  const along = { x: member.cos, y: -member.sin }
  const point = (x: number): Point => ({ x: start.x + along.x * x * view.scale, y: start.y + along.y * x * view.scale })
  return { along, point }
}

/** Screen y runs downwards. */
const flip = ({ x, y }: Vector): Vector => ({ x, y: -y })

const colourOf = (kind: Diagram, value: number) =>
  kind === 'axial' ? FORCE_COLOURS[forceKind(value)] : DIAGRAM_COLOURS[kind]

function drawAreas(
  ctx: Context,
  solution: FrameSolution,
  kind: Diagram,
  view: View,
  at: Map<string, Point>,
  isZoomed: boolean,
  chosen: number,
) {
  const scale = diagramScale(solution.members, kind, view.scale)
  /** Zoomed out, the outlines of one colour are drawn together. */
  const together = new Map<string, [number, number][][]>()
  /** The thin lines of the whole diagram, one path for each colour. */
  const thin = new Map<string, [Point, Point][]>()
  const outlines: { colour: string; closed: [number, number][] }[] = []
  for (const [index, member] of solution.members.entries()) {
    const { point } = onScreen(member, view, at)
    const tipOf = (x: number, value: number): Point => {
      const base = point(x)
      const way = flip(plotWay(member, kind, value))
      const size = Math.abs(value) * scale
      return { x: base.x + way.x * size, y: base.y + way.y * size }
    }
    const isPlain = isZoomed && index !== chosen
    if (!isPlain) {
      for (const { x, value } of ordinates(member, kind, member.length * view.scale)) {
        if (isZero(value)) continue
        const colour = colourOf(kind, value)
        const ends: [Point, Point] = [point(x), tipOf(x, value)]
        const same = thin.get(colour)
        if (same) same.push(ends)
        else thin.set(colour, [ends])
      }
    }
    // Tension and compression on one member take different colours.
    const runs: { x: number; value: number }[][] = [[]]
    for (const sample of samples(member, kind, stepsFor(member.length * view.scale, 24))) {
      const run = runs.at(-1)!
      const last = run.at(-1)
      if (kind === 'axial' && last && last.value * sample.value < 0) runs.push([sample])
      else run.push(sample)
    }
    for (const run of runs) {
      if (run.every(({ value }) => isZero(value))) continue
      const colour = colourOf(kind, run.reduce((sum, { value }) => sum + value, 0))
      const outline = run.map(({ x, value }): [number, number] => {
        const tip = tipOf(x, value)
        return [tip.x, tip.y]
      })
      const foot = (x: number): [number, number] => [point(x).x, point(x).y]
      const closed = [foot(run[0]!.x), ...outline, foot(run.at(-1)!.x)]
      if (!isPlain) {
        outlines.push({ colour, closed })
        continue
      }
      const same = together.get(colour)
      if (same) same.push(closed)
      else together.set(colour, [closed])
    }
  }
  // Every outline goes over every thin line.
  for (const [colour, ends] of thin) lines(ctx, ends, `${colour}${ORDINATE_ALPHA}`, 0.75)
  for (const { colour, closed } of outlines) line(ctx, closed, colour, 1.5)
  for (const [colour, outlines] of together) {
    ctx.beginPath()
    for (const outline of outlines) {
      outline.forEach(([x, y], n) => (n === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    }
    ctx.fillStyle = `${colour}20`
    ctx.fill()
    ctx.strokeStyle = colour
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

function drawValueLabels(
  ctx: Context,
  solution: FrameSolution,
  kind: Diagram,
  view: View,
  at: Map<string, Point>,
  used: LabelBox[],
  isZoomed: boolean,
  chosen: number,
) {
  const scale = diagramScale(solution.members, kind, view.scale)
  const labels = solution.members.flatMap((member, index) => {
    const { along, point } = onScreen(member, view, at)
    return keyValues(member, kind).flatMap(({ x, value, lean }): Label[] => {
      if (isZero(value)) return []
      const base = point(x)
      const out = flip(plotWay(member, kind, value))
      const size = Math.abs(value) * scale
      const tip = { x: base.x + out.x * size, y: base.y + out.y * size }
      // A peak or middle value may step either way, an end only inwards.
      // Far enough for a middle value to clear the one on a facing member.
      const tries: [number, number][] = lean
        ? [[lean, 0], [lean, 14], [lean, 30]]
        : [[0, 0], [1, 0], [-1, 0], [1, 14], [-1, 14]]
      return [{
        words: () => valueText(kind, value),
        colour: colourOf(kind, value),
        size: isZoomed && index === chosen ? Infinity : Math.abs(value),
        spots: (width) => tries.map(([way, extra]) => labelBox(tip, out, along, way, width, extra)),
      }]
    })
  })
  writeLabels(ctx, view, labels, used, isZoomed ? MOST_VALUES : Infinity)
}

/** A point x m along a member after it has moved, `factor` times as far. */
function movedTo(member: SolvedFrameBar, view: View, at: Map<string, Point>, x: number, factor: number): Point {
  const base = onScreen(member, view, at).point(x)
  const { right, up } = movementAt(member, x)
  return { x: base.x + right * factor * view.scale, y: base.y - up * factor * view.scale }
}

function drawMoved(
  ctx: Context,
  solution: FrameSolution,
  view: View,
  at: Map<string, Point>,
  factor: number,
  isZoomed: boolean,
  chosen: number,
) {
  /** Zoomed out, the curves are one path and the hinges dots. */
  const together: [number, number][][] = []
  const hinges: Point[] = []
  for (const [index, member] of solution.members.entries()) {
    const isPlain = isZoomed && index !== chosen
    const curve = movedPoints(member, stepsFor(member.length * view.scale, 24)).map(({ x }): [number, number] => {
      const { x: px, y: py } = movedTo(member, view, at, x, factor)
      return [px, py]
    })
    if (isPlain) together.push(curve)
    else line(ctx, curve, DIAGRAM_COLOURS.deflection, 2)
    // Hinges are marked on the moved shape too, where the kink is.
    const from = isPlain ? member.length / 4 : 21 / view.scale
    const ends = [member.releaseStart ? [from] : [], member.releaseEnd ? [member.length - from] : []].flat()
    for (const x of ends) {
      if (x < 0 || x > member.length) continue
      const { x: px, y: py } = movedTo(member, view, at, x, factor)
      if (isPlain) {
        hinges.push({ x: px, y: py })
        continue
      }
      ctx.beginPath()
      ctx.arc(px, py, 3.5, 0, Math.PI * 2)
      ctx.fillStyle = COLOURS.paper
      ctx.fill()
      ctx.strokeStyle = DIAGRAM_COLOURS.deflection
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
  if (!isZoomed) return
  ctx.beginPath()
  for (const curve of together) {
    curve.forEach(([x, y], n) => (n === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  }
  ctx.strokeStyle = DIAGRAM_COLOURS.deflection
  ctx.lineWidth = 1
  ctx.stroke()
  drawDots(ctx, hinges, DIAGRAM_COLOURS.deflection)
}

/** The largest sideways and vertical movement, written where they happen. */
function drawMovedLabels(
  ctx: Context,
  solution: FrameSolution,
  view: View,
  at: Map<string, Point>,
  factor: number,
  used: LabelBox[],
) {
  const { sideways, vertical } = findFramePeaks(solution)
  // Points along the members, before and after moving, for labels to keep off.
  const drawn = new Boxes<Point>(32, 16)
  for (const member of solution.members) {
    const { point } = onScreen(member, view, at)
    const steps = stepsFor(member.length * view.scale, 40)
    for (let n = 0; n <= steps; n++) {
      const x = (member.length * n) / steps
      for (const p of [point(x), movedTo(member, view, at, x, factor)]) drawn.add(p, p.x, p.x, p.y, p.y)
    }
  }
  const isClear = ({ x, y, halfWidth, halfHeight }: LabelBox) =>
    !drawn.some(x - halfWidth, x + halfWidth, y - halfHeight + 1, y + halfHeight - 1, (p) =>
      !(Math.abs(p.x - x) > halfWidth || Math.abs(p.y - y) > halfHeight - 1),
    )
  const labels = [
    { peak: sideways, ways: ['right', 'left'], out: (value: number): Vector => ({ x: Math.sign(value), y: 0 }) },
    { peak: vertical, ways: ['up', 'down'], out: (value: number): Vector => ({ x: 0, y: -Math.sign(value) }) },
  ].flatMap(({ peak, ways, out }): Label[] => {
    if (!peak) return []
    const member = solution.members[peak.member]!
    const tip = movedTo(member, view, at, peak.x, factor)
    ctx.beginPath()
    ctx.arc(tip.x, tip.y, 3.5, 0, Math.PI * 2)
    ctx.fillStyle = DIAGRAM_COLOURS.deflection
    ctx.fill()
    const way = out(peak.value)
    // Level with the point, or clear of the joint if the point is one.
    const clear = { x: tip.x + way.x * JOINT_RADIUS, y: tip.y + way.y * JOINT_RADIUS }
    const aside = { x: way.y === 0 ? 0 : 1, y: way.y === 0 ? 1 : 0 }
    return [{
      words: () => `${format(Math.abs(peak.value * 1000))} mm ${ways[peak.value > 0 ? 0 : 1]}`,
      colour: DIAGRAM_COLOURS.deflection,
      size: Math.abs(peak.value),
      spots: (width) => {
        const all = [0, 18].flatMap((further) => {
          const from = { x: clear.x + way.x * further, y: clear.y + way.y * further }
          return [0, 1, -1].flatMap((side) => [0, 16, 32].map((extra) => labelBox(from, way, aside, side, width, extra)))
        })
        // A spot on a line is still better than no label.
        return [...all.filter(isClear), ...all]
      },
    }]
  })
  writeLabels(ctx, view, labels, used)
}

/** The value under the pointer, with a dot on the member it belongs to. */
export function drawReading(
  ctx: Context,
  { frame, solution, show, view, pointer }: Omit<ResultDrawing, 'selected'> & { pointer: Point },
) {
  const joints = byName(frame.joints)
  let nearest: { member: SolvedFrameBar; index: number; x: number; gap: number } | null = null
  for (const [index, member] of solution.members.entries()) {
    const { along, point } = fromStart(member, view, view.toPx(joints.get(member.start)!))
    const start = point(0)
    const run = (pointer.x - start.x) * along.x + (pointer.y - start.y) * along.y
    const x = Math.min(Math.max(run / view.scale, 0), member.length)
    const gap = Math.hypot(point(x).x - pointer.x, point(x).y - pointer.y)
    if (!nearest || gap < nearest.gap) nearest = { member, index, x, gap }
  }
  if (!nearest || nearest.gap > 14) return

  const { member, index } = nearest
  const from = frame.members[index]!.from
  const { sideways, vertical } = show === 'deflected' ? findFramePeaks(solution) : { sideways: null, vertical: null }
  const peaks = [sideways, vertical].flatMap((peak) => (peak ? [peak] : []))
  const x = readingPosition(member, from, nearest.x, view.scale, catchPositions(solution, index, show, peaks))
  const { words, where } = readingText(member, from, show, x)

  const dot = fromStart(member, view, view.toPx(joints.get(member.start)!)).point(x)
  ctx.beginPath()
  ctx.arc(dot.x, dot.y, 4.5, 0, Math.PI * 2)
  ctx.fillStyle = COLOURS.ink
  ctx.fill()

  ctx.font = `600 14px ${FONT}`
  const width = Math.max(ctx.measureText(words).width, ctx.measureText(where).width) + 20
  const height = 42
  const left = pointer.x + 16 + width > view.width - 4 ? pointer.x - 16 - width : pointer.x + 16
  const box = {
    x: Math.min(Math.max(left, 4), view.width - width - 4),
    y: Math.min(Math.max(pointer.y - height - 10, 4), view.height - height - 4),
  }
  ctx.beginPath()
  ctx.roundRect(box.x, box.y, width, height, 2)
  ctx.fillStyle = COLOURS.paper
  ctx.fill()
  ctx.strokeStyle = COLOURS.ink
  ctx.lineWidth = 1
  ctx.stroke()
  text(ctx, words, box.x + 10, box.y + 14, { size: 14, bold: true, align: 'left' })
  text(ctx, where, box.x + 10, box.y + 31, { size: 12, colour: COLOURS.soft, align: 'left' })
}
