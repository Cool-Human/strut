import { prepareBeam, type Beam, type Result } from '../solver'
import { itemAt, removeItem, type Item } from './edits'
import { ProjectEditor } from './projectEditor.svelte'

export class Editor extends ProjectEditor<Beam, Result, Item> {
  protected prepare = prepareBeam
  protected has = (beam: Beam, item: Item) => itemAt(beam, item) !== undefined
  protected without = removeItem

  get beam(): Beam {
    return this.present
  }

  /** Takes a beam with one new item at the end of a list, and selects it. */
  add(beam: Beam, kind: Item['kind']) {
    this.change(beam)
    this.select({ kind, index: (kind === 'support' ? beam.supports : beam.loads).length - 1 })
  }
}
