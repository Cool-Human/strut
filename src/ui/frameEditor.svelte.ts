import { solveFrame, type Frame, type FrameResult, type LoadChoice } from '../solver'
import { hasPart, removePart } from './frameEdits'
import { ProjectEditor } from './projectEditor.svelte'
import type { Part } from './trussEdits'

const FIRST_CASE: LoadChoice = { kind: 'case', index: 0 }

export class FrameEditor extends ProjectEditor<Frame, FrameResult, Part> {
  /** Which case or combination is on screen. Not part of undo. */
  #choice = $state.raw<LoadChoice>(FIRST_CASE)

  protected solve = (frame: Frame) => solveFrame(frame, this.#choiceIn(frame))
  protected has = hasPart
  protected without = removePart

  get frame(): Frame {
    return this.present
  }

  get choice(): LoadChoice {
    return this.#choiceIn(this.present)
  }

  set choice(choice: LoadChoice) {
    this.#choice = choice
  }

  /** The case on screen, or null while a combination is. */
  get caseIndex(): number | null {
    const { kind, index } = this.choice
    return kind === 'case' ? index : null
  }

  load(frame: Frame) {
    this.#choice = FIRST_CASE
    super.load(frame)
  }

  /** Undo can remove the chosen case or combination. */
  #choiceIn({ cases, combinations }: Frame): LoadChoice {
    const { kind, index } = this.#choice
    return (kind === 'case' ? cases : combinations)[index] ? this.#choice : FIRST_CASE
  }
}
