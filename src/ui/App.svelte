<script lang="ts">
  import { warnBeforeClosing } from '../io/closing'
  import { openTextFile, saveTextFile } from '../io/files'
  import { FILE_EXTENSION, fromFile, toFile } from '../io/project'
  import type { Beam, Truss } from '../solver'
  import BeamWorkspace from './BeamWorkspace.svelte'
  import { emptyBeam } from './edits'
  import { Editor } from './editor.svelte'
  import { EXAMPLES } from './examples'
  import { emptyTruss } from './trussEdits'
  import { TrussEditor } from './trussEditor.svelte'
  import { TRUSS_EXAMPLES } from './trussExamples'
  import TrussWorkspace from './TrussWorkspace.svelte'

  type Mode = 'beam' | 'truss'

  // Each keeps its own work, so switching between them loses nothing.
  const beams = new Editor(EXAMPLES[0]!.beam)
  const trusses = new TrussEditor(TRUSS_EXAMPLES[0]!.project)
  warnBeforeClosing(() => beams.hasUnsavedWork || trusses.hasUnsavedWork)

  let mode = $state<Mode>('beam')
  const editor = $derived(mode === 'beam' ? beams : trusses)
  const defaultName = (kind: Mode) => `${kind}.${FILE_EXTENSION}`
  const fileNames = $state<Record<Mode, string>>({ beam: defaultName('beam'), truss: defaultName('truss') })
  let problem = $state('')

  function choose(next: Mode) {
    problem = ''
    editor.settle()
    mode = next
  }

  async function open() {
    problem = ''
    try {
      const file = await openTextFile()
      if (!file) return
      const opened = fromFile(file.contents)
      if (!opened.ok) {
        problem = opened.message
        return
      }
      mode = 'beam'
      fileNames.beam = file.name
      beams.load(opened.beam)
    } catch {
      problem = 'That file could not be read.'
    }
  }

  async function save() {
    problem = ''
    const { beam } = beams
    try {
      const name = await saveTextFile({ name: fileNames.beam, contents: toFile(beam) })
      if (name === null) return
      fileNames.beam = name
      beams.markSafe(beam)
    } catch {
      problem = 'The file could not be saved. Try another folder.'
    }
  }

  function startBeam(beam: Beam) {
    problem = ''
    fileNames.beam = defaultName('beam')
    beams.load(beam)
  }

  function startTruss(truss: Truss) {
    problem = ''
    fileNames.truss = defaultName('truss')
    trusses.load(truss)
  }

  function removeSelected() {
    if (mode === 'beam') {
      if (beams.selected) beams.remove(beams.selected)
    } else if (trusses.selected) trusses.remove(trusses.selected)
  }

  function keydown(event: KeyboardEvent) {
    // Leave fields to their own typing, undo and delete.
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
    const key = event.key.toLowerCase()
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
      event.preventDefault()
      if (key === 'y' || event.shiftKey) editor.redo()
      else editor.undo()
    } else if ((key === 'delete' || key === 'backspace') && editor.selected) {
      event.preventDefault()
      removeSelected()
    }
  }
</script>

<svelte:window onkeydown={keydown} />

<header>
  <h1>S.T.R.U.T.</h1>
  <div class="mode" role="group" aria-label="What to analyse">
    <button aria-pressed={mode === 'beam'} onclick={() => choose('beam')}>Beam</button>
    <button aria-pressed={mode === 'truss'} onclick={() => choose('truss')}>Truss</button>
  </div>
  {#if mode === 'beam'}
    <button onclick={() => startBeam(emptyBeam())}>New beam</button>
  {:else}
    <button onclick={() => startTruss(emptyTruss())}>New truss</button>
  {/if}
  <button onclick={open}>Open</button>
  <button onclick={save}>Save</button>
  <span class="gap"></span>
  <button onclick={() => editor.undo()} disabled={!editor.canUndo}>Undo</button>
  <button onclick={() => editor.redo()} disabled={!editor.canRedo}>Redo</button>
</header>

{#if mode === 'beam'}
  <BeamWorkspace editor={beams} onpick={startBeam} {problem} ondismiss={() => (problem = '')} />
{:else}
  <TrussWorkspace editor={trusses} onpick={startTruss} {problem} ondismiss={() => (problem = '')} />
{/if}

<footer>An educational tool for learning and checking coursework. Do not use it to certify construction.</footer>

<style>
  header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    background: var(--paper);
    border-bottom: 1px solid var(--line);
  }
  h1 {
    margin-right: 10px;
    font-size: 18px;
    letter-spacing: 0.04em;
  }
  .mode {
    display: flex;
    margin-right: 10px;
    padding: 3px;
    border-radius: 10px;
    background: #e8edf4;
  }
  .mode button {
    padding: 4px 14px;
    border-color: transparent;
    background: none;
  }
  .mode button[aria-pressed='true'] {
    background: var(--paper);
    box-shadow: 0 1px 2px #1f293326;
    font-weight: 600;
  }
  .gap {
    flex: 1;
  }
  footer {
    position: sticky;
    bottom: 0;
    padding: 8px 16px;
    background: #fff7e0;
    border-top: 1px solid #ecdcae;
    color: #5f4a10;
    text-align: center;
  }
</style>
