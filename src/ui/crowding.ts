// What a crowded drawing is made of. Whether a truss or frame is zoomed out is
// decided in trussView.ts, which the browser tests also read.

import type { Beam } from '../solver'
import { Boxes } from './boxes'
import type { Part, Point } from './trussEdits'

export const ZOOMED_OUT = 'Zoomed out: names and most values are hidden. Click a joint or member to see it.'
/** How many values are written when zoomed out, besides the selected ones. */
export const MOST_VALUES = 20

/** The joints still drawn in full when zoomed out: the selected ones. */
export function inFull(selected: Part | null, from: string | null = null): Set<string> {
  const names = new Set<string>()
  if (selected?.kind === 'joint') names.add(selected.name)
  if (selected?.kind === 'member') names.add(selected.from).add(selected.to)
  if (from !== null) names.add(from)
  return names
}

/** Says yes to a place only if none already taken is closer than `gap` pixels. */
export function thinner(gap = 6): (place: Point) => boolean {
  const taken = new Boxes<Point>(gap, gap)
  return ({ x, y }) => {
    const isNear = taken.some(x - gap, x + gap, y - gap, y + gap, (p) => Math.hypot(p.x - x, p.y - y) < gap)
    if (!isNear) taken.add({ x, y }, x, x, y, y)
    return !isNear
  }
}

/** A beam is crowded when its supports and loads average under 3 px apart. */
export const isBeamCrowded = ({ supports, loads }: Beam, pixels: number) => supports.length + loads.length > pixels / 3
