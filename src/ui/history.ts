export interface History<T> {
  past: T[]
  present: T
  future: T[]
  /** Changes in a row with the same tag undo together, such as one drag. */
  tag: string | null
}

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], tag: null })

export function change<T>(history: History<T>, next: T, tag: string | null = null): History<T> {
  if (next === history.present) return history
  const continues = tag !== null && tag === history.tag
  return {
    past: continues ? history.past : [...history.past, history.present],
    present: next,
    future: [],
    tag,
  }
}

/** Ends a run of tagged changes, so the next one is its own undo step. */
export const settle = <T>(history: History<T>): History<T> => ({ ...history, tag: null })

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1)
  if (previous === undefined) return history
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    tag: null,
  }
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future
  if (next === undefined) return history
  return { past: [...history.past, history.present], present: next, future: rest, tag: null }
}
