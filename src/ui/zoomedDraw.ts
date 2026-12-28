// The small marks that stand for joints, supports, releases and loads when a
// drawing is zoomed out.

import type { JointSupport } from '../solver'
import { thinner } from './crowding'
import { COLOURS, lines, type Context } from './draw'
import type { Point } from './trussEdits'

/** How long a load arrow is when zoomed out. */
const TICK = 14

/** Dots 3 px across, as one path. */
export function drawDots(ctx: Context, places: Iterable<Point>, colour = COLOURS.ink) {
  ctx.beginPath()
  for (const { x, y } of places) {
    ctx.moveTo(x + 1.5, y)
    ctx.arc(x, y, 1.5, 0, Math.PI * 2)
  }
  ctx.fillStyle = colour
  ctx.fill()
}

/** A support as a few lines: a triangle, one with a line under it, or a bar. */
export function drawSmallSupport(ctx: Context, support: JointSupport | 'fixed', { x, y }: Point, side: Point) {
  ctx.save()
  ctx.translate(x, y)
  // Turned so that "below" leads to the wanted side.
  ctx.rotate(Math.atan2(side.y, side.x) - Math.PI / 2)
  ctx.beginPath()
  if (support === 'fixed') {
    ctx.moveTo(-4, 2)
    ctx.lineTo(4, 2)
    ctx.lineWidth = 3
  } else {
    ctx.moveTo(0, 0)
    ctx.lineTo(-3.5, 5)
    ctx.lineTo(3.5, 5)
    ctx.closePath()
    if (support === 'roller') {
      ctx.moveTo(-4, 7.5)
      ctx.lineTo(4, 7.5)
    }
    ctx.lineWidth = 1
  }
  ctx.strokeStyle = COLOURS.ink
  ctx.stroke()
  ctx.restore()
}

/**
 * Arrows without heads or labels, one path for them all. Those pushing the same
 * way are thinned so that neighbours are at least 6 px apart.
 */
export function tickArrows() {
  const ends: [Point, Point][] = []
  const ways = new Map<string, (place: Point) => boolean>()
  return {
    /** A load at `on` pushing the unit way `push`. */
    add(on: Point, push: Point) {
      const key = `${push.x} ${push.y}`
      let isFree = ways.get(key)
      if (!isFree) ways.set(key, (isFree = thinner()))
      if (!isFree(on)) return
      ends.push([
        { x: on.x - push.x * TICK, y: on.y - push.y * TICK },
        { x: on.x - push.x * 2, y: on.y - push.y * 2 },
      ])
    },
    /** The right and down parts of a load at `on`. */
    parts(on: Point, right: number, down: number) {
      if (right !== 0) this.add(on, { x: Math.sign(right), y: 0 })
      if (down !== 0) this.add(on, { x: 0, y: Math.sign(down) })
    },
    draw: (ctx: Context) => lines(ctx, ends, COLOURS.load, 1),
  }
}
