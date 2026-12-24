import type { Beam, Load } from '../solver'
import type { Handle, Item } from './edits'

export interface Box {
  top: number
  height: number
}

export interface Layout {
  width: number
  height: number
  left: number
  right: number
  /** The beam's axis. */
  beamY: number
  beamArea: Box
  shear: Box
  moment: Box
  deflection: Box
  /** Height given to each layer of overlapping distributed loads. */
  udlSpacing: number
  /** How far a point load's arrow reaches above the beam: clear of any UDLs. */
  arrowHeight: number
  toPx: (x: number) => number
  toX: (px: number) => number
}

const MARGIN = 64
/** Height of a distributed load's own arrows. */
export const UDL_HEIGHT = 24
export const MOMENT_RADIUS = 20

export function layoutFor(beam: Beam, width: number, height: number): Layout {
  const left = MARGIN
  const right = width - MARGIN
  const scale = (right - left) / beam.length
  const part = (from: number, to: number): Box => ({ top: height * from, height: height * (to - from) })
  const beamArea = part(0, 0.36)
  const beamY = beamArea.height * 0.64
  const room = beamY - 28
  const levels = Math.max(0, ...beam.loads.map((load, n) => (load.type === 'udl' ? udlLevel(beam.loads, n) + 1 : 0)))
  const udlSpacing = Math.min(42, (room - 20) / Math.max(1, levels))
  return {
    width,
    height,
    left,
    right,
    beamArea,
    beamY,
    udlSpacing,
    arrowHeight: Math.min(room, levels * udlSpacing + 46),
    shear: part(0.36, 0.58),
    moment: part(0.58, 0.81),
    deflection: part(0.81, 1),
    toPx: (x) => left + x * scale,
    toX: (px) => (px - left) / scale,
  }
}

/** Overlapping distributed loads stack instead of hiding each other. */
export function udlLevel(loads: Load[], index: number): number {
  const load = loads[index]!
  if (load.type !== 'udl') return 0
  const under = loads
    .slice(0, index)
    .filter((other) => other.type === 'udl' && other.start < load.end && other.end > load.start)
  return Math.min(under.length, 2)
}

/** Finds what is under the pointer. The selected item wins any overlap. */
export function hitTest(beam: Beam, layout: Layout, px: number, py: number, selected: Item | null): Handle | null {
  const hits: Handle[] = []
  const x = layout.toX(px)
  const above = layout.beamY - py

  beam.loads.forEach((load, index) => {
    const hit = (part: Handle['part'], offset: number) => hits.push({ kind: 'load', index, part, offset })
    if (load.type === 'point') {
      const isNear = Math.abs(px - layout.toPx(load.x)) <= 11
      if (isNear && above >= -4 && above <= layout.arrowHeight + 20) hit('whole', x - load.x)
    } else if (load.type === 'moment') {
      if (Math.hypot(px - layout.toPx(load.x), above) <= MOMENT_RADIUS + 6) hit('whole', x - load.x)
    }
  })
  // Distributed loads are big, so smaller things on top of them come first.
  beam.loads.forEach((load, index) => {
    if (load.type !== 'udl') return
    const bottom = udlLevel(beam.loads, index) * layout.udlSpacing
    if (above < bottom || above > bottom + UDL_HEIGHT + 14) return
    const from = layout.toPx(load.start)
    const to = layout.toPx(load.end)
    if (px < from - 9 || px > to + 9) return
    const reach = Math.min(9, (to - from) / 4)
    const part = px <= from + reach ? 'start' : px >= to - reach ? 'end' : 'whole'
    hits.push({ kind: 'load', index, part, offset: x - load.start })
  })
  beam.supports.forEach((support, index) => {
    const isNear = Math.abs(px - layout.toPx(support.x)) <= 20
    if (isNear && above <= (support.type === 'fixed' ? 28 : 6) && above >= -44) {
      hits.push({ kind: 'support', index, part: 'whole', offset: x - support.x })
    }
  })
  return hits.find((h) => h.kind === selected?.kind && h.index === selected.index) ?? hits[0] ?? null
}
