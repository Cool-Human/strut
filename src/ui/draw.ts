import { nodeName, type Beam, type Load, type Result, type Support } from '../solver'
import type { Item } from './edits'
import { format } from '../solver/format'
import { isBeamCrowded, MOST_VALUES, thinner } from './crowding'
import { writeLabels, type Label } from './labels'
import { MOMENT_RADIUS, UDL_HEIGHT, udlLevel, type Layout } from './layout'
import { drawSmallSupport, tickArrows } from './zoomedDraw'

export const COLOURS = {
  ink: '#1b1f23',
  soft: '#555c63',
  line: '#c9ced3',
  paper: '#ffffff',
  load: '#b8430c',
  reaction: '#15703a',
  selected: '#1a4f8a',
}
/** The same family as the page, for words on the canvas. */
export const FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif'

export type Context = CanvasRenderingContext2D

export function text(
  ctx: Context,
  words: string,
  x: number,
  y: number,
  options: { colour?: string; size?: number; bold?: boolean; align?: CanvasTextAlign } = {},
) {
  const { colour = COLOURS.ink, size = 13, bold = false, align = 'center' } = options
  ctx.font = `${bold ? '600 ' : ''}${size}px ${FONT}`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  // A paper-coloured edge keeps words readable over lines.
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.strokeStyle = COLOURS.paper
  ctx.strokeText(words, x, y)
  // The gap above a decimal point too, where a line would read as a colon.
  const width = ctx.measureText(words).width
  const left = align === 'center' ? x - width / 2 : align === 'right' || align === 'end' ? x - width : x
  ctx.fillStyle = COLOURS.paper
  ctx.fillRect(left, y - size * 0.36, width, size * 0.72)
  ctx.fillStyle = colour
  ctx.fillText(words, x, y)
}

export function line(ctx: Context, points: [number, number][], colour: string, width = 1.5) {
  ctx.beginPath()
  points.forEach(([x, y], n) => (n === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.stroke()
}

/** Many straight lines of one colour and width, drawn as one path. */
export function lines(ctx: Context, ends: [{ x: number; y: number }, { x: number; y: number }][], colour: string, width: number) {
  ctx.beginPath()
  for (const [a, b] of ends) {
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  }
  ctx.strokeStyle = colour
  ctx.lineWidth = width
  ctx.stroke()
}

export function arrow(
  ctx: Context,
  from: { x: number; y: number },
  to: { x: number; y: number },
  colour: string,
  width = 2,
  head = 7,
) {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  /** A point behind the tip and off to one side. */
  const behind = (back: number, side: number): [number, number] => [
    to.x - dx * back - dy * side,
    to.y - dy * back + dx * side,
  ]
  line(ctx, [[from.x, from.y], behind(head, 0)], colour, width)
  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(...behind(head * 1.4, head * 0.65))
  ctx.lineTo(...behind(head * 1.4, -head * 0.65))
  ctx.closePath()
  ctx.fillStyle = colour
  ctx.fill()
}

const verticalArrow = (ctx: Context, x: number, from: number, to: number, colour: string, width: number, head: number) =>
  arrow(ctx, { x, y: from }, { x, y: to }, colour, width, head)

/** A three-quarter circle with an arrowhead. */
export function turn(ctx: Context, x: number, y: number, anticlockwise: boolean, colour: string) {
  const flip = anticlockwise ? 1 : -1
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(flip, 1)
  ctx.beginPath()
  ctx.arc(0, 0, MOMENT_RADIUS, Math.PI * 0.25, Math.PI * 1.25, true)
  ctx.strokeStyle = colour
  ctx.lineWidth = 2.5
  ctx.stroke()
  const tip = MOMENT_RADIUS * Math.SQRT1_2
  ctx.beginPath()
  ctx.moveTo(-tip - 5, -tip + 6)
  ctx.lineTo(-tip - 4, -tip - 7)
  ctx.lineTo(-tip + 7, -tip)
  ctx.closePath()
  ctx.fillStyle = colour
  ctx.fill()
  ctx.restore()
}

export function hatch(ctx: Context, x: number, y: number, halfWidth: number) {
  line(ctx, [[x - halfWidth, y], [x + halfWidth, y]], COLOURS.ink)
  for (let dx = -halfWidth + 4; dx <= halfWidth; dx += 6) {
    line(ctx, [[x + dx, y], [x + dx - 5, y + 6]], COLOURS.soft, 1)
  }
}

function drawSupport(ctx: Context, support: Support, layout: Layout, length: number) {
  const x = layout.toPx(support.x)
  const y = layout.beamY + 3
  if (support.type === 'fixed') {
    if (support.x === 0 || support.x === length) {
      const out = support.x === 0 ? -1 : 1
      line(ctx, [[x, y - 27], [x, y + 21]], COLOURS.ink, 3)
      for (let dy = -22; dy <= 18; dy += 8) line(ctx, [[x, y + dy], [x + out * 8, y + dy + 6]], COLOURS.soft, 1)
    } else {
      // Held part-way along: a clamp above and below.
      ctx.fillStyle = COLOURS.ink
      ctx.fillRect(x - 11, y - 12, 22, 5)
      ctx.fillRect(x - 11, y + 1, 22, 5)
      hatch(ctx, x, y + 14, 14)
      line(ctx, [[x, y], [x, y + 14]], COLOURS.ink, 3)
    }
    return
  }
  if (support.type === 'pin') drawPin(ctx, x, y)
  else drawRoller(ctx, x, y)
}

/** Pins and rollers are drawn below the point they hold. */
export function drawPin(ctx: Context, x: number, y: number) {
  triangle(ctx, x, y, 20)
  hatch(ctx, x, y + 21, 16)
}

export function drawRoller(ctx: Context, x: number, y: number) {
  triangle(ctx, x, y, 14)
  for (const dx of [-6, 6]) {
    ctx.beginPath()
    ctx.arc(x + dx, y + 17, 2.5, 0, Math.PI * 2)
    ctx.stroke()
  }
  hatch(ctx, x, y + 21, 16)
}

function triangle(ctx: Context, x: number, y: number, height: number) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x - 12, y + height)
  ctx.lineTo(x + 12, y + height)
  ctx.closePath()
  ctx.fillStyle = COLOURS.paper
  ctx.fill()
  ctx.strokeStyle = COLOURS.ink
  ctx.lineWidth = 2
  ctx.stroke()
}

/** Whether a label here would sit in a point load's arrow. `arrows` are sorted. */
function isCrossed(arrows: number[], x: number): boolean {
  let low = 0
  let high = arrows.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (arrows[middle]! < x - 42) low = middle + 1
    else high = middle
  }
  return low < arrows.length && arrows[low]! <= x + 42
}

function drawLoad(ctx: Context, loads: Load[], index: number, layout: Layout, colour: string, arrows: number[]) {
  const load = loads[index]!
  const { beamY, toPx } = layout
  const surface = beamY - 4
  if (load.type === 'point') {
    const x = toPx(load.x)
    const top = surface - layout.arrowHeight
    if (load.P >= 0) verticalArrow(ctx, x, top, surface, colour, 3, 9)
    else verticalArrow(ctx, x, surface, top, colour, 3, 9)
    text(ctx, `${format(Math.abs(load.P))} kN`, x, top - 10, { colour, bold: true })
  } else if (load.type === 'moment') {
    const x = toPx(load.x)
    turn(ctx, x, beamY, load.M >= 0, colour)
    text(ctx, `${format(Math.abs(load.M))} kN·m`, x, beamY + MOMENT_RADIUS + 13, { colour, bold: true })
  } else {
    const bottom = surface - udlLevel(loads, index) * layout.udlSpacing
    const top = bottom - UDL_HEIGHT
    // Cut to the canvas: a file can put the ends of a load far beyond the beam.
    const onCanvas = (x: number) => Math.min(Math.max(toPx(x), 0), layout.width)
    const from = onCanvas(load.start)
    const to = onCanvas(load.end)
    ctx.fillStyle = `${colour}14`
    ctx.fillRect(from, top, to - from, bottom - top)
    line(ctx, [[from, top], [to, top]], colour, 2)
    const count = Math.max(1, Math.round((to - from) / 26))
    for (let n = 0; n <= count; n++) {
      const x = from + ((to - from) * n) / count
      if (load.w >= 0) verticalArrow(ctx, x, top, bottom, colour, 1.3, 5)
      else verticalArrow(ctx, x, bottom, top, colour, 1.3, 5)
    }
    // Step aside if a point load's arrow would run through the label.
    const spots = [0.5, 0.25, 0.75].map((f) => from + (to - from) * f)
    text(ctx, `${format(Math.abs(load.w))} kN/m`, spots.find((x) => !isCrossed(arrows, x)) ?? spots[0]!, top - 9, { colour, bold: true })
  }
}

/** Distances between everything that has a position. */
function drawDimensions(ctx: Context, beam: Beam, layout: Layout, isCrowded: boolean) {
  const y = layout.beamArea.top + layout.beamArea.height - 12
  const marks = [
    0,
    beam.length,
    ...beam.supports.map((s) => s.x),
    ...beam.loads.flatMap((l) => (l.type === 'udl' ? [l.start, l.end] : [l.x])),
  ]
  const xs = [...new Set(marks)].sort((a, b) => a - b)
  line(ctx, [[layout.toPx(0), y], [layout.toPx(beam.length), y]], COLOURS.line, 1)
  const isFree = thinner()
  xs.forEach((x, n) => {
    const px = layout.toPx(x)
    if (isCrowded && !isFree({ x: px, y })) return
    line(ctx, [[px - 3, y + 4], [px + 3, y - 4]], COLOURS.soft, 1.5)
    const next = xs[n + 1]
    if (next === undefined) return
    const gap = layout.toPx(next) - px
    if (gap > 44) text(ctx, `${format(next - x)} m`, px + gap / 2, y, { colour: COLOURS.soft, size: 12 })
  })
}

function drawReactions(ctx: Context, result: Result | null, layout: Layout) {
  if (!result?.ok) return
  // Letters match the ones used in the working.
  result.model.nodes.forEach((node, n) => {
    const isEnd = n === 0 || n === result.model.nodes.length - 1
    const dx = isEnd ? (n === 0 ? -33 : 33) : -28
    const dy = isEnd ? 0 : 14
    text(ctx, nodeName(n), layout.toPx(node.x) + dx, layout.beamY + dy, { colour: COLOURS.soft, bold: true })
  })
  for (const reaction of result.reactions) {
    const x = layout.toPx(reaction.x)
    const label = (words: string, row: number) =>
      text(ctx, words, x, layout.beamY + 41 + row * 16, { colour: COLOURS.reaction, bold: true })
    label(`${reaction.force < -5e-7 ? '↓' : '↑'} ${format(Math.abs(reaction.force))} kN`, 0)
    if (reaction.type === 'fixed') {
      label(`${reaction.moment < -5e-7 ? '↻' : '↺'} ${format(Math.abs(reaction.moment))} kN·m`, 1)
    }
  }
}

export function drawBeam(ctx: Context, beam: Beam, result: Result | null, layout: Layout, selected: Item | null) {
  const isCrowded = isBeamCrowded(beam, layout.right - layout.left)
  drawDimensions(ctx, beam, layout, isCrowded)

  const from = layout.toPx(0)
  ctx.fillStyle = COLOURS.ink
  ctx.fillRect(from, layout.beamY - 3, layout.right - from, 6)

  if (selected?.kind === 'support') {
    ctx.fillStyle = `${COLOURS.selected}24`
    ctx.beginPath()
    ctx.roundRect(layout.toPx(beam.supports[selected.index]!.x) - 23, layout.beamY - 30, 46, 62, 2)
    ctx.fill()
  }

  if (isCrowded) return drawCrowded(ctx, beam, result, layout, selected)
  beam.supports.forEach((support) => drawSupport(ctx, support, layout, beam.length))
  // Distributed loads first, so point loads and moments stay on top.
  const order = beam.loads.map((_, n) => n).sort((a, b) => rank(beam.loads[a]!) - rank(beam.loads[b]!))
  const arrows = beam.loads.flatMap((l) => (l.type === 'point' ? [layout.toPx(l.x)] : [])).sort((a, b) => a - b)
  for (const index of order) {
    const isSelected = selected?.kind === 'load' && selected.index === index
    drawLoad(ctx, beam.loads, index, layout, isSelected ? COLOURS.selected : COLOURS.load, arrows)
  }
  drawReactions(ctx, result, layout)
}

const rank = (load: Load) => (load.type === 'udl' ? 0 : 1)

/**
 * Small marks for the supports, short arrows for the loads and the largest
 * reactions. What is selected is drawn in full.
 */
function drawCrowded(ctx: Context, beam: Beam, result: Result | null, layout: Layout, selected: Item | null) {
  const { beamY, toPx } = layout
  const isFree = thinner()
  beam.supports.forEach((support, index) => {
    const at = { x: toPx(support.x), y: beamY + 3 }
    if (selected?.kind === 'support' && selected.index === index) drawSupport(ctx, support, layout, beam.length)
    else if (isFree(at)) drawSmallSupport(ctx, support.type, at, { x: 0, y: 1 })
  })

  const ticks = tickArrows()
  const surface = beamY - 4
  beam.loads.forEach((load, index) => {
    if (selected?.kind === 'load' && selected.index === index) return
    const x = toPx(load.type === 'udl' ? (load.start + load.end) / 2 : load.x)
    // A moment has no way to push, so it is marked with a short slant.
    if (load.type === 'moment') ticks.add({ x, y: surface }, { x: -Math.SQRT1_2, y: Math.SQRT1_2 })
    else ticks.parts({ x, y: surface }, 0, load.type === 'udl' ? load.w : load.P)
  })
  ticks.draw(ctx)
  if (selected?.kind === 'load') drawLoad(ctx, beam.loads, selected.index, layout, COLOURS.selected, [])

  text(ctx, 'Zoomed out: most supports, loads and values are left out of the drawing.', 12, 14, {
    colour: COLOURS.soft,
    size: 12,
    align: 'left',
  })
  if (!result?.ok) return
  const chosen = selected?.kind === 'support' ? beam.supports[selected.index]!.x : null
  const labels = result.reactions.flatMap(({ x, force, moment, type }) => {
    const parts = [{ value: force, words: () => `${force < -5e-7 ? '↓' : '↑'} ${format(Math.abs(force))} kN` }]
    if (type === 'fixed') {
      parts.push({ value: moment, words: () => `${moment < -5e-7 ? '↻' : '↺'} ${format(Math.abs(moment))} kN·m` })
    }
    return parts.map(({ value, words }, row): Label => ({
      words,
      colour: COLOURS.reaction,
      size: x === chosen ? Infinity : Math.abs(value),
      spots: (width) => [{ x: toPx(x), y: beamY + 27 + row * 16, halfWidth: width / 2, halfHeight: 8 }],
    }))
  })
  writeLabels(ctx, { width: layout.width }, labels, [], MOST_VALUES)
}
