import { valuesOn, type PointValues, type Solution } from '../solver'
import { Boxes } from './boxes'
import { MOST_VALUES } from './crowding'
import { COLOURS, FONT, line, lines, text, type Context } from './draw'
import { format } from '../solver/format'
import { evenPositions } from './frameDiagrams'
import type { Box, Layout } from './layout'

interface Diagram {
  title: string
  note: string
  unit: string
  colour: string
  area: (layout: Layout) => Box
  value: (values: PointValues) => number
  /** +1 draws positive values above the line, −1 below it. */
  up: 1 | -1
  /** Whether the curve starts and ends on the line, as forces do. */
  closes: boolean
}

/** Force diagrams are in one colour. The moved shape is ink, like the structure. */
export const DIAGRAM_COLOURS = { shear: COLOURS.selected, moment: COLOURS.selected, deflection: COLOURS.ink }
/** Added to a colour for the thin lines under a force diagram: about 45%. */
export const ORDINATE_ALPHA = '73'

const DIAGRAMS: Diagram[] = [
  {
    title: 'Shear force',
    note: '',
    unit: 'kN',
    colour: DIAGRAM_COLOURS.shear,
    area: (layout) => layout.shear,
    value: (values) => values.V,
    up: 1,
    closes: true,
  },
  {
    title: 'Bending moment',
    note: 'drawn on the tension side: sagging (+) below, hogging (−) above',
    unit: 'kN·m',
    colour: DIAGRAM_COLOURS.moment,
    area: (layout) => layout.moment,
    value: (values) => values.M,
    up: -1,
    closes: true,
  },
  {
    title: 'Deflected shape',
    note: 'exaggerated',
    unit: 'mm',
    colour: DIAGRAM_COLOURS.deflection,
    area: (layout) => layout.deflection,
    value: (values) => values.y * 1000,
    up: 1,
    closes: false,
  },
]

/** Anything smaller is rounding, not a result. */
const isZero = (value: number) => Math.abs(value) < 5e-7

/** Where shear and moment have values worth reading: jumps, load ends and peaks. */
function forcePositions(solution: Solution): number[] {
  // Moment peaks inside a segment where shear passes through zero.
  const peaks = solution.segments.flatMap(({ x0, x1, V0, w }) => {
    const x = x0 + V0 / w
    return x > x0 && x < x1 ? [x] : []
  })
  const ends = solution.segments.flatMap((s) => [s.x0, s.x1])
  return [...new Set([...ends, ...peaks])].sort((a, b) => a - b)
}

const positions = new WeakMap<Solution, number[]>()

/** Those, and the largest deflection. */
export function keyPositions(solution: Solution): number[] {
  // Asked for on every pointer move, so kept with its solution.
  let found = positions.get(solution)
  if (!found) {
    found = [...new Set([...forcePositions(solution), solution.extremes.deflection.x])].sort((a, b) => a - b)
    positions.set(solution, found)
  }
  return found
}

/** Where a diagram was drawn, for reading values off it. */
export interface Plot {
  diagram: Diagram
  top: number
  toY: (value: number) => number
  titleEnd: number
}

function valuesFor({ value }: Diagram, solution: Solution) {
  return (x: number) => {
    const { left, right } = valuesOn(solution, x)
    return { left: value(left), right: value(right) }
  }
}

/**
 * Draws the three diagrams. Their notes and values go on `labels`. A crowded
 * beam gets only the largest values.
 */
export function drawDiagrams(ctx: Context, labels: Context, solution: Solution, layout: Layout, isCrowded = false): Plot[] {
  const most = isCrowded ? MOST_VALUES : Infinity
  return DIAGRAMS.map((diagram) => drawDiagram(ctx, labels, diagram, solution, layout, most))
}

function drawDiagram(
  ctx: Context,
  labels: Context,
  diagram: Diagram,
  solution: Solution,
  layout: Layout,
  most: number,
): Plot {
  const { title, note, unit, colour, up, closes } = diagram
  const { toPx } = layout
  const box = diagram.area(layout)
  const at = valuesFor(diagram, solution)

  // Even steps for the curve, plus every key position so no peak is cut off.
  const steps = 120
  const length = solution.segments.at(-1)!.x1
  const xs = [...keyPositions(solution), ...Array.from({ length: steps }, (_, n) => (n * length) / steps)].sort((a, b) => a - b)
  const curve = xs.flatMap((x): [number, number][] => {
    const { left, right } = at(x)
    if (!closes) return [[x, left]]
    return [[x, left], [x, right]]
  })

  // Not Math.max(...), which runs out of stack on a very long beam.
  const top = curve.reduce((most, [, v]) => Math.max(most, v * up), 0)
  const bottom = curve.reduce((least, [, v]) => Math.min(least, v * up), 0)
  const isFlat = isZero(top) && isZero(bottom)
  // Leave room above for the title and all round for labels.
  const plotTop = box.top + 42
  const plotHeight = box.height - 42 - 18
  const scale = isFlat ? 0 : plotHeight / (top - bottom)
  const axis = isFlat ? plotTop + plotHeight / 2 : plotTop + top * scale
  const toY = (v: number) => axis - v * up * scale

  line(ctx, [[0, box.top], [layout.width, box.top]], COLOURS.line, 1)
  text(ctx, `${title} (${unit})`, 12, box.top + 14, { colour, bold: true, align: 'left' })
  const titleEnd = 12 + ctx.measureText(`${title} (${unit})`).width
  ctx.font = `12px ${FONT}`
  const noteFits = titleEnd + 10 + ctx.measureText(note).width < layout.width - 8

  const plotted = curve.map(([x, v]): [number, number] => [toPx(x), toY(v)])
  // Far more points than pixels, as on a beam with thousands of spans.
  const isDense = plotted.length > 4 * layout.width
  if (closes && !isFlat && !isDense) {
    if (most === Infinity) drawOrdinates(ctx, solution, layout, at, toY, axis, colour)
    else {
      // A crowded beam gets a fill, which is far cheaper.
      ctx.beginPath()
      plotted.forEach(([x, y]) => ctx.lineTo(x, y))
      ctx.closePath()
      ctx.fillStyle = `${colour}20`
      ctx.fill()
    }
  }
  line(ctx, [[layout.left, axis], [layout.right, axis]], closes ? COLOURS.soft : COLOURS.line, 1)
  if (isDense && !isFlat) drawColumns(ctx, plotted, colour, closes ? axis : null)
  else line(ctx, isFlat ? [[layout.left, axis], [layout.right, axis]] : plotted, colour, 1.5)

  if (note && noteFits) text(labels, note, titleEnd + 10, box.top + 14, { colour: COLOURS.soft, size: 12, align: 'left' })
  if (isFlat) text(labels, 'zero everywhere', layout.width / 2, axis - 12, { colour: COLOURS.soft })
  else drawLabels(labels, diagram, solution, layout, at, toY, most)
  return { diagram, top: box.top, toY, titleEnd }
}

/** Thin lines from the axis to the curve, as such diagrams are drawn by hand. */
function drawOrdinates(
  ctx: Context,
  solution: Solution,
  layout: Layout,
  at: (x: number) => { left: number; right: number },
  toY: (value: number) => number,
  axis: number,
  colour: string,
) {
  const length = solution.segments.at(-1)!.x1
  const sides = forcePositions(solution).flatMap((x) => {
    const { left, right } = at(x)
    return isZero(left - right) ? [] : [{ x, value: left }, { x, value: right }]
  })
  const jumps = sides.map(({ x }) => x)
  const even = evenPositions(length, layout.right - layout.left, jumps).map((x) => {
    // At the far end there is nothing to the right.
    const { left, right } = at(x)
    return { x, value: x === length ? left : right }
  })
  const ends = [...even, ...sides].map(({ x, value }): [{ x: number; y: number }, { x: number; y: number }] => {
    const px = layout.toPx(x)
    return [{ x: px, y: axis }, { x: px, y: toY(value) }]
  })
  lines(ctx, ends, `${colour}${ORDINATE_ALPHA}`, 0.75)
}

/**
 * A curve with many points to each pixel fills the space between its highest
 * and lowest in every column. One bar a column looks the same and is far
 * quicker to draw than a line that goes up and down thousands of times.
 */
function drawColumns(ctx: Context, points: [number, number][], colour: string, axis: number | null) {
  const columns = thinned(points)
  for (let start = 0, end = 0; start < columns.length; start = end) {
    const column = Math.floor(columns[start]![0])
    let [high, low] = [columns[start]![1], columns[start]![1]]
    for (end = start; end < columns.length && Math.floor(columns[end]![0]) === column; end++) {
      high = Math.min(high, columns[end]![1])
      low = Math.max(low, columns[end]![1])
    }
    // The shading runs from the curve to the line, as for any other diagram.
    if (axis !== null) {
      ctx.fillStyle = `${colour}20`
      ctx.fillRect(column, Math.min(high, axis), 1, Math.max(low, axis) - Math.min(high, axis))
    }
    ctx.fillStyle = colour
    ctx.fillRect(column, high - 1, 1, low - high + 2)
  }
}

/**
 * Keeps the first, highest, lowest and last point in each pixel column, which
 * looks the same and is far quicker to draw.
 */
export function thinned(points: [number, number][]): [number, number][] {
  const kept: [number, number][] = []
  for (let start = 0, end = 0; start < points.length; start = end) {
    const column = Math.floor(points[start]![0])
    let [high, low] = [start, start]
    for (end = start; end < points.length && Math.floor(points[end]![0]) === column; end++) {
      if (points[end]![1] < points[high]![1]) high = end
      if (points[end]![1] > points[low]![1]) low = end
    }
    for (const n of [...new Set([start, high, low, end - 1])].sort((a, b) => a - b)) kept.push(points[n]!)
  }
  return kept
}

/** The line down the page at the position being read. It goes under the diagrams. */
export function drawHoverLine(ctx: Context, layout: Layout, hover: number) {
  const px = layout.toPx(hover)
  ctx.setLineDash([4, 4])
  line(ctx, [[px, layout.beamY + 8], [px, layout.height - 8]], COLOURS.soft, 1)
  ctx.setLineDash([])
  pill(ctx, `x = ${format(hover)} m`, px, layout.beamArea.top + layout.beamArea.height - 12, COLOURS.ink, layout)
}

/** The values at the position being read, over the diagrams. */
export function drawHoverValues(ctx: Context, plots: Plot[], solution: Solution, layout: Layout, hover: number) {
  for (const { diagram, top, toY, titleEnd } of plots) {
    const { unit, colour, closes } = diagram
    const { left, right } = valuesFor(diagram, solution)(hover)
    const jumps = closes && !isZero(left - right)
    for (const v of jumps ? [left, right] : [left]) {
      ctx.beginPath()
      ctx.arc(layout.toPx(hover), toY(v), 4, 0, Math.PI * 2)
      ctx.fillStyle = colour
      ctx.fill()
    }
    const words = jumps
      ? `left ${format(left)}, right ${format(right)} ${unit}`
      : `${format(closes ? left : Math.abs(left))} ${unit}${closes || isZero(left) ? '' : left < 0 ? ' down' : ' up'}`
    pill(ctx, words, layout.toPx(hover), top + 15, colour, layout, titleEnd + 8)
  }
}

/** Writes values at key positions, largest first, skipping any that collide. */
function drawLabels(
  ctx: Context,
  diagram: Diagram,
  solution: Solution,
  layout: Layout,
  at: (x: number) => { left: number; right: number },
  toY: (v: number) => number,
  most: number,
) {
  const { closes, colour, up } = diagram
  const labels: { x: number; value: number; align: CanvasTextAlign }[] = []
  for (const x of closes ? forcePositions(solution) : [solution.extremes.deflection.x]) {
    const { left, right } = at(x)
    if (isZero(left - right) || !closes) labels.push({ x, value: left, align: 'center' })
    else labels.push({ x, value: left, align: 'right' }, { x, value: right, align: 'left' })
  }
  labels.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))

  const used = new Boxes<[number, number, number, number]>(64, 16)
  let written = 0
  for (const { x, value, align } of labels) {
    if (written >= most) break
    if (isZero(value)) continue
    const words = closes ? format(value) : `${format(Math.abs(value))} mm ${value < 0 ? 'down' : 'up'}`
    ctx.font = `13px ${FONT}`
    const width = ctx.measureText(words).width
    const shift = align === 'right' ? -width - 5 : align === 'left' ? 5 : -width / 2
    const from = Math.min(Math.max(layout.toPx(x) + shift, 4), layout.width - width - 4)
    const y = toY(value) + (value * up > 0 ? -10 : 11)
    const collides = used.some(
      from - 4,
      from + width + 4,
      y - 8,
      y + 8,
      ([l, r, t, b]) => from < r + 4 && from + width > l - 4 && y - 8 < b && y + 8 > t,
    )
    if (collides) continue
    used.add([from, from + width, y - 8, y + 8], from, from + width, y - 8, y + 8)
    written++
    text(ctx, words, from, y, { colour, align: 'left' })
  }
}

/** A small filled label, kept inside the canvas and right of minX. */
function pill(ctx: Context, words: string, x: number, y: number, colour: string, layout: Layout, minX = 4) {
  ctx.font = `600 13px ${FONT}`
  const width = ctx.measureText(words).width + 16
  const from = Math.min(Math.max(x - width / 2, minX), layout.width - width - 4)
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.roundRect(from, y - 11, width, 22, 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(words, from + 8, y + 0.5)
}
