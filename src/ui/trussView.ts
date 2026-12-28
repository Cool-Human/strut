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

/**
 * Joints over 100 km out are too far to be solved, and fitting the view to them
 * would hide the rest, or leave no numbers to draw with.
 */
const isDrawable = ({ x, y }: Point) => Math.hypot(x, y) <= 1e5

/** Centres the joints and makes them as large as fits, below `top` pixels. */
export function fitView(truss: Pick<Sketch, 'joints'>, width: number, height: number, top = EDGE.top): View {
  let [left, right, bottom, highest] = [Infinity, -Infinity, Infinity, -Infinity]
  // Not Math.min(...), which runs out of stack on a very large structure.
  for (const { x, y } of truss.joints.filter(isDrawable)) {
    ;[left, right] = [Math.min(left, x), Math.max(right, x)]
    ;[bottom, highest] = [Math.min(bottom, y), Math.max(highest, y)]
  }
  if (left > right) [left, right, bottom, highest] = [0, 8, 0, 4]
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

// When joints sit so close on screen that their circles and names would only
// cover each other, the drawing is simplified.

/** Pixels: a typical member shorter than this counts as zoomed out. */
const CLOSEST = 28

const medians = new WeakMap<Sketch['joints'], { members: Sketch['members']; median: number }>()

/** The middle member length in metres, or Infinity if there are no members. */
function medianLength({ joints, members }: Sketch): number {
  // Asked for on every pointer move, so kept until either list changes.
  const known = medians.get(joints)
  if (known?.members === members) return known.median
  const at = new Map(joints.map((joint) => [joint.name, joint]))
  const lengths = new Float64Array(members.length)
  let count = 0
  for (const { from, to } of members) {
    const [a, b] = [at.get(from), at.get(to)]
    if (a && b) lengths[count++] = Math.hypot(b.x - a.x, b.y - a.y)
  }
  const median = count > 0 ? lengths.subarray(0, count).sort()[count >> 1]! : Infinity
  medians.set(joints, { members, median })
  return median
}

/** The typical member length on screen, in pixels. */
export const typicalPx = (sketch: Sketch, scale: number) => medianLength(sketch) * scale

export const isZoomedOut = (sketch: Sketch, scale: number) => typicalPx(sketch, scale) < CLOSEST

/** Keeps the view still while editing, unless the truss no longer suits it. */
export function keepOrFit(view: View, truss: Sketch, top = EDGE.top): View {
  const fitted = fitView(truss, view.width, view.height, top)
  const isInside = truss.joints.filter(isDrawable).every((joint) => {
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
  // Zoomed out, joints are dots and close together, so only a click right by one
  // is meant for it. The rest of each member stays free to click.
  const isZoomed = isZoomedOut(truss, view.scale)
  let nearest: string | null = null
  let gap = isZoomed ? Math.min(Math.max(typicalPx(truss, view.scale) / 4, 2), 6) : 17
  for (const joint of truss.joints) {
    const at = view.toPx(joint)
    const next = Math.hypot(at.x - px.x, at.y - px.y)
    // The first of two at the same distance wins.
    if (next < gap || (nearest === null && next === gap)) [nearest, gap] = [joint.name, next]
  }
  if (nearest !== null) return { kind: 'joint', name: nearest }

  const joints = byName(truss.joints)
  const off = ({ from, to }: Sketch['members'][number]) =>
    distanceToLine(px, view.toPx(joints.get(from)!), view.toPx(joints.get(to)!))
  // Zoomed out, several members are within reach, so the nearest is taken.
  let bar: Sketch['members'][number] | undefined
  let reach = 8
  for (const member of truss.members) {
    const next = off(member)
    if (next > reach || (bar && next === reach)) continue
    bar = member
    reach = next
    if (!isZoomed) break
  }
  return bar ? { kind: 'member', from: bar.from, to: bar.to } : null
}

function distanceToLine(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)
  const t = Math.min(Math.max(along, 0), 1)
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}
