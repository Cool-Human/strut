import { describe, expect, it } from 'vitest'
import { addLoad, addSupport, dragTo, emptyBeam, removeItem, setLength, snap } from '../src/ui/edits'
import { format } from '../src/solver/format'
import { Editor } from '../src/ui/editor.svelte'
import { change, redo, settle, startHistory, undo } from '../src/ui/history'
import { beam, pin, point, roller, udl } from './helpers'

describe('history', () => {
  it('undoes and redoes, and a new change clears redo', () => {
    let h = change(change(startHistory(1), 2), 3)
    h = undo(undo(h))
    expect(h.present).toBe(1)
    expect(undo(h).present).toBe(1)
    h = redo(h)
    expect(h.present).toBe(2)
    expect(redo(change(h, 9)).present).toBe(9)
  })

  it('undoes a whole drag at once, but keeps two drags apart', () => {
    let h = startHistory(0)
    for (const x of [1, 2, 3]) h = change(h, x, 'drag')
    h = settle(h)
    for (const x of [4, 5]) h = change(h, x, 'drag')
    expect(undo(h).present).toBe(3)
    expect(undo(undo(h)).present).toBe(0)
  })
})

describe('unsaved work', () => {
  const saved = beam(6, [pin(0), roller(6)], [point(3, 12)])

  it('starts clean, notices a change, and is clean again once saved', () => {
    const editor = new Editor(saved)
    expect(editor.hasUnsavedWork).toBe(false)
    editor.change(addLoad(saved, 'point'))
    expect(editor.hasUnsavedWork).toBe(true)
    editor.markSafe(editor.beam)
    expect(editor.hasUnsavedWork).toBe(false)
    editor.undo()
    editor.undo()
    expect(editor.hasUnsavedWork).toBe(false)
  })

  it('is clean after undoing every change, and after opening something else', () => {
    const editor = new Editor(saved)
    editor.change(addLoad(saved, 'moment'))
    editor.undo()
    expect(editor.hasUnsavedWork).toBe(false)
    editor.redo()
    expect(editor.hasUnsavedWork).toBe(true)
    editor.load(emptyBeam())
    expect(editor.hasUnsavedWork).toBe(false)
    editor.undo()
    expect(editor.hasUnsavedWork).toBe(true)
  })
})

describe('edits', () => {
  it('snaps to a tidy grid and to the far end', () => {
    expect(snap(0.31, 6)).toBe(0.3)
    expect(snap(-1, 6)).toBe(0)
    expect(snap(6.24, 6.25)).toBe(6.25)
  })

  it('adds supports at the ends first, then in between', () => {
    const b = addSupport(addSupport(addSupport(emptyBeam(), 'pin'), 'roller'), 'roller')
    expect(b.supports.map((s) => s.x)).toEqual([0, 6, 3])
  })

  it('does not add one point load on top of another', () => {
    const b = addLoad(addLoad(emptyBeam(), 'point'), 'point')
    expect(b.loads).toEqual([point(3, 10), point(1.5, 10)])
  })

  it('drags a load, and keeps a distributed load on the beam', () => {
    const b = beam(6, [], [point(3, 12), udl(1, 3, 5)])
    const drag = (index: number, part: 'whole' | 'start' | 'end', x: number) =>
      dragTo(b, { kind: 'load', index, part, offset: 0 }, x).loads[index]
    expect(drag(0, 'whole', 2.04)).toEqual(point(2, 12))
    expect(drag(1, 'whole', 9)).toEqual(udl(4, 6, 5))
    expect(drag(1, 'end', 4.5)).toEqual(udl(1, 4.5, 5))
    expect(drag(1, 'end', 0)).toEqual(udl(1, 1.1, 5))
    expect(drag(1, 'start', 5)).toEqual(udl(2.9, 3, 5))
  })

  it('changes length without stranding anything off the beam', () => {
    const b = beam(6, [pin(0), roller(6)], [point(5, 1), udl(0, 6, 2)])
    expect(setLength(b, 4)).toMatchObject({
      supports: [pin(0), roller(4)],
      loads: [point(4, 1), udl(0, 4, 2)],
    })
    expect(setLength(b, 8).supports[1]!.x).toBe(8)
    expect(setLength(beam(6, [], [udl(5, 6, 2)]), 3).loads[0]).toEqual(udl(2, 3, 2))
  })

  it('removes one item', () => {
    expect(removeItem(beam(6, [pin(0), roller(6)], []), { kind: 'support', index: 0 }).supports).toEqual([roller(6)])
  })
})

it('rounds equal values the same way despite floating-point dust', () => {
  expect(format(10.875 - 2e-15)).toBe('10.88')
  expect(format(10.875 + 2e-15)).toBe('10.88')
  expect(format(-(10.875 - 2e-15))).toBe('−10.88')
})

it('formats numbers for reading', () => {
  expect([1e-12, 8, -8.3333, 0.0123, 20000, -0.5].map(format)).toEqual(['0', '8', '−8.33', '0.012', '20,000', '−0.5'])
})
