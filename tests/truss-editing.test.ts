import { describe, expect, it } from 'vitest'
import {
  addJoint,
  addJointLoad,
  addMember,
  emptyTruss,
  moveJoint,
  removePart,
  snapPoint,
  toggleSupport,
} from '../src/ui/trussEdits'
import { TrussEditor } from '../src/ui/trussEditor.svelte'
import { fitView, keepOrFit, partAt } from '../src/ui/trussView'
import { bar, joint, load, truss } from './truss-helpers'

describe('truss edits', () => {
  const line = truss([joint('A', 0, 0), joint('B', 4, 0)], [bar('A', 'B')])

  it('snaps to the half-metre grid', () => {
    expect(snapPoint({ x: 1.74, y: -0.1 })).toEqual({ x: 1.5, y: 0 })
    expect(snapPoint({ x: 1.76, y: 2.3 })).toEqual({ x: 2, y: 2.5 })
  })

  it('names joints in order and reuses a letter that was freed', () => {
    let t = emptyTruss()
    for (const x of [0, 1, 2]) t = addJoint(t, { x, y: 0 }).truss
    expect(t.joints.map((j) => j.name)).toEqual(['A', 'B', 'C'])
    t = removePart(t, { kind: 'joint', name: 'B' })
    expect(t.joints.map((j) => j.name)).toEqual(['A', 'C'])
    expect(addJoint(t, { x: 5, y: 0 }).name).toBe('B')
  })

  it('splits a member when a joint is placed on it', () => {
    expect(addJoint(line, { x: 1, y: 0 }).truss.members).toEqual([bar('A', 'C'), bar('C', 'B')])
    expect(addJoint(line, { x: 1, y: 1 }).truss.members).toEqual([bar('A', 'B')])
  })

  it('connects through joints on the way, and never twice', () => {
    const row = truss([joint('A', 0, 0), joint('B', 4, 0), joint('C', 3, 0), joint('D', 1, 0)], [bar('C', 'D')])
    expect(addMember(row, 'A', 'B').members).toEqual([bar('C', 'D'), bar('A', 'D'), bar('C', 'B')])
    expect(addMember(line, 'B', 'A')).toBe(line)
  })

  it('deletes the members that end at a deleted joint', () => {
    expect(removePart(line, { kind: 'joint', name: 'A' })).toMatchObject({ joints: [{ name: 'B' }], members: [] })
    expect(removePart(line, { kind: 'member', from: 'B', to: 'A' }).members).toEqual([])
  })

  it('will not move one joint onto another', () => {
    expect(moveJoint(line, 'A', { x: 4, y: 0 })).toBe(line)
    expect(moveJoint(line, 'A', { x: 1, y: 2 }).joints[0]).toMatchObject({ name: 'A', x: 1, y: 2 })
  })

  it('switches supports and adds a first load', () => {
    const pinned = toggleSupport(line, 'A', 'pin')
    expect(pinned.joints[0]!.support).toBe('pin')
    expect(toggleSupport(pinned, 'A', 'roller').joints[0]!.support).toBe('roller')
    expect(toggleSupport(pinned, 'A', 'pin').joints[0]!.support).toBe(null)
    expect(addJointLoad(line, 'B').joints[1]!.down).toBe(10)
    const loaded = truss([load('A', 0, 0, 3, 0)], [])
    expect(addJointLoad(loaded, 'A')).toBe(loaded)
  })

  it('tracks unsaved work, and forgets a selection that was undone', () => {
    const editor = new TrussEditor(line)
    expect(editor.hasUnsavedWork).toBe(false)
    const added = addJoint(line, { x: 1, y: 1 })
    editor.change(added.truss)
    editor.select({ kind: 'joint', name: added.name })
    expect(editor.hasUnsavedWork).toBe(true)
    editor.undo()
    expect(editor.selected).toBe(null)
    expect(editor.hasUnsavedWork).toBe(false)
  })
})

describe('truss view', () => {
  const triangle = truss([joint('A', 0, 0), joint('B', 4, 0), joint('C', 2, 1.5)], [bar('A', 'B')])
  const view = fitView(triangle, 900, 600)

  it('turns metres into pixels and back, with up at the top', () => {
    const at = view.toPx({ x: 3, y: 1 })
    expect(view.toMetres(at).x).toBeCloseTo(3)
    expect(view.toMetres(at).y).toBeCloseTo(1)
    expect(view.toPx({ x: 0, y: 1 }).y).toBeLessThan(view.toPx({ x: 0, y: 0 }).y)
  })

  it('stays still for small edits and widens when a joint goes outside', () => {
    expect(keepOrFit(view, moveJoint(triangle, 'C', { x: 2, y: 2 }))).toBe(view)
    expect(keepOrFit(view, moveJoint(triangle, 'B', { x: 12, y: 0 })).scale).toBeLessThan(view.scale)
  })

  it('finds joints before members', () => {
    expect(partAt(triangle, view, view.toPx({ x: 0, y: 0 }))).toEqual({ kind: 'joint', name: 'A' })
    expect(partAt(triangle, view, view.toPx({ x: 2, y: 0 }))).toEqual({ kind: 'member', from: 'A', to: 'B' })
    expect(partAt(triangle, view, view.toPx({ x: 2, y: 0.8 }))).toBe(null)
  })
})
