import { change, redo, settle, startHistory, undo, type History } from './history'

/**
 * Holds one project: its undo history, what is selected and its solution.
 * T is the project, R its result, and S whatever can be selected in it.
 */
export abstract class ProjectEditor<T extends object, R, S> {
  #history: History<T>
  #selected: S | null
  #generation: number
  /**
   * Projects that closing would not lose: saved, just opened, or a fresh start.
   * Projects never change in place, so undoing back to one finds it here again.
   */
  #safe = new WeakSet<T>()

  readonly present: T
  readonly result: R
  readonly canUndo: boolean
  readonly canRedo: boolean
  readonly selected: S | null

  protected abstract solve(project: T): R
  protected abstract has(project: T, selected: S): boolean
  protected abstract without(project: T, selected: S): T

  constructor(project: T) {
    this.#history = $state.raw(startHistory(project))
    this.#selected = $state.raw(null)
    this.#generation = $state(0)
    this.present = $derived(this.#history.present)
    this.result = $derived(this.solve(this.present))
    this.canUndo = $derived(this.#history.past.length > 0)
    this.canRedo = $derived(this.#history.future.length > 0)
    // Undo can remove the selected item, so check it still exists.
    this.selected = $derived(this.#selected && this.has(this.present, this.#selected) ? this.#selected : null)
    this.markSafe(project)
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
