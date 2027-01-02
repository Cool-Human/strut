// Splits a .std file into lines of words.

export interface Line {
  /** The number of its first line in the file, from 1. */
  at: number
  text: string
}

/** Whole lines, with comments and blanks left out and continued lines joined. */
export function readLines(contents: string): Line[] {
  const lines: Line[] = []
  let open: Line | null = null
  contents
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .forEach((raw, n) => {
      const text = raw.trim()
      // A comment between two parts of a continued line does not end it.
      if (text === '' || text.startsWith('*')) return
      const isContinued = text === '-' || /\s-$/.test(text)
      const part = isContinued ? text.slice(0, -1).trim() : text
      const line: Line = open ? { at: open.at, text: `${open.text} ${part}` } : { at: n + 1, text: part }
      if (isContinued) open = line
      else {
        lines.push(line)
        open = null
      }
    })
  if (open) lines.push(open)
  return lines
}

export const wordsOf = (text: string) => text.split(/\s+/).filter((word) => word !== '')

/** Semicolons separate data items. */
export const itemsOf = (text: string) => text.split(';').map(wordsOf).filter((words) => words.length > 0)

/**
 * Whether a word is one of these keywords, whole or cut short to no fewer than
 * three letters.
 */
export function is(word: string | undefined, ...keywords: string[]): boolean {
  if (word === undefined) return false
  const upper = word.toUpperCase()
  return keywords.some((full) => upper === full || (upper.length >= 3 && full.startsWith(upper)))
}

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(E[+-]?\d+)?$/i

/** A number, or null if the word is anything else. */
export function numberIn(word: string | undefined): number | null {
  if (word === undefined || !NUMBER.test(word)) return null
  const value = Number(word)
  return Number.isFinite(value) ? value : null
}

/** A joint, member or load number. */
export function idIn(word: string | undefined): number | null {
  if (word === undefined || !/^\d{1,9}$/.test(word)) return null
  const id = Number(word)
  return id > 0 ? id : null
}
