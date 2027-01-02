import type { Frame, FrameBar, FrameJoint, FrameLoad, FrameReaction, FrameResult } from '../solver'
import { format } from '../solver/format'
import { inFull, MOST_VALUES } from './crowding'
import { arrow, COLOURS, hatch, line, lines, text, turn, type Context } from './draw'
import { MOMENT_RADIUS } from './layout'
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
import { isZoomedOut, byName, type View } from './trussView'
import { writeLabels, type Label } from './labels'
import { drawDots, drawSmallSupport, tickArrows } from './zoomedDraw'

/** Room above the top joints for their loads, clear of the hint. */
export const HEADROOM = 155
const RELEASE_AT = 21
const UNIFORM_LENGTH = 24
/** From one uniform load to another drawn outside it, with room for its value. */
const UNIFORM_SPACING = 44
/** How far a load that runs along its member is set to one side. */
const ASIDE = 10
/** More than any member on a screen takes. */
const MOST_ARROWS = 500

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

  const isZoomed = isZoomedOut(frame, view.scale)
  const full = inFull(selected, from)
  const isSmall = (name: string) => isZoomed && !full.has(name)
  /** Whether a load is drawn as a tick: zoomed out, and not on what is selected. */
  const isTick = (load: FrameLoad) =>
    isZoomed &&
    !(load.type === 'joint'
      ? selected?.kind === 'joint' && selected.name === load.joint
      : selected?.kind === 'member' && selected.from === load.from && selected.to === load.to)
  const ticks = tickArrows()

  drawSupports(under, frame, at, ways, isZoomed ? full : null)
  const ends: [Point, Point][] = []
  for (const bar of frame.members) {
    const [a, b] = [at.get(bar.from)!, at.get(bar.to)!]
    const isSelected = selected?.kind === 'member' && selected.from === bar.from && selected.to === bar.to
    if (isSelected) line(under, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
    if (isZoomed && isSelected) line(under, [[a.x, a.y], [b.x, b.y]], COLOURS.ink, 4)
    else if (isZoomed || frame.members.length > CROWDED) ends.push([a, b])
    else line(under, [[a.x, a.y], [b.x, b.y]], COLOURS.ink, 4)
  }
  lines(under, ends, COLOURS.ink, isZoomed ? 1.5 : 4)
  drawAllReleases(under, frame, at, isZoomed ? selected : null, isZoomed)

  // Uniform loads first, so point loads and moments stay on top.
  const points = loads.filter((load) => load.type === 'point')
  const moments = loads.filter((load) => load.type === 'moment')
  const pointsOn = new Map<string, number[]>()
  for (const point of [...points, ...moments]) {
    const key = `${point.from} ${point.to}`
    const on = pointsOn.get(key)
    if (on) on.push(point.at)
    else pointsOn.set(key, [point.at])
  }
  /** A member's ends on screen, and how far along it a distance in m is, as a share. */
  const onScreen = ({ from, to }: { from: string; to: string }) => {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const share = (distance: number) => (distance * view.scale) / length
    const spot = (distance: number): Point => ({
      x: a.x + (b.x - a.x) * share(distance),
      y: a.y + (b.y - a.y) * share(distance),
    })
    return { a, b, length, share, spot }
  }
  const stack = uniformStack()
  for (const load of loads) {
    if (load.type !== 'uniform' && load.type !== 'part') continue
    const { a, b, length, share, spot } = onScreen(load)
    const [first, last] = load.type === 'part' ? [share(load.start), share(load.end)] : [0, 1]
    const ends = load.type === 'part' ? ([spot(load.start), spot(load.end)] as const) : ([a, b] as const)
    if (isTick(load)) {
      const [p, q] = ends
      ticks.parts({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, load.right, load.down)
      continue
    }
    // Where point loads and moments fall, as shares of the stretch drawn.
    const pointsAt = (pointsOn.get(`${load.from} ${load.to}`) ?? []).map(
      (distance) => (distance * view.scale) / length,
    )
    const within = pointsAt.map((place) => (place - first) / (last - first))
    drawParts(load, (size, way) => {
      const side = isAlong(a, b, way) ? 'along' : `${way.x * Math.sign(size)} ${way.y * Math.sign(size)}`
      const level = stack(`${load.from} ${load.to} ${side}`, first, last)
      drawUniform(over, ...ends, size, way, within, level)
    })
  }
  for (const load of points) {
    const tip = onScreen(load).spot(load.at)
    const { a, b } = onScreen(load)
    if (isTick(load)) ticks.parts(tip, load.right, load.down)
    else drawParts(load, (size, way) => drawPoint(over, a, b, tip, size, way))
  }
  for (const load of moments) {
    if (load.moment === 0) continue
    const { a, b, spot } = onScreen(load)
    const centre = spot(load.at)
    // A moment has no way to push, so it is marked with a short slant.
    if (isTick(load)) ticks.add(centre, { x: -Math.SQRT1_2, y: Math.SQRT1_2 })
    else drawMemberMoment(over, a, b, centre, load.moment)
  }
  for (const load of loads) {
    if (load.type !== 'joint') continue
    const centre = at.get(load.joint)!
    if (isTick(load)) {
      ticks.parts(centre, load.right, load.down)
      // A moment has no way to push, so it is marked with a short slant.
      if (load.moment !== 0) ticks.add(centre, { x: -Math.SQRT1_2, y: Math.SQRT1_2 })
      continue
    }
    const used = taken.get(load.joint)!
    drawJointArrows(over, centre, used, load.right, load.down)
    if (load.moment !== 0) drawMoment(over, centre, used, load.moment)
  }

  if (isZoomed) {
    ticks.draw(over)
    drawDots(over, frame.joints.flatMap(({ name }) => (full.has(name) ? [] : [at.get(name)!])))
  }
  if (result?.ok && !isZoomed) {
    const joints = byName(frame.joints)
    for (const reaction of result.reactions) {
      drawReaction(over, joints.get(reaction.joint)!, reaction, at.get(reaction.joint)!, ways.get(reaction.joint)!)
    }
  }
  for (const joint of frame.joints) {
    if (isSmall(joint.name)) continue
    const isSelected = selected?.kind === 'joint' && selected.name === joint.name
    drawJoint(over, joint, at.get(joint.name)!, isSelected || from === joint.name)
  }
  if (result?.ok && isZoomed) drawLargestReactions(over, result.reactions, view, at, ways, selected)
}

/** `full` is null unless zoomed out, when only its joints get full supports. */
export function drawSupports(
  ctx: Context,
  frame: Frame,
  at: Map<string, Point>,
  ways: Map<string, Point[]>,
  full: Set<string> | null = null,
) {
  for (const joint of frame.joints) {
    if (!joint.support) continue
    const centre = at.get(joint.name)!
    const side = () => supportSide(joint.support, ways.get(joint.name)!)
    if (full && !full.has(joint.name)) drawSmallSupport(ctx, joint.support, centre, side())
    else if (joint.support === 'fixed') drawFixed(ctx, centre, side())
    else drawJointSupport(ctx, { support: joint.support }, centre, hangs(ways.get(joint.name)!))
  }
}

/** The way from a joint to where its support is drawn. */
const supportSide = (support: FrameJoint['support'], directions: Point[]): Point =>
  support === 'fixed' ? fixedSide(directions) : { x: 0, y: hangs(directions) ? -1 : 1 }

/** Zoomed out: the largest reactions, and those at a selected joint. */
function drawLargestReactions(
  ctx: Context,
  reactions: FrameReaction[],
  view: View,
  at: Map<string, Point>,
  ways: Map<string, Point[]>,
  selected: Part | null,
) {
  const labels = reactions.flatMap(({ joint, type, right, up, moment }) => {
    const { x, y } = at.get(joint)!
    const side = supportSide(type, ways.get(joint)!)
    const isSelected = selected?.kind === 'joint' && selected.name === joint
    return reactionParts(right, up, moment).map(({ size, sign, unit }, row): Label => ({
      words: () => `${sign} ${format(Math.abs(size))} ${unit}`,
      colour: COLOURS.reaction,
      size: isSelected ? Infinity : Math.abs(size),
      spots: (width) => {
        const further = JOINT_RADIUS + 14 + row * 16
        const aside = side.x === 0 ? 0 : side.x * (width / 2 + JOINT_RADIUS + 3)
        return [{ x: x + aside, y: y + (side.x === 0 ? side.y * further : row * 16), halfWidth: width / 2, halfHeight: 8 }]
      },
    }))
  })
  writeLabels(ctx, view, labels, [], MOST_VALUES)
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

/**
 * How far out each uniform load is drawn: one further than those already on the
 * same side of the same stretch.
 */
function uniformStack() {
  const drawn = new Map<string, { low: number; high: number; level: number }[]>()
  return (key: string, first: number, last: number): number => {
    const [low, high] = [Math.min(first, last), Math.max(first, last)]
    const others = drawn.get(key) ?? []
    drawn.set(key, others)
    const level = others
      .filter((other) => low < other.high - 1e-6 && other.low < high - 1e-6)
      .reduce((most, other) => Math.max(most, other.level + 1), 0)
    others.push({ low, high, level })
    return level
  }
}

/** A row of arrows along a member, with their tails on the side the load comes from. */
function drawUniform(ctx: Context, a: Point, b: Point, size: number, way: Point, points: number[], level: number) {
  const sign = Math.sign(size)
  const push = { x: way.x * sign, y: way.y * sign }
  const back = { x: -push.x, y: -push.y }
  const isFlat = isAlong(a, b, way)
  const offset = isFlat ? square(a, b) : { x: 0, y: 0 }
  // A load drawn outside another is lifted clear of it.
  const lift = level * UNIFORM_SPACING
  const lifted = (p: Point) => (isFlat ? shift(p, offset, ASIDE + lift) : shift(p, back, lift))
  const from = lifted(a)
  const to = lifted(b)
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  // A member to a joint far off the screen must not mean millions of arrows.
  const count = Math.min(Math.max(1, Math.round(length / 26)), MOST_ARROWS)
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

/** The turning arrow on a member, with its value below it, or beside an upright one. */
function drawMemberMoment(ctx: Context, a: Point, b: Point, centre: Point, moment: number) {
  turn(ctx, centre.x, centre.y, moment > 0, COLOURS.load)
  const up = square(a, b)
  const away = { x: -up.x, y: -up.y }
  label(ctx, `${format(Math.abs(moment))} kN·m`, shift(centre, away, MOMENT_RADIUS + 13), away)
}

/** The turning arrow, with its label in the clearest corner. */
function drawMoment(ctx: Context, centre: Point, taken: Point[], moment: number) {
  turn(ctx, centre.x, centre.y, moment > 0, COLOURS.load)
  const r = Math.SQRT1_2
  const corners = [{ x: r, y: -r }, { x: -r, y: -r }, { x: r, y: r }, { x: -r, y: r }]
  const corner = corners.reduce((best, next) => (towards(taken, next) < towards(taken, best) - 1e-6 ? next : best))
  label(ctx, `${format(Math.abs(moment))} kN·m`, shift(centre, corner, 34), corner)
}

const releaseEnds = (bar: FrameBar, at: Map<string, Point>) => [
  { released: bar.releaseFrom, here: at.get(bar.from)!, there: at.get(bar.to)! },
  { released: bar.releaseTo, here: at.get(bar.to)!, there: at.get(bar.from)! },
]

/** Releases are small open circles on the member, clear of the joint. */
export function drawReleases(ctx: Context, bar: FrameBar, at: Map<string, Point>) {
  for (const { released, here, there } of releaseEnds(bar, at)) {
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

/** Every release: in full, or as a dot unless it is on the selected member. */
export function drawAllReleases(
  ctx: Context,
  frame: Frame,
  at: Map<string, Point>,
  selected: Part | null,
  isZoomed: boolean,
) {
  const dots: Point[] = []
  for (const bar of frame.members) {
    const isSelected = selected?.kind === 'member' && selected.from === bar.from && selected.to === bar.to
    if (!isZoomed || isSelected) drawReleases(ctx, bar, at)
    else {
      for (const { released, here, there } of releaseEnds(bar, at)) {
        if (released) dots.push({ x: here.x + (there.x - here.x) / 4, y: here.y + (there.y - here.y) / 4 })
      }
    }
  }
  if (dots.length) drawDots(ctx, dots)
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

const reactionParts = (right: number, up: number, moment: number) =>
  [
    { size: up, sign: up < 0 ? '↓' : '↑', unit: 'kN' },
    { size: right, sign: right < 0 ? '←' : '→', unit: 'kN' },
    { size: moment, sign: moment < 0 ? '↻' : '↺', unit: 'kN·m' },
  ].filter(({ size }) => Math.abs(size) >= 5e-7)

/** Forces and moment at a support, written outside it. */
function drawReaction(
  ctx: Context,
  joint: FrameJoint,
  { right, up, moment }: FrameReaction,
  centre: Point,
  directions: Point[],
) {
  const words = reactionParts(right, up, moment)
    .map(({ size, sign, unit }) => `${sign} ${format(Math.abs(size))} ${unit}`)
  const side = supportSide(joint.support, directions)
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
