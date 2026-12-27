import type { Part, Point } from './trussEdits'

/** What can be drawn: named joints and the members between them. */
export interface Sketch {
  joints: readonly (Point & { name: string })[]
  members: readonly { from: string; to: string }[]
}

/** How metres map to pixels: y goes up on the truss and down on the screen. */
export interface View {
  width: number
  height: number
  /** Pixels per metre. */
  scale: number
  toPx: (point: Point) => Point
  toMetres: (px: Point) => Point
}

/** Space kept around the drawing for supports, loads and labels, in pixels. */
const EDGE = { side: 95, top: 100, bottom: 155 }

/** Centres the joints and makes them as large as fits, below `top` pixels. */
export function fitView(truss: Pick<Sketch, 'joints'>, width: number, height: number, top = EDGE.top): View {
  const isEmpty = truss.joints.length === 0
  const xs = isEmpty ? [0, 8] : truss.joints.map((joint) => joint.x)
  const ys = isEmpty ? [0, 4] : truss.joints.map((joint) => joint.y)
  const [left, right, bottom, highest] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  // A single joint or a flat truss still gets some room to draw in.
  const scale = Math.min(
    Math.max(width - 2 * EDGE.side, 50) / Math.max(right - left, 5),
    Math.max(height - top - EDGE.bottom, 50) / Math.max(highest - bottom, 3),
  )
  const middle = { x: (left + right) / 2, y: (bottom + highest) / 2 }
  const centre = { x: width / 2, y: (top + height - EDGE.bottom) / 2 }
  return {
    width,
    height,
    scale,
    toPx: ({ x, y }) => ({ x: centre.x + (x - middle.x) * scale, y: centre.y - (y - middle.y) * scale }),
    toMetres: ({ x, y }) => ({ x: middle.x + (x - centre.x) / scale, y: middle.y - (y - centre.y) / scale }),
  }
}

/** Keeps the view still while editing, unless the truss no longer suits it. */
export function keepOrFit(view: View, truss: Sketch, top = EDGE.top): View {
  const fitted = fitView(truss, view.width, view.height, top)
  const isInside = truss.joints.every((joint) => {
    const { x, y } = view.toPx(joint)
    return x > 45 && x < view.width - 45 && y > top - 40 && y < view.height - 140
  })
  const isTooSmall = fitted.scale > view.scale * 1.7
  return isInside && !isTooSmall ? view : fitted
}

const named = new WeakMap<Sketch['joints'], Map<string, Sketch['joints'][number]>>()

/**
 * Joints by name, made once for a list of joints. Lists are never changed in
 * place, so it stays right.
 */
export function byName<J extends Sketch['joints'][number]>(joints: readonly J[]): Map<string, J> {
  let found = named.get(joints)
  if (!found) named.set(joints, (found = new Map(joints.map((joint) => [joint.name, joint]))))
  return found as Map<string, J>
}

/** Finds what is under the pointer. Joints sit on top of members. */
export function partAt(truss: Sketch, view: View, px: Point): Part | null {
  let nearest: string | null = null
  let gap = 17
  for (const joint of truss.joints) {
    const at = view.toPx(joint)
    const next = Math.hypot(at.x - px.x, at.y - px.y)
    // The first of two at the same distance wins.
    if (next < gap || (nearest === null && next === gap)) [nearest, gap] = [joint.name, next]
  }
  if (nearest !== null) return { kind: 'joint', name: nearest }

  const joints = byName(truss.joints)
  const bar = truss.members.find(
    ({ from, to }) => distanceToLine(px, view.toPx(joints.get(from)!), view.toPx(joints.get(to)!)) <= 8,
  )
  return bar ? { kind: 'member', from: bar.from, to: bar.to } : null
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)
  const t = Math.min(Math.max(along, 0), 1)
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}
