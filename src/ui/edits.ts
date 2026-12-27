// Pure changes to a beam. Each returns a new beam and leaves the old one alone.
import type { Beam, Load, Support, SupportType } from '../solver'

export interface Item {
  kind: 'support' | 'load'
  index: number
}

/** What the pointer took hold of. The ends of a distributed load resize it. */
export interface Handle extends Item {
  part: 'whole' | 'start' | 'end'
  /** Distance from the item's position to where it was grabbed, in metres. */
  offset: number
}

export const emptyBeam = (): Beam => ({ length: 6, E: 200, I: 1e-4, supports: [], loads: [] })

/** Removes rounding dust such as 0.30000000000000004. */
const tidy = (x: number) => Number(x.toFixed(6))
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high)

export const snapStep = (length: number) => (length <= 2 ? 0.05 : length <= 20 ? 0.1 : 0.5)

/** The nearest grid position on the beam. The far end always counts as one. */
export function snap(x: number, length: number): number {
  const step = snapStep(length)
  if (x > length - step / 2) return length
  return tidy(clamp(Math.round(x / step) * step, 0, length))
}

export const itemAt = (beam: Beam, { kind, index }: Item): Support | Load | undefined =>
  kind === 'support' ? beam.supports[index] : beam.loads[index]

const replaceAt = <T>(list: T[], index: number, value: T) => list.map((old, n) => (n === index ? value : old))

export const setSupport = (beam: Beam, index: number, support: Support): Beam => ({
  ...beam,
  supports: replaceAt(beam.supports, index, support),
})

export const setLoad = (beam: Beam, index: number, load: Load): Beam => ({
  ...beam,
  loads: replaceAt(beam.loads, index, load),
})

export function removeItem(beam: Beam, { kind, index }: Item): Beam {
  const without = <T>(list: T[]) => list.filter((_, n) => n !== index)
  return kind === 'support'
    ? { ...beam, supports: without(beam.supports) }
    : { ...beam, loads: without(beam.loads) }
}

/** The first of these fractions of the beam that nothing in `taken` is using. */
function freeSpot(length: number, taken: number[], fractions: number[]): number {
  const spots = fractions.map((f) => (f === 1 ? length : snap(f * length, length)))
  return spots.find((x) => !taken.includes(x)) ?? spots[0]!
}

export function addSupport(beam: Beam, type: SupportType): Beam {
  const taken = beam.supports.map((s) => s.x)
  const x = freeSpot(beam.length, taken, [0, 1, 0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875])
  return { ...beam, supports: [...beam.supports, { type, x }] }
}

export function addLoad(beam: Beam, type: Load['type']): Beam {
  const taken = beam.loads.flatMap((load) => (load.type === 'udl' ? [] : [load.x]))
  const x = freeSpot(beam.length, taken, [0.5, 0.25, 0.75, 0.125, 0.375, 0.625, 0.875])
  const load: Load =
    type === 'point'
      ? { type, x, P: 10 }
      : type === 'moment'
        ? { type, x, M: 10 }
        : { type, start: 0, end: beam.length, w: 10 }
  return { ...beam, loads: [...beam.loads, load] }
}

/** Moves or resizes the grabbed item so that it follows the pointer at x. */
export function dragTo(beam: Beam, handle: Handle, x: number): Beam {
  const { length } = beam
  const { kind, index, part, offset } = handle
  if (!itemAt(beam, handle)) return beam
  if (kind === 'support') {
    const support = beam.supports[index]!
    return setSupport(beam, index, { ...support, x: snap(x - offset, length) })
  }
  const load = beam.loads[index]!
  if (load.type !== 'udl') return setLoad(beam, index, { ...load, x: snap(x - offset, length) })

  const step = snapStep(length)
  if (part === 'start') {
    const start = Math.max(0, Math.min(snap(x, length), tidy(load.end - step)))
    return setLoad(beam, index, { ...load, start })
  }
  if (part === 'end') {
    const end = Math.min(length, Math.max(snap(x, length), tidy(load.start + step)))
    return setLoad(beam, index, { ...load, end })
  }
  const span = load.end - load.start
  const start = clamp(snap(x - offset, length), 0, tidy(length - span))
  return setLoad(beam, index, { ...load, start, end: tidy(start + span) })
}

/** Items at the far end stay at the far end; others move only if they must. */
export function setLength(beam: Beam, length: number): Beam {
  const move = (x: number) => (x === beam.length ? length : Math.min(x, length))
  return {
    ...beam,
    length,
    supports: beam.supports.map((support) => ({ ...support, x: move(support.x) })),
    loads: beam.loads.map((load) => {
      if (load.type !== 'udl') return { ...load, x: move(load.x) }
      const end = move(load.end)
      const start = load.start < end ? load.start : Math.max(0, tidy(end - (load.end - load.start)))
      return { ...load, start, end }
    }),
  }
}

/** Keeps typed positions on the beam. */
export const onBeam = (x: number, beam: Beam) => clamp(x, 0, beam.length)
