import type { Frame, FrameBar, FrameJoint, FrameLoad } from '../solver'

const at = (name: string, x: number, y: number, support: FrameJoint['support'] = null): FrameJoint => ({
  name,
  x,
  y,
  support,
})
const member = (from: string, to: string, group = 'Main'): FrameBar => ({
  from,
  to,
  group,
  releaseFrom: false,
  releaseTo: false,
})
/** Hinged at both ends. */
const tie = (from: string, to: string, group: string): FrameBar => ({
  ...member(from, to, group),
  releaseFrom: true,
  releaseTo: true,
})
const force = (joint: string, right: number, down: number): FrameLoad => ({
  type: 'joint',
  joint,
  right,
  down,
  moment: 0,
})
const uniform = (from: string, to: string, right: number, down: number): FrameLoad => ({
  type: 'uniform',
  from,
  to,
  right,
  down,
})

/**
 * The first one is open when Frame is chosen. Combinations are plain sums:
 * factors are for the engineer to choose.
 */
export const FRAME_EXAMPLES: { name: string; project: Frame }[] = [
  {
    name: 'Portal',
    project: {
      joints: [at('A', 0, 0, 'pin'), at('B', 0, 4), at('C', 6, 4), at('D', 6, 0, 'pin')],
      members: [member('A', 'B'), member('B', 'C'), member('C', 'D')],
      groups: [{ name: 'Main', E: 200, A: 0.01, I: 1e-4 }],
      cases: [
        { name: 'Dead', loads: [uniform('B', 'C', 0, 10)] },
        { name: 'Wind', loads: [force('B', 12, 0)] },
      ],
      combinations: [{ name: 'Dead + Wind', factors: [1, 1] }],
    },
  },
  {
    name: 'Pipe rack bent',
    project: {
      joints: [
        at('A', 0, 0, 'fixed'),
        at('B', 0, 4),
        at('C', 0, 7),
        at('D', 6, 7),
        at('E', 6, 4),
        at('F', 6, 0, 'fixed'),
      ],
      members: [
        member('A', 'B', 'Columns'),
        member('B', 'C', 'Columns'),
        member('C', 'D', 'Beams'),
        member('D', 'E', 'Columns'),
        member('E', 'F', 'Columns'),
        member('B', 'E', 'Beams'),
      ],
      groups: [
        { name: 'Columns', E: 200, A: 0.0075, I: 1.2e-4 },
        { name: 'Beams', E: 200, A: 0.006, I: 9e-5 },
      ],
      cases: [
        { name: 'Dead', loads: [uniform('B', 'E', 0, 3), uniform('C', 'D', 0, 3)] },
        { name: 'Pipes', loads: [uniform('B', 'E', 0, 12), uniform('C', 'D', 0, 8)] },
        {
          name: 'Wind',
          loads: [uniform('A', 'B', 1.5, 0), uniform('B', 'C', 1.5, 0), force('B', 6, 0), force('C', 4, 0)],
        },
      ],
      combinations: [
        { name: 'Dead + Pipes', factors: [1, 1, 0] },
        { name: 'Dead + Pipes + Wind', factors: [1, 1, 1] },
      ],
    },
  },
  {
    name: 'Conveyor trestle',
    project: {
      joints: [
        at('A', 0, 0, 'pin'),
        at('B', 5, 0, 'pin'),
        at('C', 0.5, 4),
        at('D', 4.5, 4),
        at('E', 1, 8),
        at('F', 4, 8),
      ],
      members: [
        member('A', 'C', 'Legs'),
        member('C', 'E', 'Legs'),
        member('B', 'D', 'Legs'),
        member('D', 'F', 'Legs'),
        tie('C', 'D', 'Bracing'),
        tie('E', 'F', 'Bracing'),
        tie('A', 'D', 'Bracing'),
        tie('C', 'F', 'Bracing'),
      ],
      groups: [
        { name: 'Legs', E: 200, A: 0.006, I: 6e-5 },
        { name: 'Bracing', E: 200, A: 0.002, I: 5e-6 },
      ],
      cases: [
        { name: 'Dead', loads: [force('E', 0, 30), force('F', 0, 30)] },
        { name: 'Belt', loads: [force('E', 0, 45), force('F', 0, 45)] },
        { name: 'Wind', loads: [force('E', 10, 0), force('C', 4, 0)] },
      ],
      combinations: [
        { name: 'Dead + Belt', factors: [1, 1, 0] },
        { name: 'Dead + Belt + Wind', factors: [1, 1, 1] },
      ],
    },
  },
]
