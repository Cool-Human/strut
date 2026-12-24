import type { Load } from './types'

/** [Vi, Mi, Vj, Mj]: upward and anticlockwise positive. */
export type EndForces = [number, number, number, number]

/**
 * Forces the ends of a fully fixed member exert on it to hold it still under
 * one load. Load positions are measured from the member's start.
 */
export function fixedEndForces(load: Load, L: number): EndForces {
  switch (load.type) {
    case 'point': {
      const { P, x: a } = load
      const b = L - a
      return [
        (P * b * b * (L + 2 * a)) / L ** 3,
        (P * a * b * b) / L ** 2,
        (P * a * a * (L + 2 * b)) / L ** 3,
        (-P * a * a * b) / L ** 2,
      ]
    }
    case 'udl': {
      // The point-load results integrated from start to end.
      const { w, start, end } = load
      const between = (f: (a: number) => number) => w * (f(end) - f(start))
      const Vi = between((a) => a - a ** 3 / L ** 2 + a ** 4 / (2 * L ** 3))
      return [
        Vi,
        between((a) => a ** 2 / 2 - (2 * a ** 3) / (3 * L) + a ** 4 / (4 * L ** 2)),
        w * (end - start) - Vi,
        -between((a) => a ** 3 / (3 * L) - a ** 4 / (4 * L ** 2)),
      ]
    }
    case 'moment': {
      const { M, x: a } = load
      const b = L - a
      const V = (6 * M * a * b) / L ** 3
      return [V, (M * b * (2 * a - b)) / L ** 2, -V, (M * a * (2 * b - a)) / L ** 2]
    }
  }
}
