import type { Frame, FrameBar, FrameJoint, FrameLoad, FrameReaction, FrameResult } from '../solver'
import { format } from '../solver/format'
import { arrow, COLOURS, hatch, line, lines, text, turn, type Context } from './draw'
import type { Part, Point } from './trussEdits'
import {
  ARROW,
  CROWDED,
  directionsByJoint,
  drawGrid,
  drawJoint,
  drawJointArrows,
  drawJointSupport,
  hangs,
  JOINT_RADIUS,
  towards,
} from './trussDraw'
import { byName, type View } from './trussView'

/** Room above the top joints for their loads, clear of the hint. */
export const HEADROOM = 155
const RELEASE_AT = 21
const UNIFORM_LENGTH = 24
/** How far a load that runs along its member is set to one side. */
const ASIDE = 10

export interface FrameDrawing {
  frame: Frame
  /** The loads on screen: factored ones for a combination. */
  loads: FrameLoad[]
  /** Null while it is being worked out. */
  result: FrameResult | null
  view: View
  selected: Part | null
  /** The joint a member is being drawn from. */
  from: string | null
}

/** `under` and `over` are as for a truss. */
export function drawFrame(under: Context, over: Context, { frame, loads, result, view, selected, from }: FrameDrawing) {
  drawGrid(under, view)
  const at = new Map(frame.joints.map((joint) => [joint.name, view.toPx(joint)]))
  const ways = directionsByJoint(frame, at)
  /** Ways out of each joint that are used by its members and support. */
  const taken = new Map(
    frame.joints.map((joint) => {
      const own = ways.get(joint.name)!
      if (!joint.support) return [joint.name, own]
      const support = joint.support === 'fixed' ? fixedSide(own) : { x: 0, y: hangs(own) ? -1 : 1 }
      return [joint.name, [...own, support]]
    }),
  )

  drawSupports(under, frame, at, ways)
  const ends: [Point, Point][] = []
  for (const bar of frame.members) {
    const [a, b] = [at.get(bar.from)!, at.get(bar.to)!]
    const isSelected = selected?.kind === 'member' && selected.from === bar.from && selected.to === bar.to
    if (isSelected) line(under, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
    if (frame.members.length > CROWDED) ends.push([a, b])
    else line(under, [[a.x, a.y], [b.x, b.y]], COLOURS.ink, 4)
  }
  lines(under, ends, COLOURS.ink, 4)
  for (const bar of frame.members) drawReleases(under, bar, at)

  // Uniform loads first, so point loads and moments stay on top.
  const points = loads.filter((load) => load.type === 'point')
  const pointsOn = new Map<string, number[]>()
  for (const point of points) {
    const key = `${point.from} ${point.to}`
    const on = pointsOn.get(key)
    if (on) on.push(point.at)
    else pointsOn.set(key, [point.at])
  }
  for (const load of loads) {
    if (load.type !== 'uniform') continue
    const [a, b] = [at.get(load.from)!, at.get(load.to)!]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const pointsAt = (pointsOn.get(`${load.from} ${load.to}`) ?? []).map((along) => (along * view.scale) / length)
    drawParts(load, (size, way) => drawUniform(over, a, b, size, way, pointsAt))
  }
  for (const load of points) {
    const [a, b] = [at.get(load.from)!, at.get(load.to)!]
    const share = (load.at * view.scale) / Math.hypot(b.x - a.x, b.y - a.y)
    const tip = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }
    drawParts(load, (size, way) => drawPoint(over, a, b, tip, size, way))
  }
  for (const load of loads) {
    if (load.type !== 'joint') continue
    const centre = at.get(load.joint)!
    const used = taken.get(load.joint)!
    drawJointArrows(over, centre, used, load.right, load.down)
    if (load.moment !== 0) drawMoment(over, centre, used, load.moment)
  }

  if (result?.ok) {
    const joints = byName(frame.joints)
    for (const reaction of result.reactions) {
      drawReaction(over, joints.get(reaction.joint)!, reaction, at.get(reaction.joint)!, ways.get(reaction.joint)!)
    }
  }
  for (const joint of frame.joints) {
    const isSelected = selected?.kind === 'joint' && selected.name === joint.name
    drawJoint(over, joint, at.get(joint.name)!, isSelected || from === joint.name)
  }
}

export function drawSupports(ctx: Context, frame: Frame, at: Map<string, Point>, ways: Map<string, Point[]>) {
  for (const joint of frame.joints) {
    const centre = at.get(joint.name)!
    if (joint.support === 'fixed') drawFixed(ctx, centre, fixedSide(ways.get(joint.name)!))
    else drawJointSupport(ctx, { support: joint.support }, centre, hangs(ways.get(joint.name)!))
  }
}

/** The right and down parts of a load are drawn separately. */
function drawParts({ right, down }: { right: number; down: number }, draw: (size: number, way: Point) => void) {
  if (right !== 0) draw(right, { x: 1, y: 0 })
  if (down !== 0) draw(down, { x: 0, y: 1 })
}

/** A unit vector square to a member on screen: upwards, or left if it is vertical. */
function square(a: Point, b: Point): Point {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  const isDown = normal.y > 1e-6 || (Math.abs(normal.y) <= 1e-6 && normal.x > 0)
  return isDown ? { x: -normal.x, y: -normal.y } : normal
}

const shift = (p: Point, way: Point, by: number): Point => ({ x: p.x + way.x * by, y: p.y + way.y * by })

/** Whether a load pushing this way runs along the member. */
const isAlong = (a: Point, b: Point, way: Point) => Math.abs(square(a, b).x * way.x + square(a, b).y * way.y) < 0.05

/** Text beside a point, on the side that `away` leads to. */
function label(ctx: Context, words: string, at: Point, away: Point) {
  const align = away.x > 0.5 ? 'left' : away.x < -0.5 ? 'right' : 'center'
  text(ctx, words, at.x, at.y, { colour: COLOURS.load, bold: true, align })
}

/** A row of arrows along a member, with their tails on the side the load comes from. */
function drawUniform(ctx: Context, a: Point, b: Point, size: number, way: Point, points: number[]) {
  const sign = Math.sign(size)
  const push = { x: way.x * sign, y: way.y * sign }
  const back = { x: -push.x, y: -push.y }
  const isFlat = isAlong(a, b, way)
  const offset = isFlat ? square(a, b) : { x: 0, y: 0 }
  const from = shift(a, offset, ASIDE)
  const to = shift(b, offset, ASIDE)
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const count = Math.max(1, Math.round(length / 26))
  const spot = (share: number): Point => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share })

  if (!isFlat) {
    const tails = [shift(from, back, UNIFORM_LENGTH), shift(to, back, UNIFORM_LENGTH)] as const
    ctx.fillStyle = `${COLOURS.load}14`
    ctx.beginPath()
    for (const p of [from, to, tails[1], tails[0]]) ctx.lineTo(p.x, p.y)
    ctx.fill()
    line(ctx, [[tails[0].x, tails[0].y], [tails[1].x, tails[1].y]], COLOURS.load, 2)
  }
  // Along the member the arrows would run into each other at full length.
  const reach = isFlat ? 18 : UNIFORM_LENGTH
  for (let n = 0; n < (isFlat ? count : count + 1); n++) {
    // Across the member the tips stop at its edge. Along it, arrows stay between its ends.
    const tip = isFlat ? shift(spot((n + 0.5) / count), push, reach / 2) : shift(spot(n / count), back, 2)
    arrow(ctx, shift(tip, back, reach), tip, COLOURS.load, 1.3, 5)
  }

  // Step aside if a point load's arrow would run through the label.
  const share = [0.5, 0.25, 0.75].find((s) => points.every((p) => Math.abs(p - s) * length > 42)) ?? 0.5
  const words = `${format(Math.abs(size))} kN/m`
  if (isFlat) label(ctx, words, shift(spot(share), offset, 13), offset)
  else {
    // Clear of the line through the tails, on the far side from the member.
    const normal = square(a, b)
    const away = normal.x * back.x + normal.y * back.y > 0 ? normal : { x: -normal.x, y: -normal.y }
    label(ctx, words, shift(shift(spot(share), back, UNIFORM_LENGTH), away, 10), away)
  }
}

function drawPoint(ctx: Context, a: Point, b: Point, on: Point, size: number, way: Point) {
  const sign = Math.sign(size)
  const back = { x: -way.x * sign, y: -way.y * sign }
  const offset = isAlong(a, b, way) ? square(a, b) : null
  const tip = offset ? shift(on, offset, ASIDE) : shift(on, back, 2)
  const tail = shift(tip, back, ARROW)
  arrow(ctx, tail, tip, COLOURS.load, 3, 9)
  const words = `${format(Math.abs(size))} kN`
  if (offset) label(ctx, words, shift(shift(tip, back, ARROW / 2), offset, 11), offset)
  else label(ctx, words, shift(tail, back, way.x === 0 ? 11 : 8), back)
}

/** The turning arrow, with its label in the clearest corner. */
function drawMoment(ctx: Context, centre: Point, taken: Point[], moment: number) {
  turn(ctx, centre.x, centre.y, moment > 0, COLOURS.load)
  const r = Math.SQRT1_2
  const corners = [{ x: r, y: -r }, { x: -r, y: -r }, { x: r, y: r }, { x: -r, y: r }]
  const corner = corners.reduce((best, next) => (towards(taken, next) < towards(taken, best) - 1e-6 ? next : best))
  label(ctx, `${format(Math.abs(moment))} kN·m`, shift(centre, corner, 34), corner)
}

/** Releases are small open circles on the member, clear of the joint. */
export function drawReleases(ctx: Context, bar: FrameBar, at: Map<string, Point>) {
  const ends = [
    { released: bar.releaseFrom, here: at.get(bar.from)!, there: at.get(bar.to)! },
    { released: bar.releaseTo, here: at.get(bar.to)!, there: at.get(bar.from)! },
  ]
  for (const { released, here, there } of ends) {
    if (!released) continue
    const length = Math.hypot(there.x - here.x, there.y - here.y)
    const x = here.x + ((there.x - here.x) * RELEASE_AT) / length
    const y = here.y + ((there.y - here.y) * RELEASE_AT) / length
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fillStyle = COLOURS.paper
    ctx.fill()
    ctx.strokeStyle = COLOURS.ink
    ctx.lineWidth = 2
    ctx.stroke()
  }
}

/** Below, left, above and right, on screen. */
const SIDES: Point[] = [{ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: 0 }]

/** The side most opposite to the joint's members, or below if two tie. */
function fixedSide(directions: Point[]): Point {
  const scores = SIDES.map((side) => -directions.reduce((sum, d) => sum + d.x * side.x + d.y * side.y, 0))
  const best = Math.max(...scores)
  const winners = SIDES.filter((_, n) => scores[n]! > best - 1e-6)
  return winners.length === 1 ? winners[0]! : SIDES[0]!
}

/** A line touching the joint, hatched on the outside. */
function drawFixed(ctx: Context, { x, y }: Point, side: Point) {
  ctx.save()
  ctx.translate(x, y)
  // Turned so that "below" leads to the wanted side.
  ctx.rotate(Math.atan2(side.y, side.x) - Math.PI / 2)
  hatch(ctx, 0, JOINT_RADIUS + 1, 15)
  line(ctx, [[-15, JOINT_RADIUS + 1], [15, JOINT_RADIUS + 1]], COLOURS.ink, 3)
  ctx.restore()
}

/** Forces and moment at a support, written outside it. */
function drawReaction(
  ctx: Context,
  joint: FrameJoint,
  { right, up, moment }: FrameReaction,
  centre: Point,
  directions: Point[],
) {
  const words = [
    { size: up, sign: up < 0 ? '↓' : '↑', unit: 'kN' },
    { size: right, sign: right < 0 ? '←' : '→', unit: 'kN' },
    { size: moment, sign: moment < 0 ? '↻' : '↺', unit: 'kN·m' },
  ]
    .filter(({ size }) => Math.abs(size) >= 5e-7)
    .map(({ size, sign, unit }) => `${sign} ${format(Math.abs(size))} ${unit}`)
  const side = joint.support === 'fixed' ? fixedSide(directions) : { x: 0, y: hangs(directions) ? -1 : 1 }
  const clear = joint.support === 'fixed' ? JOINT_RADIUS + 18 : JOINT_RADIUS + 42

  words.forEach((line, row) => {
    const isAside = side.x !== 0
    const x = centre.x + side.x * (JOINT_RADIUS + 14)
    const y = isAside ? centre.y + (row - (words.length - 1) / 2) * 16 : centre.y + side.y * (clear + row * 16)
    text(ctx, line, x, y, {
      colour: COLOURS.reaction,
      bold: true,
      align: isAside ? (side.x > 0 ? 'left' : 'right') : 'center',
    })
  })
}
