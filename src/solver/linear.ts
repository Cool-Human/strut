export type LinearResult =
  | { ok: true; x: number[] }
  /** A way the unknowns can move that meets no resistance. */
  | { ok: false; motion: number[] }

/**
 * Gaussian elimination for a symmetric positive-definite matrix. A pivot that
 * vanishes next to its original diagonal means the matrix is singular.
 *
 * In a large mechanism, rounding can leave a small pivot that is not quite
 * zero. With `checkMotion`, a suspiciously small pivot is tested by how much
 * the matrix resists the motion that goes with it.
 */
export function solveLinear(A: number[][], b: number[], checkMotion = false): LinearResult {
  const n = b.length
  const diagonal = A.map((row, i) => row[i]!)
  for (let p = 0; p < n; p++) {
    const pivot = A[p]![p]!
    const isZero = !(pivot > 1e-12 * diagonal[p]!)
    if (isZero || (checkMotion && pivot < 1e-6 * diagonal[p]!)) {
      const motion = freeMotion(A, p)
      const resistance = motion.reduce((sum, m, i) => sum + diagonal[i]! * m * m, 0)
      if (isZero || pivot < 1e-13 * resistance) return { ok: false, motion }
    }
    for (let r = p + 1; r < n; r++) {
      const factor = A[r]![p]! / pivot
      if (factor === 0) continue
      for (let c = p; c < n; c++) A[r]![c]! -= factor * A[p]![c]!
      b[r]! -= factor * b[p]!
    }
  }
  return { ok: true, x: substituteBack(A, b, n) }
}

/** Moves unknown p by one and lets the ones already eliminated follow it. */
function freeMotion(A: number[][], p: number): number[] {
  const x = substituteBack(A, A.map((row) => -row[p]!), p)
  x[p] = 1
  return x
}

/** Solves the first `count` rows, already eliminated, from the last one up. */
function substituteBack(A: number[][], b: number[], count: number): number[] {
  const x = new Array<number>(b.length).fill(0)
  for (let r = count - 1; r >= 0; r--) {
    let sum = b[r]!
    for (let c = r + 1; c < count; c++) sum -= A[r]![c]! * x[c]!
    x[r] = sum / A[r]![r]!
  }
  return x
}
