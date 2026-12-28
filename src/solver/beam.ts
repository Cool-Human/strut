import { findExtremes } from './diagrams'
import { allFinite, FAILED, held, MOMENT, pack, POINT, readOutput, showsInMm, UNIFORM, type Job } from './job'
import { isTooFar, TOO_LARGE } from './layout'
import type {
  Beam,
  Load,
  Member,
  Model,
  Problem,
  Reaction,
  Restraints,
  Result,
  Segment,
  SupportType,
} from './types'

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

  // Before anything else about size, which means little on such a beam.
  if (isTooFar(length) || supports.some((s) => isTooFar(s.x))) return invalid(TOO_LARGE)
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

type Solved = Extract<ReturnType<typeof readOutput>, { status: 'solved' }>

/** Turns a valid beam into nodes (at ends and supports) and loaded members. */
export function toModel(beam: Beam): Model {
  const near = (a: number, b: number) => Math.abs(a - b) <= tolerance(beam)
  // Supports are further apart than the tolerance, so only an end can be near one.
  const inner = beam.supports.filter(({ x }) => !near(x, 0) && !near(x, beam.length))
  const xs = [0, beam.length, ...inner.map(({ x }) => x)].sort((a, b) => a - b)

  const at = new Map(inner.map((support) => [support.x, support]))
  for (const end of [0, beam.length]) {
    const support = beam.supports.find((s) => near(s.x, end))
    if (support) at.set(end, support)
  }
  const nodes = xs.map((x) => {
    const support = at.get(x)
    return { x, y: 0, restraints: support ? RESTRAINTS[support.type] : { ux: false, uy: false, rz: false } }
  })
  const EI = beam.E * 1e6 * beam.I
  const members = xs.slice(1).map((end, i): Member => ({ i, j: i + 1, length: end - xs[i]!, EI, loads: [] }))
  for (const load of beam.loads) shareOut(load, xs, members)
  return { nodes, members }
}

/** Gives each member the part of a load that falls on it, in its own positions. */
function shareOut(load: Load, xs: number[], members: Member[]) {
  // The member holding x. One exactly on a node belongs to the member on its right.
  const holding = (x: number) => {
    let low = 0
    let high = members.length - 1
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (xs[middle]! <= x) low = middle
      else high = middle - 1
    }
    return low
  }
  if (load.type !== 'udl') {
    const m = holding(load.x)
    members[m]!.loads.push({ ...load, x: load.x - xs[m]! })
    return
  }
  for (let m = holding(load.start); m < members.length && xs[m]! < load.end; m++) {
    const from = Math.max(load.start, xs[m]!)
    const to = Math.min(load.end, xs[m + 1]!)
    if (to > from) members[m]!.loads.push({ ...load, start: from - xs[m]!, end: to - xs[m]! })
  }
}

/** Checks a beam and packs it for the engine, or says why it cannot be solved. */
export function prepareBeam(beam: Beam): Problem | Job<Result> {
  const problem = findInvalid(beam) ?? findUnstable(beam)
  if (problem) return problem

  const model = toModel(beam)
  const { nodes, members } = model
  const EI = members[0]!.EI
  const loads: number[] = []
  members.forEach((member, m) => {
    for (const load of member.loads) {
      if (load.type === 'udl') loads.push(m, UNIFORM, load.start, load.end, 0, -load.w, 0)
      else if (load.type === 'point') loads.push(m, POINT, load.x, 0, 0, -load.P, 0)
      else loads.push(m, MOMENT, load.x, 0, 0, 0, load.M)
    }
  })
  const { input, nodesAt, membersAt } = pack(nodes.length, members.length, loads)
  // A beam has no sideways movement, so every node is held in it.
  nodes.forEach(({ x, restraints }, n) => {
    const at = nodesAt + 6 * n
    input[at] = x
    input[at + 2] = held(true, restraints.uy, restraints.rz)
  })
  members.forEach(({ i, j }, n) => {
    const at = membersAt + 6 * n
    input[at] = i
    input[at + 1] = j
    input[at + 2] = 1
    input[at + 3] = EI
  })

  const finish = (output: Float64Array): Result => {
    const solved = readOutput(output, nodes.length, members.length)
    if (solved.status === 'bad') return FAILED
    if (solved.status === 'mechanism') {
      return { ok: false, kind: 'unstable', message: 'Unstable: the supports cannot hold this beam still.' }
    }
    const reactions = reactionsOf(beam, model, solved.reactions)
    const segments = segmentsOf(beam, model, solved)
    const result: Result = {
      ok: true,
      reactions,
      segments,
      extremes: findExtremes(segments, EI),
      model,
      displacements: nodes.flatMap((_, n) => [solved.movements[3 * n + 1]!, solved.movements[3 * n + 2]!]),
      stiffness: {
        free: nodes.flatMap(({ restraints }, n) => [
          ...(restraints.uy ? [] : [2 * n]),
          ...(restraints.rz ? [] : [2 * n + 1]),
        ]),
        load: nodes.flatMap((_, n) => [solved.loads[3 * n + 1]!, solved.loads[3 * n + 2]!]),
        matrix: solved.matrix,
      },
    }
    const isShowable = allFinite(result) && showsInMm(result.extremes.deflection.value) && result.displacements.every(showsInMm)
    return isShowable ? result : FAILED
  }
  return { input, finish }
}

function reactionsOf(beam: Beam, { nodes }: Model, forces: Float64Array): Reaction[] {
  let node = 0
  return [...beam.supports]
    .sort((a, b) => a.x - b.x)
    .map((support): Reaction => {
      // Both lists are in order along the beam, so walk on to the nearest node.
      while (node + 1 < nodes.length && Math.abs(nodes[node + 1]!.x - support.x) < Math.abs(nodes[node]!.x - support.x)) {
        node++
      }
      return {
        // The node's own position, so diagrams break exactly where nodes are.
        x: nodes[node]!.x,
        type: support.type,
        force: forces[3 * node + 1]!,
        moment: forces[3 * node + 2]!,
      }
    })
}

/**
 * The engine measures from the start of each member. Adding that back would
 * round, and diagrams look for jumps by exact position, so each place is turned
 * back into the number it came from.
 */
function segmentsOf(beam: Beam, { nodes, members }: Model, solved: Solved): Segment[] {
  const given = beam.loads.flatMap((load) => (load.type === 'udl' ? [load.start, load.end] : [load.x])).sort((a, b) => a - b)
  const segments: Segment[] = []
  let next = 0
  members.forEach((member, m) => {
    const [start, end] = [nodes[member.i]!.x, nodes[member.j]!.x]
    const { length, first, count } = solved.member(m)
    const places = new Map<number, number>()
    while (next < given.length && given[next]! < end) {
      const x = given[next++]!
      if (x > start) places.set(x - start, x)
    }
    places.set(0, start).set(length, end)
    const place = (local: number) => places.get(local) ?? start + local
    for (let k = first; k < first + count; k++) {
      const [x0, x1, V0, M0, slope0, y0, w] = solved.segment(k) as unknown as number[]
      segments.push({ x0: place(x0!), x1: place(x1!), V0: V0!, M0: M0!, slope0: slope0!, y0: y0!, w: w! })
    }
  })
  return segments
}
