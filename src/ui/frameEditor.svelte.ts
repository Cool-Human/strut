import { prepareFrame, type Frame, type FrameResult, type LoadChoice } from '../solver'
import { hasPart, removePart } from './frameEdits'
import { ProjectEditor } from './projectEditor.svelte'
import type { Part } from './trussEdits'

const FIRST_CASE: LoadChoice = { kind: 'case', index: 0 }

export class FrameEditor extends ProjectEditor<Frame, FrameResult, Part, LoadChoice> {
  /** Which case or combination is on screen. Not part of undo. */
  #choice = $state.raw<LoadChoice & { name?: string }>(FIRST_CASE)

  protected prepare = (frame: Frame) => prepareFrame(frame, this.#choiceIn(frame))
  protected choiceFor = (frame: Frame) => this.#choiceIn(frame)
  protected has = hasPart
  protected without = removePart

  get frame(): Frame {
    return this.present
  }

  get choice(): LoadChoice {
    return this.#choiceIn(this.present)
  }

  set choice({ kind, index }: LoadChoice) {
    const name = (kind === 'case' ? this.present.cases : this.present.combinations)[index]?.name
    this.#choice = { kind, index, name }
  }

  /** The case on screen, or null while a combination is. */
  get caseIndex(): number | null {
    const { kind, index } = this.choice
    return kind === 'case' ? index : null
  }

  change(frame: Frame, tag: string | null = null) {
    this.#noteChoice()
    super.change(frame, tag)
  }

  undo() {
    this.#noteChoice()
    super.undo()
  }

  redo() {
    this.#noteChoice()
    super.redo()
  }

  load(frame: Frame) {
    super.load(frame)
    this.#choice = FIRST_CASE
  }

  /** A frame from a file opens on its first combination, if it has one. */
  open(frame: Frame) {
    this.load(frame)
    if (frame.combinations.length) this.choice = { kind: 'combination', index: 0 }
  }

  /** Takes down the chosen name before the lists change. */
  #noteChoice() {
    this.choice = this.choice
  }

  /**
   * Finds the choice by name, so it survives an earlier one being removed.
   * A renamed one is still at its index. Undo can remove it altogether.
   */
  #choiceIn({ cases, combinations }: Frame): LoadChoice {
    const { kind, index, name } = this.#choice
    const list = kind === 'case' ? cases : combinations
    const named = list.findIndex((item) => item.name === name)
    const at = named < 0 ? index : named
    return list[at] ? { kind, index: at } : FIRST_CASE
  }
}
