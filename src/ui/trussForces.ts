import { format } from '../solver/format'
import type { TrussSolution } from '../solver'

export type ForceKind = 'tension' | 'compression' | 'zero'

/** Colours that stay apart for colour-blind readers. Labels say the same. */
export const FORCE_COLOURS: Record<ForceKind, string> = {
  tension: '#1d5fd1',
  compression: '#c01648',
  zero: '#646c74',
}

/** Anything smaller is rounding, not a force. */
export const forceKind = (force: number): ForceKind =>
  Math.abs(force) < 5e-7 ? 'zero' : force > 0 ? 'tension' : 'compression'

const LETTERS: Record<ForceKind, string> = { tension: ' T', compression: ' C', zero: '' }

/** "8 T", "−10 C" or "0". */
export const forceLabel = (force: number, unit = '') => `${format(force)}${unit}${LETTERS[forceKind(force)]}`

export const movement = ({ right, up }: { right: number; up: number }) => Math.hypot(right, up)

/** A round number that makes the largest movement easy to see. */
export const exaggeration = (solution: TrussSolution, pixelsPerMetre: number) =>
  // Not Math.max(...), which runs out of stack on a very large truss.
  roundScale(solution.displacements.reduce((most, move) => Math.max(most, movement(move)), 0), pixelsPerMetre)

/** The same for a largest movement given in metres. */
export function roundScale(largest: number, pixelsPerMetre: number): number {
  if (largest === 0) return 1
  const wanted = 32 / (largest * pixelsPerMetre)
  // A movement too small to divide by.
  if (!Number.isFinite(wanted)) return 1
  const power = 10 ** Math.floor(Math.log10(wanted))
  const round = [5, 2, 1].find((n) => n * power <= wanted) ?? 1
  return Math.max(1, round * power)
}
