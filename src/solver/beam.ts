import type { Beam, Load, Member, Model, Problem, Restraints, SupportType } from './types'

const RESTRAINTS: Record<SupportType, Restraints> = {
  pin: { ux: true, uy: true, rz: false },
  roller: { ux: false, uy: true, rz: false },
  fixed: { ux: true, uy: true, rz: true },
}

/** Two positions closer than this are treated as the same place. */
const tolerance = (beam: Beam) => 1e-6 * beam.length

/** Checks the input makes sense. Returns a plain-words problem, or null. */
export function findInvalid(beam: Beam): Problem | null {
  const invalid = (message: string): Problem => ({ ok: false, kind: 'invalid', message })
  const { length, E, I, supports, loads } = beam

  if (!(Number.isFinite(length) && length > 0)) return invalid('The beam needs a length greater than zero.')
  if (!(Number.isFinite(E) && E > 0)) return invalid('E must be greater than zero.')
  if (!(Number.isFinite(I) && I > 0)) return invalid('I must be greater than zero.')

  const onBeam = (x: number) => Number.isFinite(x) && x >= 0 && x <= length
  if (!supports.every((s) => onBeam(s.x))) return invalid('A support is not on the beam.')
  const places = supports.map((s) => s.x).sort((a, b) => a - b)
  if (places.some((x, n) => n > 0 && x - places[n - 1]! <= tolerance(beam))) {
    return invalid('Two supports are in the same place. Move or delete one.')
  }

  for (const load of loads) {
    const positions = load.type === 'udl' ? [load.start, load.end] : [load.x]
    if (!positions.every(onBeam)) return invalid('A load is not on the beam.')
    if (load.type === 'udl' && load.end <= load.start) {
      return invalid('A distributed load must end to the right of where it starts.')
    }
    const size = load.type === 'point' ? load.P : load.type === 'udl' ? load.w : load.M
    if (!Number.isFinite(size)) return invalid('A load has no size. Enter a number.')
  }
  return null
}

/** Explains how the beam could move as a rigid body, or returns null. */
export function findUnstable({ supports }: Beam): Problem | null {
  const unstable = (message: string): Problem => ({ ok: false, kind: 'unstable', message })
  const [first] = supports
  if (!first) return unstable('Unstable: the beam has no supports, so nothing holds it up. Add a support.')
  if (supports.length === 1 && first.type !== 'fixed') {
    return unstable(
      `Unstable: with only one ${first.type}, the beam can spin around it. Add a second support or make this one fixed.`,
    )
  }
  if (supports.every((s) => s.type === 'roller')) {
    return unstable(
      'Unstable: every support is a roller. Rollers hold the beam up but let it slide sideways, so nothing stops it rolling away. Change one roller to a pin.',
    )
  }
  return null
}

/** Turns a valid beam into nodes (at ends and supports) and loaded members. */
export function toModel(beam: Beam): Model {
  const near = (a: number, b: number) => Math.abs(a - b) <= tolerance(beam)
  const xs = [0, beam.length]
  for (const { x } of beam.supports) if (!xs.some((other) => near(x, other))) xs.push(x)
  xs.sort((a, b) => a - b)

  const nodes = xs.map((x) => {
    const support = beam.supports.find((s) => near(s.x, x))
    return { x, y: 0, restraints: support ? RESTRAINTS[support.type] : { ux: false, uy: false, rz: false } }
  })
  const EI = beam.E * 1e6 * beam.I
  const members = xs.slice(1).map((end, i): Member => {
    const start = xs[i]!
    const isLast = i === xs.length - 2
    return {
      i,
      j: i + 1,
      length: end - start,
      EI,
      loads: beam.loads.flatMap((load) => loadOnMember(load, start, end, isLast)),
    }
  })
  return { nodes, members }
}

/** The part of a load that falls on one member, in the member's own positions. */
function loadOnMember(load: Load, start: number, end: number, isLast: boolean): Load[] {
  if (load.type === 'udl') {
    const from = Math.max(load.start, start)
    const to = Math.min(load.end, end)
    return to > from ? [{ ...load, start: from - start, end: to - start }] : []
  }
  // A load exactly on a node belongs to the member on its right.
  const isHere = load.x >= start && (load.x < end || isLast)
  return isHere ? [{ ...load, x: load.x - start }] : []
}
