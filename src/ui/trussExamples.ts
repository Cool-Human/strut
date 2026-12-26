import type { Joint, Truss } from '../solver'

const at = (name: string, x: number, y: number, more: Partial<Joint> = {}): Joint => ({
  name,
  x,
  y,
  support: null,
  right: 0,
  down: 0,
  ...more,
})
const truss = (joints: Joint[], members: string): Truss => ({
  E: 200,
  A: 1000,
  joints,
  members: members.split(' ').map((pair) => ({ from: pair[0]!, to: pair[1]! })),
})

/** Typical coursework trusses. The first one is open when Truss is chosen. */
export const TRUSS_EXAMPLES: { name: string; project: Truss }[] = [
  {
    name: 'Triangle',
    project: truss(
      [at('A', 0, 0, { support: 'pin' }), at('B', 4, 0, { support: 'roller' }), at('C', 2, 1.5, { down: 12 })],
      'AB AC BC',
    ),
  },
]
