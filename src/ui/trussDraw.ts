import type { Joint, JointReaction, JointSupport, SolvedBar, Truss, TrussResult, TrussSolution } from '../solver'
import { format } from '../solver/format'
import { arrow, COLOURS, drawPin, drawRoller, line, text, type Context } from './draw'
import { GRID, type Part, type Point } from './trussEdits'
import { exaggeration, FORCE_COLOURS, forceKind, forceLabel } from './trussForces'
import type { Sketch, View } from './trussView'

export const JOINT_RADIUS = 11
export const ARROW = 48

export interface TrussDrawing {
  truss: Truss
  result: TrussResult
  view: View
  selected: Part | null
  /** A member being drawn, from a joint to the pointer. */
  pending: { from: string; to: Point } | null
  showDeflected: boolean
}

export function drawTruss(ctx: Context, { truss, result, view, selected, pending, showDeflected }: TrussDrawing) {
  drawGrid(ctx, view)
  const at = new Map(truss.joints.map((joint) => [joint.name, view.toPx(joint)]))

  for (const joint of truss.joints) drawJointSupport(ctx, joint, at.get(joint.name)!, hangs(truss, joint, at))
  truss.members.forEach(({ from, to }, n) => {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const isSelected = selected?.kind === 'member' && selected.from === from && selected.to === to
    if (isSelected) line(ctx, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
    const kind = result.ok ? forceKind(result.members[n]!.force) : null
    const width = kind === 'zero' ? 2.5 : 5
    line(ctx, [[a.x, a.y], [b.x, b.y]], kind ? FORCE_COLOURS[kind] : COLOURS.ink, width)
  })
  if (result.ok && showDeflected) drawDeflected(ctx, truss, result, view)
  if (pending) {
    const a = at.get(pending.from)!
    ctx.setLineDash([6, 5])
    line(ctx, [[a.x, a.y], [pending.to.x, pending.to.y]], COLOURS.selected, 2)
    ctx.setLineDash([])
  }
  for (const joint of truss.joints) drawJointLoads(ctx, truss, joint, at)
  if (result.ok) {
    const hanging = new Set(truss.joints.filter((joint) => hangs(truss, joint, at)).map((joint) => joint.name))
    for (const reaction of result.reactions) {
      drawReaction(ctx, reaction, at.get(reaction.joint)!, hanging.has(reaction.joint))
    }
    drawForceLabels(ctx, result.members, at)
  }
  for (const joint of truss.joints) {
    const isSelected = selected?.kind === 'joint' && selected.name === joint.name
    drawJoint(ctx, joint, at.get(joint.name)!, isSelected || pending?.from === joint.name)
  }
}

/** Grid lines, thinned out when they would be too close, with distances. */
export function drawGrid(ctx: Context, view: View) {
  const step = [GRID, 1, 2, 5, 10, 20, 50].find((metres) => metres * view.scale >= 16) ?? 100
  const label = [1, 2, 5, 10, 20, 50].find((metres) => metres >= step && metres * view.scale >= 55) ?? 100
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
  for (const { from, to } of truss.members) {
    const [a, b] = [moved.get(from)!, moved.get(to)!]
    line(ctx, [[a.x, a.y], [b.x, b.y]], '#4d5a68', 1.5)
  }
  ctx.setLineDash([])
}

/** Each member's force near its middle, moved along if labels would collide. */
function drawForceLabels(ctx: Context, members: SolvedBar[], at: Map<string, Point>) {
  const used: { x: number; y: number; half: number }[] = [...at.values()].map(({ x, y }) => ({ x, y, half: 12 }))
  for (const { from, to, force } of members) {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const words = forceLabel(force)
    ctx.font = '600 13px system-ui, sans-serif'
    const half = ctx.measureText(words).width / 2 + 5
    const spots = [0.5, 0.36, 0.64, 0.26, 0.74].map((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, half }))
    const isClear = (spot: (typeof spots)[number]) =>
      used.every((other) => Math.abs(other.x - spot.x) > other.half + half || Math.abs(other.y - spot.y) > 19)
    const spot = spots.find(isClear) ?? spots[0]!
    used.push(spot)
    ctx.fillStyle = COLOURS.paper
    ctx.beginPath()
    ctx.roundRect(spot.x - half, spot.y - 10, half * 2, 20, 6)
    ctx.fill()
    text(ctx, words, spot.x, spot.y + 0.5, { colour: FORCE_COLOURS[forceKind(force)], bold: true })
  }
}

function drawReaction(ctx: Context, { right, up }: JointReaction, { x, y }: Point, isAbove: boolean) {
  const parts = [
    { size: up, arrow: up < 0 ? '↓' : '↑' },
    { size: right, arrow: right < 0 ? '←' : '→' },
  ].filter(({ size }) => forceKind(size) !== 'zero')
  parts.forEach(({ size, arrow }, row) =>
    text(ctx, `${arrow} ${format(Math.abs(size))} kN`, x, y + (isAbove ? -1 : 1) * (JOINT_RADIUS + 42 + row * 16), {
      colour: COLOURS.reaction,
      bold: true,
    }),
  )
}

/** Unit directions on screen from a joint along its members. */
export function directionsFrom(truss: Sketch, { name }: { name: string }, at: Map<string, Point>): Point[] {
  const centre = at.get(name)!
  return truss.members
    .filter((bar) => bar.from === name || bar.to === name)
    .map((bar) => {
      const end = at.get(bar.from === name ? bar.to : bar.from)!
      const length = Math.hypot(end.x - centre.x, end.y - centre.y)
      return { x: (end.x - centre.x) / length, y: (end.y - centre.y) / length }
    })
}

/** 1 if a member runs exactly this way, less if they only lean towards it. */
export const towards = (directions: Point[], way: Point) => Math.max(0, ...directions.map((d) => d.x * way.x + d.y * way.y))

/** Whether a joint's support is drawn above it, because members run below. */
export function hangs(truss: Sketch, joint: { name: string }, at: Map<string, Point>): boolean {
  const directions = directionsFrom(truss, joint, at)
  return towards(directions, { x: 0, y: 1 }) > 0.7 && towards(directions, { x: 0, y: -1 }) < 0.7
}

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

function drawJointLoads(ctx: Context, truss: Truss, joint: Joint, at: Map<string, Point>) {
  const taken = directionsFrom(truss, joint, at)
  if (joint.support) taken.push({ x: 0, y: hangs(truss, joint, at) ? -1 : 1 })
  drawJointArrows(ctx, at.get(joint.name)!, taken, joint.right, joint.down)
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
