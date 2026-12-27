// When a drawing counts as zoomed out, and what that changes besides the look.
import { describe, expect, it } from 'vitest'
import { inFull, isBeamCrowded, thinner } from '../src/ui/crowding'
import { writeLabels, type Label } from '../src/ui/labels'
import { fitView, isZoomedOut, partAt, type Sketch, type View } from '../src/ui/trussView'

/** Joints in a row, `apart` metres from each other, joined up. */
const row = (count: number, apart: number): Sketch => ({
  joints: Array.from({ length: count }, (_, n) => ({ name: `J${n}`, x: n * apart, y: 0 })),
  members: Array.from({ length: count - 1 }, (_, n) => ({ from: `J${n}`, to: `J${n + 1}` })),
})

/** One pixel to the metre, with y upwards from the middle. */
const metrePx: View = {
  width: 400,
  height: 400,
  scale: 1,
  toPx: ({ x, y }) => ({ x, y: 200 - y }),
  toMetres: ({ x, y }) => ({ x, y: 200 - y }),
}

describe('isZoomedOut', () => {
  it('is so once a typical member is under 28 px long', () => {
    // 2 m members: 27.8 px at 13.9 px/m and 28 px at 14.
    expect(isZoomedOut(row(5, 2), 13.9)).toBe(true)
    expect(isZoomedOut(row(5, 2), 14)).toBe(false)
  })

  it('goes by the middle length, not the shortest or longest', () => {
    const sketch = row(4, 10)
    // Lengths 1, 10 and 10 m: the middle one is 10.
    sketch.joints = sketch.joints.map((joint, n) => ({ ...joint, x: [0, 1, 11, 21][n]! }))
    expect(isZoomedOut(sketch, 3)).toBe(false)
    expect(isZoomedOut(sketch, 2.7)).toBe(true)
  })

  it('notices joints that have moved and members that were added', () => {
    const sketch = row(3, 100)
    expect(isZoomedOut(sketch, 1)).toBe(false)
    const moved = { ...sketch, joints: sketch.joints.map((joint) => ({ ...joint, x: joint.x / 10 })) }
    expect(isZoomedOut(moved, 1)).toBe(true)
    expect(isZoomedOut({ joints: sketch.joints, members: [] }, 0.001)).toBe(false)
  })

  it('leaves a small truss on a phone alone', () => {
    // 3 m panels on a canvas 320 px wide.
    const sketch = row(5, 3)
    expect(isZoomedOut(sketch, fitView(sketch, 320, 600).scale)).toBe(false)
  })
})

describe('partAt when zoomed out', () => {
  it('reaches a member between two close joints', () => {
    // 20 px members: a joint answers within 5 px of it, and the member in between.
    const sketch = row(5, 20)
    expect(partAt(sketch, metrePx, { x: 24, y: 200 })).toEqual({ kind: 'joint', name: 'J1' })
    expect(partAt(sketch, metrePx, { x: 30, y: 200 })).toEqual({ kind: 'member', from: 'J1', to: 'J2' })
  })

  it('takes the nearest member, not the first within reach', () => {
    // Two levels of 20 px members, 6 px apart.
    const low = row(3, 20)
    const sketch: Sketch = {
      joints: [...low.joints, ...low.joints.map((j) => ({ ...j, name: `${j.name}up`, y: 6 }))],
      members: [...low.members, ...low.members.map((m) => ({ from: `${m.from}up`, to: `${m.to}up` }))],
    }
    expect(partAt(sketch, metrePx, { x: 30, y: 195 })).toEqual({ kind: 'member', from: 'J1up', to: 'J2up' })
  })
})

describe('inFull', () => {
  it('is the selected joint, the ends of the selected member and where a member starts', () => {
    expect(inFull(null)).toEqual(new Set())
    expect(inFull({ kind: 'joint', name: 'A' }, 'C')).toEqual(new Set(['A', 'C']))
    expect(inFull({ kind: 'member', from: 'A', to: 'B' })).toEqual(new Set(['A', 'B']))
  })
})

describe('thinner', () => {
  it('keeps places at least 6 px apart', () => {
    const isFree = thinner()
    const taken = Array.from({ length: 101 }, (_, x) => x).filter((x) => isFree({ x, y: 0 }))
    expect(taken).toEqual([0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60, 66, 72, 78, 84, 90, 96])
    // Near in both directions, or far enough in one.
    expect(isFree({ x: 3, y: 4 })).toBe(false)
    expect(isFree({ x: 3, y: 6 })).toBe(true)
  })
})

describe('isBeamCrowded', () => {
  it('is so when supports and loads average under 3 px apart', () => {
    const beam = { length: 1, E: 1, I: 1, supports: Array(20).fill({ type: 'pin', x: 0 }), loads: Array(10).fill({}) }
    expect(isBeamCrowded(beam, 90)).toBe(false)
    expect(isBeamCrowded(beam, 89)).toBe(true)
  })
})

describe('writeLabels', () => {
  function written(labels: Label[], most: number): string[] {
    const words: string[] = []
    const ctx = {
      measureText: () => ({ width: 30 }),
      fillRect: () => {},
      strokeText: () => {},
      fillText: (text: string) => words.push(text),
    } as unknown as CanvasRenderingContext2D
    writeLabels(ctx, { width: 1000 }, labels, [], most)
    return words
  }
  const label = (name: string, size: number, x: number): Label => ({
    words: () => name,
    colour: '#000',
    size,
    spots: (width) => [{ x, y: 100, halfWidth: width / 2, halfHeight: 8 }],
  })

  it('writes the largest that find a clear spot, up to the number asked', () => {
    // "b" is on top of "a", so the next largest takes its turn.
    const labels = [label('d', 1, 400), label('a', 9, 100), label('c', 3, 300), label('b', 5, 100)]
    expect(written(labels, 2)).toEqual(['a', 'c'])
  })

  it('always writes those of the selected part, and does not count them', () => {
    const labels = [label('a', 9, 100), label('chosen', Infinity, 100), label('also', Infinity, 100), label('c', 3, 300)]
    expect(written(labels, 1)).toEqual(['chosen', 'also', 'c'])
  })

  it('does not make the words of labels past the number asked', () => {
    let made = 0
    const labels = Array.from({ length: 100 }, (_, n) => ({ ...label('x', n, 50 + (n % 19) * 50), words: () => String(++made) }))
    written(labels, 3)
    expect(made).toBe(3)
  })
})
