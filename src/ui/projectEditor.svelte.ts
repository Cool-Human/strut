import { FAILED, solveJob, type Job } from '../solver/job'
import type { Problem } from '../solver/types'
import { CannotStart, type Background } from './background'
import { change, redo, settle, startHistory, undo, type History } from './history'

/** How long a request may be out before the screen stops showing the last answer. */
const PATIENCE = 150

const CANNOT_START: Problem = { ok: false, kind: 'invalid', message: 'The solver could not start. Restart the app.' }

/** A project and its own answer. R is null while the answer is being worked out. */
export interface Shown<T, R, C> {
  project: T
  choice: C
  result: R | null
}

/**
 * Holds one project: its undo history, what is selected and its solution.
 * T is the project, R its result, S whatever can be selected in it, and C
 * anything else that picks what to solve for.
 */
export abstract class ProjectEditor<T extends object, R extends object, S, C = null> {
  #history: History<T>
  #selected: S | null
  #generation: number
  /**
   * Projects that closing would not lose: saved, just opened, or a fresh start.
   * Projects never change in place, so undoing back to one finds it here again.
   */
  #safe = new WeakSet<T>()

  /** Where to solve. Without one, results are worked out at once. */
  #background = $state.raw<Background | null>(null)
  /** The last pair that came back. */
  #answer = $state.raw<Shown<T, R, C> | null>(null)
  /** The newest request has been out for longer than PATIENCE. */
  #late = $state(false)
  #timer: ReturnType<typeof setTimeout> | undefined
  #newest = 0
  /** The request whose answer is on screen. */
  #answered = 0
  #busy = false
  /** Only the newest request waits for the one that is running. */
  #next: { id: number; project: T; choice: C; job: Job<R> } | null = null

  readonly present: T
  /** What everything on screen reads: always a project with its own result. */
  readonly shown: Shown<T, R, C>
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly selected: S | null

  protected abstract prepare(project: T): Problem | Job<R>
  protected abstract has(project: T, selected: S): boolean
  protected abstract without(project: T, selected: S): T

  /** Only frames have something to choose. */
  protected choiceFor: (project: T) => C = () => null as C

  constructor(project: T) {
    this.#history = $state.raw(startHistory(project))
    this.#selected = $state.raw(null)
    this.#generation = $state(0)
    this.present = $derived(this.#history.present)
    this.shown = $derived.by((): Shown<T, R, C> => {
      if (this.#background && this.#answer && !this.#late) return this.#answer
      const project = this.present
      const choice = this.choiceFor(project)
      // A Problem is one of the results each kind of R allows.
      return { project, choice, result: this.#background ? null : (solveJob(this.prepare(project)) as R) }
    })
    this.canUndo = $derived(this.#history.past.length > 0)
    this.canRedo = $derived(this.#history.future.length > 0)
    // Undo can remove the selected item, so check it still exists.
    this.selected = $derived(this.#selected && this.has(this.present, this.#selected) ? this.#selected : null)
    this.markSafe(project)
  }

  /** Null only in the app, while the answer is being worked out. */
  get result(): R {
    return this.shown.result as R
  }

  /** What to say while there is no answer yet. */
  get waiting(): string {
    return this.#late ? 'Solving…' : ''
  }

  /** From now on, solves on another thread. Call once, while a component is set up. */
  runWith(background: Background) {
    this.#background = background
    $effect(() => this.ask())
  }

  /** Sends the present project to be solved. */
  ask() {
    const project = this.present
    const choice = this.choiceFor(project)
    const id = ++this.#newest
    const job = this.prepare(project)
    if (!('input' in job)) {
      // Found while checking, so there is nothing to wait for.
      this.#next = null
      this.#show(id, { project, choice, result: job as R })
      return
    }
    this.#next = { id, project, choice, job }
    this.#wait()
    void this.#send()
  }

  async #send() {
    const background = this.#background
    const request = this.#next
    if (this.#busy || !background || !request) return
    this.#next = null
    this.#busy = true
    const { id, project, choice, job } = request
    let result: R
    try {
      result = job.finish(await background(job.input))
    } catch (error) {
      result = (error instanceof CannotStart ? CANNOT_START : FAILED) as R
    }
    this.#busy = false
    // Shown even if the project has moved on, with the project it is for. A drag
    // that outruns the solver then follows a step behind instead of stopping.
    if (id > this.#answered) this.#show(id, { project, choice, result })
    void this.#send()
  }

  #wait() {
    this.#timer ??= setTimeout(() => (this.#late = true), PATIENCE)
  }

  #show(id: number, pair: Shown<T, R, C>) {
    clearTimeout(this.#timer)
    this.#timer = undefined
    this.#late = false
    this.#answered = id
    this.#answer = pair
    if (id < this.#newest) this.#wait()
  }

  /** Goes up each time a whole new project is loaded. */
  get generation(): number {
    return this.#generation
  }

  get hasUnsavedWork(): boolean {
    return !this.#safe.has(this.present)
  }

  markSafe(project: T) {
    this.#safe.add(project)
  }

  /** Changes sharing a tag undo together until `settle` is called. */
  change(project: T, tag: string | null = null) {
    this.#history = change(this.#history, project, tag)
  }

  settle() {
    this.#history = settle(this.#history)
  }

  /** Replaces the whole project. Undo brings the old one back. */
  load(project: T) {
    this.#selected = null
    this.#generation++
    this.markSafe(project)
    this.change(project)
  }

  select(item: S | null) {
    this.#selected = item
  }

  remove(item: S) {
    this.#selected = null
    this.change(this.without(this.present, item))
  }

  undo() {
    this.#history = undo(this.#history)
  }

  redo() {
    this.#history = redo(this.#history)
  }
}
