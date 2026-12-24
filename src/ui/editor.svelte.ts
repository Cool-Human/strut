import { solveBeam, type Beam } from '../solver'
import { emptyBeam, itemAt, removeItem, type Item } from './edits'
import { change, redo, settle, startHistory, undo } from './history'

/** The one place the app's state lives. */
export class Editor {
  #history = $state.raw(startHistory<Beam>(emptyBeam()))
  #selected = $state.raw<Item | null>(null)
  /**
   * Beams that closing would not lose: saved, just opened, or a fresh start.
   * Beams never change in place, so undoing back to one finds it here again.
   */
  #safe = new WeakSet<Beam>()

  readonly beam = $derived(this.#history.present)
  readonly result = $derived(solveBeam(this.beam))
  readonly canUndo = $derived(this.#history.past.length > 0)
  readonly canRedo = $derived(this.#history.future.length > 0)
  /** Undo can remove the selected item, so check it still exists. */
  readonly selected = $derived(this.#selected && itemAt(this.beam, this.#selected) ? this.#selected : null)

  constructor(beam: Beam) {
    this.#history = startHistory(beam)
    this.markSafe(beam)
  }

  get hasUnsavedWork(): boolean {
    return !this.#safe.has(this.beam)
  }

  markSafe(beam: Beam) {
    this.#safe.add(beam)
  }

  /** Changes sharing a tag undo together until `settle` is called. */
  change(beam: Beam, tag: string | null = null) {
    this.#history = change(this.#history, beam, tag)
  }

  settle() {
    this.#history = settle(this.#history)
  }

  /** Replaces the whole beam. Undo brings the old one back. */
  load(beam: Beam) {
    this.#selected = null
    this.markSafe(beam)
    this.change(beam)
  }

  add(beam: Beam, kind: Item['kind']) {
    this.change(beam)
    this.#selected = { kind, index: (kind === 'support' ? beam.supports : beam.loads).length - 1 }
  }

  select(item: Item | null) {
    this.#selected = item
  }

  remove(item: Item) {
    this.#selected = null
    this.change(removeItem(this.beam, item))
  }

  undo() {
    this.#history = undo(this.#history)
  }

  redo() {
    this.#history = redo(this.#history)
  }
}
