import type { Joint, JointReaction, JointSupport, SolvedBar, Truss, TrussResult, TrussSolution } from '../solver'
import { format } from '../solver/format'
import { Boxes } from './boxes'
import { inFull, MOST_VALUES } from './crowding'
import { arrow, COLOURS, drawPin, drawRoller, line, lines, text, type Context } from './draw'
import { GRID, type Part, type Point } from './trussEdits'
import { exaggeration, FORCE_COLOURS, forceKind, forceLabel } from './trussForces'
import { isZoomedOut, type Sketch, type View } from './trussView'
import { writeLabels, type Label } from './labels'
import { drawDots, drawSmallSupport, tickArrows } from './zoomedDraw'

export const JOINT_RADIUS = 11
export const ARROW = 48
/** Above this many members, lines are drawn in batches and crowded labels left out. */
export const CROWDED = 300

export interface TrussDrawing {
  truss: Truss
  /** Null while it is being worked out. */
  result: TrussResult | null
  view: View
  selected: Part | null
  /** The joint a member is being drawn from. */
  from: string | null
  showDeflected: boolean
}

/**
 * `under` and `over` are what lies below and above a member being drawn. They
 * are the same canvas when there is none.
 */
export function drawTruss(under: Context, over: Context, { truss, result, view, selected, from, showDeflected }: TrussDrawing) {
  drawGrid(under, view)
  const at = new Map(truss.joints.map((joint) => [joint.name, view.toPx(joint)]))
  const ways = directionsByJoint(truss, at)

  const isZoomed = isZoomedOut(truss, view.scale)
  const full = inFull(selected, from)
  const isSmall = (name: string) => isZoomed && !full.has(name)

  for (const joint of truss.joints) {
    const isAbove = hangs(ways.get(joint.name)!)
    if (joint.support && isSmall(joint.name)) {
      drawSmallSupport(under, joint.support, at.get(joint.name)!, { x: 0, y: isAbove ? -1 : 1 })
    } else drawJointSupport(under, joint, at.get(joint.name)!, isAbove)
  }
  const isCrowded = isZoomed || truss.members.length > CROWDED
  const batches = new Map<string, { colour: string; width: number; ends: [Point, Point][] }>()
  truss.members.forEach(({ from, to }, n) => {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const isSelected = selected?.kind === 'member' && selected.from === from && selected.to === to
    if (isSelected) line(under, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
    const kind = result?.ok ? forceKind(result.members[n]!.force) : null
    const width = (kind === 'zero' ? 2.5 : 5) * (isZoomed && !isSelected ? 0.3 : 1)
    const colour = kind ? FORCE_COLOURS[kind] : COLOURS.ink
    if (!isCrowded || (isZoomed && isSelected)) return line(under, [[a.x, a.y], [b.x, b.y]], colour, width)
    const key = `${colour} ${width}`
    const batch = batches.get(key)
    if (batch) batch.ends.push([a, b])
    else batches.set(key, { colour, width, ends: [[a, b]] })
  })
  for (const { ends, colour, width } of batches.values()) lines(under, ends, colour, width)
  if (result?.ok && showDeflected) drawDeflected(under, truss, result, view)

  const ticks = tickArrows()
  for (const joint of truss.joints) {
    if (isSmall(joint.name)) ticks.parts(at.get(joint.name)!, joint.right, joint.down)
    else drawJointLoads(over, joint, at.get(joint.name)!, ways.get(joint.name)!)
  }
  if (isZoomed) ticks.draw(over)
  if (isZoomed) drawDots(over, truss.joints.flatMap(({ name }) => (full.has(name) ? [] : [at.get(name)!])))
  const drawJoints = () => {
    for (const joint of truss.joints) {
      if (isSmall(joint.name)) continue
      const isSelected = selected?.kind === 'joint' && selected.name === joint.name
      drawJoint(over, joint, at.get(joint.name)!, isSelected || from === joint.name)
    }
  }
  // Joints go over the values, but zoomed out under the few that are written.
  if (isZoomed) drawJoints()
  if (result?.ok) {
    if (isZoomed) drawLargestValues(over, result, view, at, ways, selected)
    else {
      for (const reaction of result.reactions) {
        drawReaction(over, reaction, at.get(reaction.joint)!, hangs(ways.get(reaction.joint)!))
      }
      drawForceLabels(over, result.members, at, isCrowded)
    }
  }
  if (!isZoomed) drawJoints()
}

/** Zoomed out: the largest forces and reactions, and those of what is selected. */
function drawLargestValues(
  ctx: Context,
  result: TrussSolution,
  view: View,
  at: Map<string, Point>,
  ways: Map<string, Point[]>,
  selected: Part | null,
) {
  const spot = (x: number, y: number, width: number) => ({ x, y, halfWidth: width / 2, halfHeight: 8 })
  const forces = result.members.map(({ from, to, force }): Label => {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const isSelected = selected?.kind === 'member' && selected.from === from && selected.to === to
    return {
      words: () => forceLabel(force),
      colour: FORCE_COLOURS[forceKind(force)],
      size: isSelected ? Infinity : Math.abs(force),
      spots: (width) => [0.5, 0.36, 0.64].map((t) => spot(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width)),
    }
  })
  const reactions = result.reactions.flatMap(({ joint, right, up }) => {
    const { x, y } = at.get(joint)!
    const way = hangs(ways.get(joint)!) ? -1 : 1
    const isSelected = selected?.kind === 'joint' && selected.name === joint
    return reactionParts(right, up).map(({ size, arrow }, row): Label => ({
      words: () => `${arrow} ${format(Math.abs(size))} kN`,
      colour: COLOURS.reaction,
      size: isSelected ? Infinity : Math.abs(size),
      spots: (width) => [spot(x, y + way * (JOINT_RADIUS + 14 + row * 16), width)],
    }))
  })
  // A joint added a moment ago is selected before the truss on screen has it.
  const chosen = selected?.kind === 'joint' ? at.get(selected.name) : undefined
  const inTheWay = chosen ? [chosen] : []
  writeLabels(
    ctx,
    view,
    [...forces, ...reactions],
    inTheWay.map(({ x, y }) => ({ x, y, halfWidth: JOINT_RADIUS, halfHeight: JOINT_RADIUS })),
    MOST_VALUES,
  )
}

/** A member being drawn, from a joint to the pointer. */
export function drawPending(ctx: Context, from: Point, to: Point) {
  ctx.setLineDash([6, 5])
  line(ctx, [[from.x, from.y], [to.x, to.y]], COLOURS.selected, 2)
  ctx.setLineDash([])
}

/** The grid, then 1, 2, 5, 10, 20… m, enough for the farthest a view reaches. */
const STEPS = [GRID, ...Array.from({ length: 8 }, (_, power) => [1, 2, 5].map((n) => n * 10 ** power)).flat()]

/** Grid lines, thinned out when they would be too close, with distances. */
export function drawGrid(ctx: Context, view: View) {
  const step = STEPS.find((metres) => metres * view.scale >= 16) ?? STEPS.at(-1)!
  const label = STEPS.find((metres) => metres >= Math.max(step, 1) && metres * view.scale >= 55) ?? STEPS.at(-1)!
  const from = view.toMetres({ x: 0, y: view.height })
  const to = view.toMetres({ x: view.width, y: 0 })

  for (let n = Math.ceil(from.x / step); n * step <= to.x; n++) {
    const { x } = view.toPx({ x: n * step, y: 0 })
    const isLabelled = (n * step) % label === 0
    line(ctx, [[x, 0], [x, view.height]], isLabelled ? '#dfe5ec' : '#f0f3f7', 1)
    if (isLabelled && x > 40) text(ctx, `${format(n * step)} m`, x, view.height - 11, { colour: COLOURS.soft, size: 11 })
  }
  for (let n = Math.ceil(from.y / step); n * step <= to.y; n++) {
    const { y } = view.toPx({ x: 0, y: n * step })
    const isLabelled = (n * step) % label === 0
    line(ctx, [[0, y], [view.width, y]], isLabelled ? '#dfe5ec' : '#f0f3f7', 1)
    if (isLabelled && y < view.height - 24 && y > 40) {
      text(ctx, `${format(n * step)} m`, 6, y, { colour: COLOURS.soft, size: 11, align: 'left' })
    }
  }
}

/** The moved truss, scaled up, as dashed lines over the original. */
function drawDeflected(ctx: Context, truss: Truss, solution: TrussSolution, view: View) {
  const times = exaggeration(solution, view.scale)
  const moved = new Map(
    truss.joints.map(({ name, x, y }, n) => {
      const { right, up } = solution.displacements[n]!
      return [name, view.toPx({ x: x + right * times, y: y + up * times })]
    }),
  )
  ctx.setLineDash([5, 4])
  const ends = truss.members.map(({ from, to }): [Point, Point] => [moved.get(from)!, moved.get(to)!])
  // One path per member restarts the dashes at each one.
  if (truss.members.length > CROWDED) lines(ctx, ends, '#4d5a68', 1.5)
  else for (const [a, b] of ends) line(ctx, [[a.x, a.y], [b.x, b.y]], '#4d5a68', 1.5)
  ctx.setLineDash([])
}

/** Each member's force near its middle, moved along if labels would collide. */
function drawForceLabels(ctx: Context, members: SolvedBar[], at: Map<string, Point>, isCrowded: boolean) {
  const used = new Boxes<{ x: number; y: number; half: number }>(64, 20)
  const use = (box: { x: number; y: number; half: number }) =>
    used.add(box, box.x - box.half, box.x + box.half, box.y, box.y)
  for (const { x, y } of at.values()) use({ x, y, half: 12 })
  for (const { from, to, force } of members) {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const words = forceLabel(force)
    ctx.font = '600 13px system-ui, sans-serif'
    const half = ctx.measureText(words).width / 2 + 5
    const spots = [0.5, 0.36, 0.64, 0.26, 0.74].map((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, half }))
    const isClear = (spot: (typeof spots)[number]) =>
      !used.some(spot.x - half, spot.x + half, spot.y - 19, spot.y + 19, (other) =>
        !(Math.abs(other.x - spot.x) > other.half + half || Math.abs(other.y - spot.y) > 19),
      )
    const spot = spots.find(isClear) ?? (isCrowded ? null : spots[0]!)
    if (!spot) continue
    use(spot)
    ctx.fillStyle = COLOURS.paper
    ctx.beginPath()
    ctx.roundRect(spot.x - half, spot.y - 10, half * 2, 20, 6)
    ctx.fill()
    text(ctx, words, spot.x, spot.y + 0.5, { colour: FORCE_COLOURS[forceKind(force)], bold: true })
  }
}

const reactionParts = (right: number, up: number) =>
  [
    { size: up, arrow: up < 0 ? '↓' : '↑' },
    { size: right, arrow: right < 0 ? '←' : '→' },
  ].filter(({ size }) => forceKind(size) !== 'zero')

function drawReaction(ctx: Context, { right, up }: JointReaction, { x, y }: Point, isAbove: boolean) {
  reactionParts(right, up).forEach(({ size, arrow }, row) =>
    text(ctx, `${arrow} ${format(Math.abs(size))} kN`, x, y + (isAbove ? -1 : 1) * (JOINT_RADIUS + 42 + row * 16), {
      colour: COLOURS.reaction,
      bold: true,
    }),
  )
}

/** For each joint, the unit directions on screen along its members. */
export function directionsByJoint(truss: Sketch, at: Map<string, Point>): Map<string, Point[]> {
  const ways = new Map(truss.joints.map(({ name }): [string, Point[]] => [name, []]))
  for (const { from, to } of truss.members) {
    for (const [name, other] of [[from, to], [to, from]] as const) {
      const [centre, end] = [at.get(name)!, at.get(other)!]
      const length = Math.hypot(end.x - centre.x, end.y - centre.y)
      ways.get(name)!.push({ x: (end.x - centre.x) / length, y: (end.y - centre.y) / length })
    }
  }
  return ways
}

/** 1 if a member runs exactly this way, less if they only lean towards it. */
export const towards = (directions: Point[], way: Point) =>
  directions.reduce((most, d) => Math.max(most, d.x * way.x + d.y * way.y), 0)

/** Whether a joint's support is drawn above it, because members run below. */
export const hangs = (directions: Point[]): boolean =>
  towards(directions, { x: 0, y: 1 }) > 0.7 && towards(directions, { x: 0, y: -1 }) < 0.7

export function drawJointSupport(ctx: Context, { support }: { support: JointSupport | null }, { x, y }: Point, isAbove: boolean) {
  if (!support) return
  ctx.save()
  ctx.translate(x, y)
  if (isAbove) ctx.scale(1, -1)
  if (support === 'pin') drawPin(ctx, 0, JOINT_RADIUS - 2)
  else drawRoller(ctx, 0, JOINT_RADIUS - 2)
  ctx.restore()
}

export function drawJoint(ctx: Context, { name }: { name: string }, { x, y }: Point, isSelected: boolean) {
  if (isSelected) {
    ctx.beginPath()
    ctx.arc(x, y, JOINT_RADIUS + 6, 0, Math.PI * 2)
    ctx.fillStyle = `${COLOURS.selected}33`
    ctx.fill()
  }
  ctx.beginPath()
  ctx.arc(x, y, JOINT_RADIUS, 0, Math.PI * 2)
  ctx.fillStyle = COLOURS.paper
  ctx.fill()
  ctx.strokeStyle = isSelected ? COLOURS.selected : COLOURS.ink
  ctx.lineWidth = 2
  ctx.stroke()
  text(ctx, name, x, y + 0.5, { bold: true, size: name.length > 1 ? 10 : 12 })
}

function drawJointLoads(ctx: Context, joint: Joint, centre: Point, ways: Point[]) {
  const taken = joint.support ? [...ways, { x: 0, y: hangs(ways) ? -1 : 1 }] : ways
  drawJointArrows(ctx, centre, taken, joint.right, joint.down)
}

/**
 * Arrows for the horizontal and vertical parts. Each one pushes on the joint,
 * unless a member or support is in the way there: then it pulls from the
 * other side. `taken` holds the ways that are in use.
 */
export function drawJointArrows(ctx: Context, centre: Point, taken: Point[], right: number, down: number) {
  /** How crowded it is on one side of the joint. */
  const crowding = (dx: number, dy: number) => towards(taken, { x: dx, y: dy })

  const draw = (size: number, dx: number, dy: number) => {
    if (size === 0) return
    const sign = Math.sign(size)
    const [ux, uy] = [dx * sign, dy * sign]
    const pulls = crowding(-ux, -uy) > 0.9 && crowding(ux, uy) < 0.9
    const near = JOINT_RADIUS + 2
    const [start, end] = pulls ? [near, near + ARROW] : [-near - ARROW, -near]
    arrow(
      ctx,
      { x: centre.x + ux * start, y: centre.y + uy * start },
      { x: centre.x + ux * end, y: centre.y + uy * end },
      COLOURS.load,
      3,
      9,
    )
    const far = pulls ? end : start
    const words = `${format(Math.abs(size))} kN`
    const gap = dx === 0 ? 11 : 8
    text(ctx, words, centre.x + ux * far + Math.sign(ux * far) * gap, centre.y + uy * far + Math.sign(uy * far) * gap, {
      colour: COLOURS.load,
      bold: true,
      align: dx === 0 ? 'center' : ux * far < 0 ? 'right' : 'left',
    })
  }
  draw(right, 1, 0)
  draw(down, 0, 1)
}
