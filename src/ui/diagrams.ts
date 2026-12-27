import { valuesOn, type PointValues, type Solution } from '../solver'
import { COLOURS, line, text, type Context } from './draw'
import { format } from '../solver/format'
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

export const DIAGRAM_COLOURS = { shear: '#1d5fd1', moment: '#7a35c9', deflection: '#0b6b64' }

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

/** Those, and the largest deflection. */
export const keyPositions = (solution: Solution): number[] =>
  [...new Set([...forcePositions(solution), solution.extremes.deflection.x])].sort((a, b) => a - b)

export function drawDiagrams(ctx: Context, solution: Solution, layout: Layout, hover: number | null) {
  if (hover !== null) {
    const px = layout.toPx(hover)
    ctx.setLineDash([4, 4])
    line(ctx, [[px, layout.beamY + 8], [px, layout.height - 8]], COLOURS.soft, 1)
    ctx.setLineDash([])
    pill(ctx, `x = ${format(hover)} m`, px, layout.beamArea.top + layout.beamArea.height - 12, COLOURS.ink, layout)
  }
  for (const diagram of DIAGRAMS) drawDiagram(ctx, diagram, solution, layout, hover)
}

function drawDiagram(
  ctx: Context,
  diagram: Diagram,
  solution: Solution,
  layout: Layout,
  hover: number | null,
) {
  const { title, note, unit, colour, value, up, closes } = diagram
  const { toPx } = layout
  const box = diagram.area(layout)
  const at = (x: number) => {
    const { left, right } = valuesOn(solution, x)
    return { left: value(left), right: value(right) }
  }

  // Even steps for the curve, plus every key position so no peak is cut off.
  const steps = 120
  const length = solution.segments.at(-1)!.x1
  const xs = [...keyPositions(solution), ...Array.from({ length: steps }, (_, n) => (n * length) / steps)].sort((a, b) => a - b)
  const curve = xs.flatMap((x): [number, number][] => {
    const { left, right } = at(x)
    if (!closes) return [[x, left]]
    return [[x, left], [x, right]]
  })

  const heights = curve.map(([, v]) => v * up)
  const top = Math.max(0, ...heights)
  const bottom = Math.min(0, ...heights)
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
  ctx.font = '12px system-ui, sans-serif'
  const noteFits = titleEnd + 10 + ctx.measureText(note).width < layout.width - 8
  if (note && noteFits && hover === null) {
    text(ctx, note, titleEnd + 10, box.top + 14, { colour: COLOURS.soft, size: 12, align: 'left' })
  }

  const points = curve.map(([x, v]): [number, number] => [toPx(x), toY(v)])
  if (closes && !isFlat) {
    ctx.beginPath()
    points.forEach(([x, y]) => ctx.lineTo(x, y))
    ctx.closePath()
    ctx.fillStyle = `${colour}20`
    ctx.fill()
  }
  line(ctx, [[layout.left, axis], [layout.right, axis]], closes ? COLOURS.soft : COLOURS.line, 1)
  line(ctx, isFlat ? [[layout.left, axis], [layout.right, axis]] : points, colour, 2)

  if (hover === null) {
    if (isFlat) text(ctx, 'zero everywhere', layout.width / 2, axis - 12, { colour: COLOURS.soft })
    else drawLabels(ctx, diagram, solution, layout, at, toY)
    return
  }

  const { left, right } = at(hover)
  const jumps = closes && !isZero(left - right)
  for (const v of jumps ? [left, right] : [left]) {
    ctx.beginPath()
    ctx.arc(toPx(hover), toY(v), 4, 0, Math.PI * 2)
    ctx.fillStyle = colour
    ctx.fill()
  }
  const words = jumps
    ? `left ${format(left)}, right ${format(right)} ${unit}`
    : `${format(closes ? left : Math.abs(left))} ${unit}${closes || isZero(left) ? '' : left < 0 ? ' down' : ' up'}`
  pill(ctx, words, toPx(hover), box.top + 15, colour, layout, titleEnd + 8)
}

/** Writes values at key positions, largest first, skipping any that collide. */
function drawLabels(
  ctx: Context,
  diagram: Diagram,
  solution: Solution,
  layout: Layout,
  at: (x: number) => { left: number; right: number },
  toY: (v: number) => number,
) {
  const { closes, colour, up } = diagram
  const labels: { x: number; value: number; align: CanvasTextAlign }[] = []
  for (const x of closes ? forcePositions(solution) : [solution.extremes.deflection.x]) {
    const { left, right } = at(x)
    if (isZero(left - right) || !closes) labels.push({ x, value: left, align: 'center' })
    else labels.push({ x, value: left, align: 'right' }, { x, value: right, align: 'left' })
  }
  labels.sort((a, b) => Math.abs(b.value) - Math.abs(a.value))

  const used: [number, number, number, number][] = []
  for (const { x, value, align } of labels) {
    if (isZero(value)) continue
    const words = closes ? format(value) : `${format(Math.abs(value))} mm ${value < 0 ? 'down' : 'up'}`
    ctx.font = '13px system-ui, sans-serif'
    const width = ctx.measureText(words).width
    const shift = align === 'right' ? -width - 5 : align === 'left' ? 5 : -width / 2
    const from = Math.min(Math.max(layout.toPx(x) + shift, 4), layout.width - width - 4)
    const y = toY(value) + (value * up > 0 ? -10 : 11)
    const collides = used.some(([l, r, t, b]) => from < r + 4 && from + width > l - 4 && y - 8 < b && y + 8 > t)
    if (collides) continue
    used.push([from, from + width, y - 8, y + 8])
    text(ctx, words, from, y, { colour, align: 'left' })
  }
}

/** A small filled label, kept inside the canvas and right of minX. */
function pill(ctx: Context, words: string, x: number, y: number, colour: string, layout: Layout, minX = 4) {
  ctx.font = '600 13px system-ui, sans-serif'
  const width = ctx.measureText(words).width + 16
  const from = Math.min(Math.max(x - width / 2, minX), layout.width - width - 4)
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.roundRect(from, y - 11, width, 22, 11)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(words, from + 8, y + 0.5)
}
