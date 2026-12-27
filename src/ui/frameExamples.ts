import type { Frame, FrameJoint } from '../solver'

const at = (name: string, x: number, y: number, support: FrameJoint['support'] = null): FrameJoint => ({
  name,
  x,
  y,
  support,
})
const member = (from: string, to: string) => ({ from, to, group: 'Main', releaseFrom: false, releaseTo: false })

/** The first one is open when Frame is chosen. */
export const FRAME_EXAMPLES: { name: string; project: Frame }[] = [
  {
    name: 'Portal',
    project: {
      joints: [at('A', 0, 0, 'pin'), at('B', 0, 4), at('C', 6, 4), at('D', 6, 0, 'pin')],
      members: [member('A', 'B'), member('B', 'C'), member('C', 'D')],
      groups: [{ name: 'Main', E: 200, A: 0.01, I: 1e-4 }],
      cases: [{ name: 'Dead', loads: [{ type: 'uniform', from: 'B', to: 'C', right: 0, down: 10 }] }],
      combinations: [],
    },
  },
]
