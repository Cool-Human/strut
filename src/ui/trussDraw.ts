import type { Joint, Truss } from '../solver'
import { format } from '../solver/format'
import { arrow, COLOURS, drawPin, drawRoller, line, text, type Context } from './draw'
import { GRID, type Part, type Point } from './trussEdits'
import type { View } from './trussView'

export const JOINT_RADIUS = 11
const ARROW = 48

export interface TrussDrawing {
  truss: Truss
  view: View
  selected: Part | null
  /** A member being drawn, from a joint to the pointer. */
  pending: { from: string; to: Point } | null
}

export function drawTruss(ctx: Context, { truss, view, selected, pending }: TrussDrawing) {
  drawGrid(ctx, view)
  const at = new Map(truss.joints.map((joint) => [joint.name, view.toPx(joint)]))

  for (const joint of truss.joints) drawJointSupport(ctx, joint, at.get(joint.name)!)
  for (const { from, to } of truss.members) {
    const [a, b] = [at.get(from)!, at.get(to)!]
    const isSelected = selected?.kind === 'member' && selected.from === from && selected.to === to
    if (isSelected) line(ctx, [[a.x, a.y], [b.x, b.y]], `${COLOURS.selected}33`, 18)
    line(ctx, [[a.x, a.y], [b.x, b.y]], COLOURS.ink, 4)
  }
  if (pending) {
    const a = at.get(pending.from)!
    ctx.setLineDash([6, 5])
    line(ctx, [[a.x, a.y], [pending.to.x, pending.to.y]], COLOURS.selected, 2)
    ctx.setLineDash([])
  }
  for (const joint of truss.joints) drawJointLoads(ctx, truss, joint, at)
  for (const joint of truss.joints) {
    const isSelected = selected?.kind === 'joint' && selected.name === joint.name
    drawJoint(ctx, joint, at.get(joint.name)!, isSelected || pending?.from === joint.name)
  }
}

/** Grid lines, thinned out when they would be too close, with distances. */
function drawGrid(ctx: Context, view: View) {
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

function drawJointSupport(ctx: Context, { support }: Joint, { x, y }: Point) {
  if (support === 'pin') drawPin(ctx, x, y + JOINT_RADIUS - 2)
  if (support === 'roller') drawRoller(ctx, x, y + JOINT_RADIUS - 2)
}

function drawJoint(ctx: Context, { name }: Joint, { x, y }: Point, isSelected: boolean) {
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

/**
 * Arrows for the horizontal and vertical parts. Each one pushes on the joint,
 * unless a member or support is in the way there: then it pulls from the
 * other side.
 */
function drawJointLoads(ctx: Context, truss: Truss, joint: Joint, at: Map<string, Point>) {
  const centre = at.get(joint.name)!
  const taken = truss.members
    .filter((bar) => bar.from === joint.name || bar.to === joint.name)
    .map((bar) => {
      const end = at.get(bar.from === joint.name ? bar.to : bar.from)!
      const length = Math.hypot(end.x - centre.x, end.y - centre.y)
      return { x: (end.x - centre.x) / length, y: (end.y - centre.y) / length }
    })
  if (joint.support) taken.push({ x: 0, y: 1 })
  /** How crowded it is on one side of the joint. */
  const crowding = (dx: number, dy: number) => Math.max(0, ...taken.map((t) => t.x * dx + t.y * dy))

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
  draw(joint.right, 1, 0)
  draw(joint.down, 0, 1)
}
