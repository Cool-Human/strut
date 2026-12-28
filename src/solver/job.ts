// A structure packed for the engine, and the reading of what comes back.
import { runEngine } from './engine'
import type { Problem } from './types'

/** Work for the engine: what to send it, and what its answer means. */
export interface Job<R> {
  input: Float64Array<ArrayBuffer>
  finish(output: Float64Array): R
}

export const FAILED: Problem = {
  ok: false,
  kind: 'invalid',
  message: 'This could not be solved. Check for very large or very small values.',
}

/** Whether every number anywhere in a solution is finite. */
export function allFinite(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.every(allFinite)
  if (typeof value === 'object' && value !== null) return Object.values(value).every(allFinite)
  return true
}

/** Movements are shown in mm, which must be finite too. */
export const showsInMm = (metres: number) => Number.isFinite(metres * 1000)

/** Runs a job here and now. A problem found while preparing passes through. */
export function solveJob<R>(job: Problem | Job<R>): R | Problem {
  if (!('input' in job)) return job
  let output: Float64Array
  try {
    output = runEngine(job.input)
  } catch {
    return FAILED
  }
  return job.finish(output)
}

/** Which of [right, up, turn] a node is held in. */
export const held = (right: boolean, up: boolean, turn: boolean) => (right ? 1 : 0) + (up ? 2 : 0) + (turn ? 4 : 0)

/**
 * The input, with room for the nodes and members and the loads put in. Per node
 * x, y, held, right, up, moment; per member from, to, EA, EI, release at from,
 * release at to; per load member, kind, a, b, right, up, moment. The caller
 * writes the nodes from `nodesAt` and the members from `membersAt`, six to each.
 */
export function pack(nodes: number, members: number, loads: number[]) {
  const nodesAt = 3
  const membersAt = nodesAt + 6 * nodes
  const loadsAt = membersAt + 6 * members
  const input = new Float64Array(loadsAt + loads.length)
  input[0] = nodes
  input[1] = members
  input[2] = loads.length / 7
  input.set(loads, loadsAt)
  return { input, nodesAt, membersAt }
}

export const POINT = 0
export const UNIFORM = 1
export const MOMENT = 2

/** A member as the engine read it: left to right, or bottom to top. */
export interface MemberOutput {
  length: number
  cos: number
  sin: number
  /** Where its stretches start in the output, and how many there are. */
  first: number
  count: number
  /** N1, V1, M1, N2, V2, M2 on the member at its ends, in its own axes. */
  ends: number[]
}

export type Output =
  | { status: 'bad' }
  /** A way the structure can move freely: [right, up, turn] for each node. */
  | { status: 'mechanism'; motion: Float64Array }
  | {
      status: 'solved'
      /** Each is [right, up, turn] for each node. A turn nothing fixes is NaN. */
      movements: Float64Array
      reactions: Float64Array
      /** Applied loads less fixed-end forces. */
      loads: Float64Array
      member(n: number): MemberOutput
      /** x0, x1, V0, M0, slope0, y0, w, N0, p, u0 of stretch n. */
      segment(n: number): Float64Array
      /** K over the free degrees of freedom, or null if there are too many. */
      matrix: number[][] | null
    }

export function readOutput(output: Float64Array, nodes: number, members: number): Output {
  const [, status, free, segments] = output as unknown as number[]
  if (status === 1) return { status: 'mechanism', motion: output.subarray(4, 4 + 3 * nodes) }
  if (status !== 0) return { status: 'bad' }
  let at = 4
  const take = (length: number) => output.subarray(at, (at += length))
  const movements = take(3 * nodes)
  const reactions = take(3 * nodes)
  const loads = take(3 * nodes)
  const byMember = take(12 * members)
  const bySegment = take(10 * segments!)
  let matrix: number[][] | null = null
  // The engine sends K only for small structures. Its order is that of `free`.
  if (at < output.length || free === 0) {
    take(free!)
    matrix = Array.from({ length: free! }, () => Array.from(take(free!)))
  }
  return {
    status: 'solved',
    movements,
    reactions,
    loads,
    matrix,
    member(n) {
      const [, length, cos, sin, first, count, ...ends] = byMember.subarray(12 * n, 12 * n + 12)
      return { length: length!, cos: cos!, sin: sin!, first: first!, count: count!, ends }
    },
    segment: (n) => bySegment.subarray(10 * n, 10 * n + 10),
  }
}
