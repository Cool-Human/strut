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
  {
    name: 'King post',
    project: truss(
      [
        at('A', 0, 0, { support: 'pin' }),
        at('B', 6, 0, { support: 'roller' }),
        at('C', 3, 2, { down: 10 }),
        at('D', 3, 0),
      ],
      'AD DB AC CB CD',
    ),
  },
  {
    name: 'Wall bracket',
    project: truss(
      [at('A', 0, 0, { support: 'pin' }), at('B', 0, 3, { support: 'pin' }), at('C', 4, 0, { down: 9 })],
      'AC BC',
    ),
  },
  {
    name: 'Pratt truss',
    project: truss(
      [
        at('A', 0, 0, { support: 'pin' }),
        at('B', 3, 0, { down: 10 }),
        at('C', 6, 0, { down: 20 }),
        at('D', 9, 0, { down: 10 }),
        at('E', 12, 0, { support: 'roller' }),
        at('F', 3, 4),
        at('G', 6, 4),
        at('H', 9, 4),
      ],
      'AB BC CD DE FG GH AF BF FC CG CH DH HE',
    ),
  },
  {
    name: 'Three hangers',
    project: truss(
      [
        at('P', -3, 4, { support: 'pin' }),
        at('Q', 0, 4, { support: 'pin' }),
        at('R', 3, 4, { support: 'pin' }),
        at('J', 0, 0, { down: 50.6 }),
      ],
      'PJ QJ RJ',
    ),
  },
]
