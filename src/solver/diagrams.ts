import type { Extreme, Extremes, PointValues, Segment } from './types'

export function evaluate(segment: Segment, x: number, EI: number): PointValues & { slope: number } {
  const { x0, V0, M0, slope0, y0, w } = segment
  const s = x - x0
  return {
    V: V0 - w * s,
    M: M0 + V0 * s - (w * s ** 2) / 2,
    slope: slope0 + (M0 * s + (V0 * s ** 2) / 2 - (w * s ** 3) / 6) / EI,
    y: y0 + slope0 * s + ((M0 * s ** 2) / 2 + (V0 * s ** 3) / 6 - (w * s ** 4) / 24) / EI,
  }
}

/** Values just left and just right of x. They differ only where there is a jump. */
export function valuesAt(segments: Segment[], EI: number, x: number): { left: PointValues; right: PointValues } {
  const pick = (segment: Segment): PointValues => {
    const { V, M, y } = evaluate(segment, x, EI)
    return { V, M, y }
  }
  const { before, after } = segmentsAt(segments, x)
  const left = before && pick(before)
  const right = after && pick(after)
  if (!left && !right) throw new RangeError(`x = ${x} is not on the beam`)
  // Outside the beam there is no shear or moment.
  return {
    left: left ?? { V: 0, M: 0, y: right!.y },
    right: right ?? { V: 0, M: 0, y: left!.y },
  }
}

/** The segments ending at or passing x, and starting at or passing x. */
export function segmentsAt<T extends Segment>(segments: T[], x: number): { before?: T; after?: T } {
  // Segments join end to end, so halve the list down to the one holding x.
  let low = 0
  let high = segments.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (x <= segments[middle]!.x1) high = middle
    else low = middle + 1
  }
  const first = segments[low]
  const next = segments[low + 1]
  return {
    before: first && x > first.x0 && x <= first.x1 ? first : undefined,
    after: [first, next].find((s) => s && x >= s.x0 && x < s.x1),
  }
}

export function findExtremes(segments: Segment[], EI: number): Extremes {
  const shears: Extreme[] = []
  const moments: Extreme[] = []
  const deflections: Extreme[] = []

  for (const segment of segments) {
    const { x0, x1, V0, w } = segment
    const at = (x: number) => evaluate(segment, x, EI)
    const candidates = [x0, x1]
    // Moment peaks inside a segment where shear passes through zero.
    if (w !== 0) candidates.push(x0 + V0 / w)
    for (const x of candidates) {
      if (x < x0 || x > x1) continue
      shears.push({ x, value: at(x).V })
      moments.push({ x, value: at(x).M })
    }
    for (const x of [x0, x1, ...zeroSlopes(segment, EI)]) deflections.push({ x, value: at(x).y })
  }

  // Ignore rounding noise, so equal peaks report the leftmost one.
  const pick = (points: Extreme[], score: (value: number) => number) => {
    // Not Math.max(...), which runs out of stack on a very long beam.
    const noise = 1e-9 * points.reduce((most, p) => Math.max(most, Math.abs(p.value)), 0)
    return points.reduce((best, p) => (score(p.value) > score(best.value) + noise ? p : best))
  }
  return {
    maxV: pick(shears, (v) => v),
    minV: pick(shears, (v) => -v),
    maxM: pick(moments, (v) => v),
    minM: pick(moments, (v) => -v),
    deflection: pick(deflections, Math.abs),
  }
}

/**
 * Slope only turns round where moment is zero, so between those points it is
 * monotonic and each sign change can be found by bisection.
 */
function zeroSlopes(segment: Segment, EI: number): number[] {
  const { x0, x1, V0, M0, w } = segment
  const slope = (x: number) => evaluate(segment, x, EI).slope
  const turns = quadraticRoots(-w / 2, V0, M0)
    .map((s) => x0 + s)
    .filter((x) => x > x0 && x < x1)
  const ends = [x0, ...turns.sort((a, b) => a - b), x1]

  return ends.slice(1).flatMap((end, n) => {
    let low = ends[n]!
    let high = end
    if (Math.sign(slope(low)) * Math.sign(slope(high)) >= 0) return []
    const rising = slope(high) > 0
    for (let step = 0; step < 60; step++) {
      const middle = (low + high) / 2
      if (slope(middle) > 0 === rising) high = middle
      else low = middle
    }
    return [(low + high) / 2]
  })
}

export function quadraticRoots(a: number, b: number, c: number): number[] {
  if (a === 0) return b === 0 ? [] : [-c / b]
  const d = b * b - 4 * a * c
  if (d < 0) return []
  // This form avoids subtracting two nearly equal numbers.
  const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(d)) / 2
  return q === 0 ? [0] : [q / a, c / q]
}
