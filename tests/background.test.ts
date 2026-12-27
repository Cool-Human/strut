// The editor with a solver that answers when the test says so, standing in for
// the worker. Effects do not run outside a component here, so the test calls
// `ask` where the app's effect would.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { solveBeam } from '../src/solver'
import { runEngine } from '../src/solver/engine'
import { CannotStart, type Background } from '../src/ui/background'
import { Editor } from '../src/ui/editor.svelte'
import { emptyBeam } from '../src/ui/edits'
import { FrameEditor } from '../src/ui/frameEditor.svelte'
import { beam, pin, point, roller } from './helpers'

interface Held {
  input: Float64Array<ArrayBuffer>
  answer(): Promise<void>
  fail(error: Error): Promise<void>
}

function slow() {
  const held: Held[] = []
  // Lets the editor's own promise chain finish.
  const settled = async () => void (await vi.advanceTimersByTimeAsync(0))
  const background: Background = (input) =>
    new Promise((resolve, reject) => {
      held.push({
        input,
        answer: () => (resolve(runEngine(input)), settled()),
        fail: (error) => (reject(error), settled()),
      })
    })
  return { held, background }
}

/** 6 m, P kN at midspan: each support takes P/2. */
const loaded = (P: number) => beam(6, [pin(0), roller(6)], [point(3, P)])

const reaction = (editor: Editor) => {
  const { result } = editor.shown
  return result?.ok ? result.reactions[0]!.force : null
}

/** The result on screen is the one for the beam on screen. */
function expectPair(editor: Editor) {
  const { project, result } = editor.shown
  if (result) expect(result).toEqual(solveBeam(project))
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function started(P = 12) {
  const { held, background } = slow()
  const editor = new Editor(loaded(P))
  editor.runWith(background)
  editor.ask()
  const change = (next: number) => (editor.change(loaded(next)), editor.ask())
  return { editor, held, change }
}

describe('solving in the background', () => {
  it('keeps the last pair for a quick answer', async () => {
    const { editor, held, change } = started()
    expect(editor.shown.result).toBeNull()
    expect(editor.waiting).toBe('')
    await held[0]!.answer()
    // 12 kN at midspan: 6 kN each.
    expect(reaction(editor)).toBeCloseTo(6, 9)

    change(20)
    expect(editor.shown.project).toEqual(loaded(12))
    expect(reaction(editor)).toBeCloseTo(6, 9)
    expectPair(editor)
    await vi.advanceTimersByTimeAsync(149)
    expect(editor.shown.project).toEqual(loaded(12))
    await held[1]!.answer()
    expect(editor.shown.project).toBe(editor.present)
    expect(reaction(editor)).toBeCloseTo(10, 9)
    expect(editor.waiting).toBe('')
  })

  it('says Solving… after 150 ms, with the present beam and no numbers', async () => {
    const { editor, held, change } = started()
    await held[0]!.answer()
    change(20)
    await vi.advanceTimersByTimeAsync(150)
    expect(editor.waiting).toBe('Solving…')
    expect(editor.shown.project).toBe(editor.present)
    expect(editor.shown.result).toBeNull()
    await held[1]!.answer()
    expect(editor.waiting).toBe('')
    expect(reaction(editor)).toBeCloseTo(10, 9)
  })

  it('runs one at a time and lets the newest edit win', async () => {
    const { editor, held, change } = started()
    change(20)
    change(30)
    change(40)
    expect(held).toHaveLength(1)
    // The answer for 12 kN is shown with the beam it is for, not beside 40 kN.
    await held[0]!.answer()
    expect(editor.shown.project).toEqual(loaded(12))
    expect(reaction(editor)).toBeCloseTo(6, 9)
    expectPair(editor)
    // Of the three waiting, only the last is sent.
    expect(held).toHaveLength(2)
    await held[1]!.answer()
    expect(held).toHaveLength(2)
    expect(reaction(editor)).toBeCloseTo(20, 9)
    expectPair(editor)
  })

  it('follows a drag that outruns the solver, always with matching pairs', async () => {
    const { editor, held, change } = started()
    // A new edit every 100 ms, each answer 60 ms after it is sent.
    for (let step = 1; step <= 8; step++) {
      change(12 + step)
      await vi.advanceTimersByTimeAsync(60)
      await held.at(-1)!.answer()
      expect(editor.waiting).toBe('')
      expect(editor.shown.result).not.toBeNull()
      expectPair(editor)
      await vi.advanceTimersByTimeAsync(40)
    }
    await held.at(-1)!.answer()
    expect(editor.shown.project).toBe(editor.present)
    // Still slow: once an answer is overdue it says so.
    change(50)
    await vi.advanceTimersByTimeAsync(150)
    expect(editor.waiting).toBe('Solving…')
  })

  it('shows a problem found while checking at once, and drops what was running', async () => {
    const { editor, held, change } = started()
    change(20)
    editor.change(emptyBeam())
    editor.ask()
    expect(editor.shown.result).toMatchObject({ ok: false, kind: 'unstable' })
    await held[0]!.answer()
    expect(editor.shown.result).toMatchObject({ ok: false })
    expect(held).toHaveLength(1)
  })

  it('shows errors in plain words', async () => {
    const { editor, held, change } = started()
    await held[0]!.fail(new Error('unreachable'))
    expect(editor.shown.result).toMatchObject({
      message: 'This could not be solved. Check for very large or very small values.',
    })
    change(20)
    await held[1]!.fail(new CannotStart())
    expect(editor.shown.result).toMatchObject({ message: 'The solver could not start. Restart the app.' })
    expect(editor.shown.project).toBe(editor.present)
  })

  it('keeps the load choice with its frame', async () => {
    const { held, background } = slow()
    const frame = {
      joints: [
        { name: 'A', x: 0, y: 0, support: 'fixed' as const },
        { name: 'B', x: 4, y: 0, support: null },
      ],
      members: [{ from: 'A', to: 'B', group: 'Main', releaseFrom: false, releaseTo: false }],
      groups: [{ name: 'Main', E: 200, A: 0.01, I: 1e-4 }],
      cases: [
        { name: 'One', loads: [{ type: 'joint' as const, joint: 'B', right: 0, down: 5, moment: 0 }] },
        { name: 'Two', loads: [{ type: 'joint' as const, joint: 'B', right: 0, down: 8, moment: 0 }] },
      ],
      combinations: [],
    }
    const editor = new FrameEditor(frame)
    editor.runWith(background)
    editor.ask()
    await held[0]!.answer()
    editor.choice = { kind: 'case', index: 1 }
    editor.ask()
    expect(editor.shown.choice.index).toBe(0)
    await held[1]!.answer()
    expect(editor.shown.choice.index).toBe(1)
    const { result } = editor.shown
    // A cantilever takes the whole 8 kN at its support.
    expect(result?.ok && result.reactions[0]!.up).toBeCloseTo(8, 9)
  })
})
