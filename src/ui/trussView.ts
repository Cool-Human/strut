import type { Truss } from '../solver'
import type { Part, Point } from './trussEdits'

/** How metres map to pixels: y goes up on the truss and down on the screen. */
export interface View {
  width: number
  height: number
  /** Pixels per metre. */
  scale: number
  toPx: (point: Point) => Point
  toMetres: (px: Point) => Point
}

/** Space kept around the truss for supports, loads and labels, in pixels. */
const EDGE = { side: 95, top: 100, bottom: 155 }

/** Centres the truss and makes it as large as fits. */
export function fitView(truss: Truss, width: number, height: number): View {
  const isEmpty = truss.joints.length === 0
  const xs = isEmpty ? [0, 8] : truss.joints.map((joint) => joint.x)
  const ys = isEmpty ? [0, 4] : truss.joints.map((joint) => joint.y)
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  // A single joint or a flat truss still gets some room to draw in.
  const scale = Math.min(
    Math.max(width - 2 * EDGE.side, 50) / Math.max(right - left, 5),
    Math.max(height - EDGE.top - EDGE.bottom, 50) / Math.max(top - bottom, 3),
  )
  const middle = { x: (left + right) / 2, y: (bottom + top) / 2 }
  const centre = { x: width / 2, y: (EDGE.top + height - EDGE.bottom) / 2 }
  return {
    width,
    height,
    scale,
    toPx: ({ x, y }) => ({ x: centre.x + (x - middle.x) * scale, y: centre.y - (y - middle.y) * scale }),
    toMetres: ({ x, y }) => ({ x: middle.x + (x - centre.x) / scale, y: middle.y - (y - centre.y) / scale }),
  }
}

/** Keeps the view still while editing, unless the truss no longer suits it. */
export function keepOrFit(view: View, truss: Truss): View {
  const fitted = fitView(truss, view.width, view.height)
  const isInside = truss.joints.every((joint) => {
    const { x, y } = view.toPx(joint)
    return x > 45 && x < view.width - 45 && y > 60 && y < view.height - 140
  })
  const isTooSmall = fitted.scale > view.scale * 1.7
  return isInside && !isTooSmall ? view : fitted
}

/** Finds what is under the pointer. Joints sit on top of members. */
export function partAt(truss: Truss, view: View, px: Point): Part | null {
  const nearest = truss.joints
    .map((joint) => {
      const at = view.toPx(joint)
      return { name: joint.name, gap: Math.hypot(at.x - px.x, at.y - px.y) }
    })
    .sort((a, b) => a.gap - b.gap)[0]
  if (nearest && nearest.gap <= 17) return { kind: 'joint', name: nearest.name }

  const at = new Map(truss.joints.map((joint) => [joint.name, view.toPx(joint)]))
  const bar = truss.members.find(({ from, to }) => distanceToLine(px, at.get(from)!, at.get(to)!) <= 8)
  return bar ? { kind: 'member', from: bar.from, to: bar.to } : null
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)
  const t = Math.min(Math.max(along, 0), 1)
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}
