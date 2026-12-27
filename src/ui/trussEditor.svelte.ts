import { prepareTruss, type Truss, type TrussResult } from '../solver'
import { ProjectEditor } from './projectEditor.svelte'
import { hasPart, removePart, type Part } from './trussEdits'

export class TrussEditor extends ProjectEditor<Truss, TrussResult, Part> {
  protected prepare = prepareTruss
  protected has = hasPart
  protected without = removePart

  get truss(): Truss {
    return this.present
  }
}
