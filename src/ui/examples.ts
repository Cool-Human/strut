import type { Beam } from '../solver'

const standard = { E: 200, I: 1e-4 }

/** Typical coursework beams. The first one is open when the app starts. */
export const EXAMPLES: { name: string; beam: Beam }[] = [
  {
    name: 'Point load',
    beam: {
      ...standard,
      length: 6,
      supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 6 }],
      loads: [{ type: 'point', x: 2, P: 12 }],
    },
  },
  {
    name: 'Distributed load',
    beam: {
      ...standard,
      length: 4,
      supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 4 }],
      loads: [{ type: 'udl', start: 0, end: 4, w: 10 }],
    },
  },
  {
    name: 'Cantilever',
    beam: {
      ...standard,
      length: 3,
      supports: [{ type: 'fixed', x: 0 }],
      loads: [{ type: 'point', x: 3, P: 5 }],
    },
  },
  {
    name: 'Overhang',
    beam: {
      ...standard,
      length: 6,
      supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 4 }],
      loads: [{ type: 'udl', start: 0, end: 4, w: 10 }, { type: 'point', x: 6, P: 10 }],
    },
  },
  {
    name: 'Propped cantilever',
    beam: {
      ...standard,
      length: 4,
      supports: [{ type: 'fixed', x: 0 }, { type: 'roller', x: 4 }],
      loads: [{ type: 'udl', start: 0, end: 4, w: 8 }],
    },
  },
  {
    name: 'Two spans',
    beam: {
      ...standard,
      length: 8,
      supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 4 }, { type: 'roller', x: 8 }],
      loads: [{ type: 'udl', start: 0, end: 8, w: 10 }],
    },
  },
]
