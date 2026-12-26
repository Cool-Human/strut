import { expect } from 'vitest'
import { solveTruss } from '../src/solver'
import type { Bar, Joint, Truss, TrussSolution } from '../src/solver'

export const joint = (name: string, x: number, y: number): Joint => ({ name, x, y, support: null, right: 0, down: 0 })
export const pin = (name: string, x: number, y: number): Joint => ({ ...joint(name, x, y), support: 'pin' })
export const roller = (name: string, x: number, y: number): Joint => ({ ...joint(name, x, y), support: 'roller' })
export const load = (name: string, x: number, y: number, right: number, down: number): Joint => ({
  ...joint(name, x, y),
  right,
  down,
})
export const bar = (from: string, to: string): Bar => ({ from, to })

/** E = 200 GPa and A = 1000 mm², so EA = 200000 kN. */
export const truss = (joints: Joint[], members: Bar[]): Truss => ({ E: 200, A: 1000, joints, members })

export function solvedTruss(input: Truss): TrussSolution {
  const result = solveTruss(input)
  if (!result.ok) throw new Error(result.message)
  return result
}

/** Member forces by name, such as AC. A name that is not there gives NaN. */
export function forcesOf(solution: TrussSolution): Record<string, number> & { [name: string]: number } {
  const forces = Object.fromEntries(solution.members.map((m) => [m.from + m.to, m.force]))
  return new Proxy(forces, { get: (all, name) => all[String(name)] ?? NaN })
}

export function reactionAt(solution: TrussSolution, name: string) {
  const reaction = solution.reactions.find((r) => r.joint === name)
  if (!reaction) throw new Error(`no support at ${name}`)
  return reaction
}

export const near = (actual: number | undefined, expected: number) => expect(actual).toBeCloseTo(expected, 6)
/** For values the spec gives to three decimals. */
export const near3 = (actual: number | undefined, expected: number) => expect(actual).toBeCloseTo(expected, 3)
