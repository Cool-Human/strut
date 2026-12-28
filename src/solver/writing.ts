// Helpers for the written working. In the text, an underscore marks a
// subscript: R_A, F_AB, A_x.
import { format } from './format'

export type WorkingBlock =
  | { kind: 'text'; text: string }
  | { kind: 'equation'; text: string }
  | { kind: 'table'; caption: string; columns: string[]; rows: { name: string; cells: string[] }[] }

export interface WorkingStep {
  title: string
  blocks: WorkingBlock[]
}

export const text = (words: string): WorkingBlock => ({ kind: 'text', text: words })
export const equation = (words: string): WorkingBlock => ({ kind: 'equation', text: words })

export interface Term {
  value: number
  /** What the size is multiplied by, such as " × 3" or "x". */
  tail?: string
}

/** Writes "8x − 12(x − 2)": signs between terms, zero terms left out. */
export function sum(terms: Term[]): string {
  let written = ''
  for (const { value, tail = '' } of terms) {
    const size = format(Math.abs(value))
    if (size === '0') continue
    const sign = value < 0 ? '−' : written ? '+' : ''
    written += written ? ` ${sign} ${size}${tail}` : `${sign}${size}${tail}`
  }
  return written || '0'
}

/** Adds known terms after an unknown: "R_B × 6" and [−36] gives "R_B × 6 − 36". */
export function after(unknown: string, terms: Term[]): string {
  const known = sum(terms)
  if (known === '0') return unknown
  return known.startsWith('−') ? `${unknown} − ${known.slice(1)}` : `${unknown} + ${known}`
}

/** A cos or sin to three decimals. */
export const ratio = (value: number) => {
  const size = String(Number(Math.abs(value).toFixed(3)))
  return value < 0 && size !== '0' ? `−${size}` : size
}
