// Values written on a drawing without covering each other.

import { Boxes } from './boxes'
import { text, type Context } from './draw'
import { overlaps, type LabelBox } from './frameDiagrams'
import type { View } from './trussView'

export interface Label {
  /** Made only if the label is tried, as most of a large frame's are not. */
  words: () => string
  colour: string
  size: number
  /** Tried in turn until one is clear. */
  spots: (width: number) => LabelBox[]
}

/**
 * Writes labels largest first, skipping any with no clear spot, until `most`
 * are written. Those of infinite size are written whatever is in the way.
 */
export function writeLabels(ctx: Context, view: Pick<View, 'width'>, labels: Label[], taken: LabelBox[], most = Infinity) {
  const used = new Boxes<LabelBox>(64, 16)
  const use = (box: LabelBox) =>
    used.add(box, box.x - box.halfWidth, box.x + box.halfWidth, box.y - box.halfHeight, box.y + box.halfHeight)
  const isClear = (spot: LabelBox) =>
    !used.some(
      spot.x - spot.halfWidth - 2,
      spot.x + spot.halfWidth + 2,
      spot.y - spot.halfHeight,
      spot.y + spot.halfHeight,
      (other) => overlaps(spot, other),
    )
  taken.forEach(use)
  // The same words come up again and again on a large frame.
  const widths = new Map<string, number>()
  const widthOf = (words: string) => {
    let width = widths.get(words)
    if (width === undefined) widths.set(words, (width = ctx.measureText(words).width))
    return width
  }
  let written = 0
  for (const { words, colour, size, spots } of labels.sort((a, b) => (a.size === b.size ? 0 : b.size - a.size))) {
    const isForced = size === Infinity
    if (!isForced && written >= most) break
    const say = words()
    ctx.font = '600 13px system-ui, sans-serif'
    const tries = spots(widthOf(say)).map((spot) => ({
      ...spot,
      x: Math.min(Math.max(spot.x, spot.halfWidth + 4), view.width - spot.halfWidth - 4),
    }))
    const box = tries.find(isClear) ?? (isForced ? tries[0] : undefined)
    if (!box) continue
    if (!isForced) written++
    use(box)
    text(ctx, say, box.x, box.y, { colour, bold: true })
  }
}
