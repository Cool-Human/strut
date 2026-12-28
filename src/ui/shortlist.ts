// Long side lists show only their first items.
import { format } from '../solver/format'

export const LISTED = 100

/**
 * The first items of a list, with where each one is in it. The selected item is
 * always among them, first if it is further on.
 */
export function shortlist<T>(items: readonly T[], selected = -1): { item: T; index: number }[] {
  const listed = items.slice(0, LISTED).map((item, index) => ({ item, index }))
  if (selected < LISTED) return listed
  return [{ item: items[selected]!, index: selected }, ...listed.slice(0, -1)]
}

export const showing = (total: number) => `Showing ${LISTED} of ${format(total)}.`
export const showingDrawn = (total: number) => `${showing(total)} Click one on the drawing to open it here.`
