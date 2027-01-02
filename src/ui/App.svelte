<script lang="ts">
  import { warnBeforeClosing } from '../io/closing'
  import { openTextFile, saveTextFile } from '../io/files'
  import { frameToFile } from '../io/frameFile'
  import { FILE_EXTENSION, toFile } from '../io/project'
  import { openProject, trussToFile } from '../io/trussFile'
  import type { Beam, Frame, Truss } from '../solver'
  import { list } from '../solver/layout'
  import type { StdModel } from '../std/model'
  import { readStd } from '../std/read'
  import { isStd, reportOn, type StdReport } from '../std/report'
  import { sectionsToAsk, toFrame, type Sizes } from '../std/toFrame'
  import { solveInBackground } from './background'
  import BeamWorkspace from './BeamWorkspace.svelte'
  import { emptyBeam } from './edits'
  import { Editor } from './editor.svelte'
  import { EXAMPLES } from './examples'
  import { emptyFrame } from './frameEdits'
  import { FrameEditor } from './frameEditor.svelte'
  import { FRAME_EXAMPLES } from './frameExamples'
  import FrameWorkspace from './FrameWorkspace.svelte'
  import ImportReport from './ImportReport.svelte'
  import { emptyTruss } from './trussEdits'
  import { TrussEditor } from './trussEditor.svelte'
  import { TRUSS_EXAMPLES } from './trussExamples'
  import TrussWorkspace from './TrussWorkspace.svelte'

  type Mode = 'beam' | 'truss' | 'frame'

  // Each keeps its own work, so switching between them loses nothing.
  const beams = new Editor(EXAMPLES[0]!.beam)
  const trusses = new TrussEditor(TRUSS_EXAMPLES[0]!.project)
  const frames = new FrameEditor(FRAME_EXAMPLES[0]!.project)
  const editors = { beam: beams, truss: trusses, frame: frames }
  for (const each of Object.values(editors)) each.runWith(solveInBackground)

  let mode = $state<Mode>('beam')
  warnBeforeClosing(() => {
    const unsaved = (['beam', 'truss', 'frame'] as const).filter((kind) => editors[kind].hasUnsavedWork)
    if (unsaved.length === 0) return null
    // Name the ones behind the switch, because they cannot be seen.
    return unsaved.every((kind) => kind === mode)
      ? 'Your latest changes are not saved.'
      : `Your ${list(unsaved)} ${unsaved.length > 1 ? 'have' : 'has'} changes that are not saved.`
  })

  const editor = $derived(editors[mode])
  const defaultName = (kind: Mode) => `${kind}.${FILE_EXTENSION}`
  const fileNames = $state<Record<Mode, string>>({
    beam: defaultName('beam'),
    truss: defaultName('truss'),
    frame: defaultName('frame'),
  })
  let problem = $state('')
  interface Imported {
    name: string
    report: StdReport
    /** The model, if it can be opened and has not been yet. */
    model: StdModel | null
  }
  /** A .std file whose report is shown in place of the workspace. */
  let imported = $state.raw<Imported | null>(null)
  /** The .std file the frame came from, until another frame is loaded. */
  let source = $state.raw<{ imported: Imported; generation: number } | null>(null)

  function choose(next: Mode) {
    problem = ''
    imported = null
    editor.settle()
    mode = next
  }

  async function open() {
    problem = ''
    try {
      const file = await openTextFile()
      if (!file) return
      if (isStd(file.name, file.contents)) {
        // The work on screen stays as it is behind the report.
        editor.settle()
        imported = importStd(file.name, file.contents)
        return
      }
      const opened = openProject(file.contents)
      if (!opened.ok) {
        problem = opened.message
        return
      }
      choose(opened.kind)
      fileNames[opened.kind] = file.name
      if (opened.kind === 'beam') beams.load(opened.beam)
      else if (opened.kind === 'truss') trusses.load(opened.truss)
      else frames.open(opened.frame)
    } catch {
      problem = 'That file could not be read.'
    }
  }

  function importStd(name: string, contents: string): Imported {
    const file = readStd(contents)
    const { model } = file
    const isPlane = file.isWhole && model.type === 'PLANE'
    // The sizes asked for change no note, so what stands in the way shows before they are typed.
    const notes = isPlane ? [...file.notes, ...toFrame(model, new Map()).notes] : file.notes
    const report = reportOn({ model, notes })
    const canOpen = isPlane && report.unsupported.length + report.mistakes.length === 0
    return { name, report, model: canOpen ? model : null }
  }

  function openModel({ name, report, model }: Imported, sizes: Map<string, Sizes>) {
    const frame = model && toFrame(model, sizes).frame
    if (!frame) return
    choose('frame')
    frames.open(frame)
    // Saved as a new file, never over the .std file.
    fileNames.frame = `${name.replace(/\.std$/i, '')}.${FILE_EXTENSION}`
    source = { imported: { name, report, model: null }, generation: frames.generation }
  }

  async function save() {
    problem = ''
    // The person may switch or keep editing while the save window is open.
    const kind = mode
    const { beam } = beams
    const { truss } = trusses
    const { frame } = frames
    try {
      const contents = kind === 'beam' ? toFile(beam) : kind === 'truss' ? trussToFile(truss) : frameToFile(frame)
      const name = await saveTextFile({ name: fileNames[kind], contents })
      if (name === null) return
      fileNames[kind] = name
      if (kind === 'beam') beams.markSafe(beam)
      else if (kind === 'truss') trusses.markSafe(truss)
      else frames.markSafe(frame)
    } catch {
      problem = 'The file could not be saved. Try another folder.'
    }
  }

  function startBeam(beam: Beam) {
    problem = ''
    imported = null
    fileNames.beam = defaultName('beam')
    beams.load(beam)
  }

  function startTruss(truss: Truss) {
    problem = ''
    imported = null
    fileNames.truss = defaultName('truss')
    trusses.load(truss)
  }

  function startFrame(frame: Frame) {
    problem = ''
    imported = null
    fileNames.frame = defaultName('frame')
    frames.load(frame)
  }

  function removeSelected() {
    if (mode === 'beam') {
      if (beams.selected) beams.remove(beams.selected)
    } else if (mode === 'truss') {
      if (trusses.selected) trusses.remove(trusses.selected)
    } else if (frames.selected) frames.remove(frames.selected)
  }

  function keydown(event: KeyboardEvent) {
    // The work behind a report cannot be seen, so nothing may change it.
    if (imported) return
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
    <button aria-pressed={mode === 'frame'} onclick={() => choose('frame')}>Frame</button>
  </div>
  <span class="break"></span>
  {#if mode === 'beam'}
    <button onclick={() => startBeam(emptyBeam())}>New beam</button>
  {:else if mode === 'truss'}
    <button onclick={() => startTruss(emptyTruss())}>New truss</button>
  {:else}
    <button onclick={() => startFrame(emptyFrame())}>New frame</button>
  {/if}
  <button onclick={open}>Open</button>
  <button onclick={save} disabled={imported !== null}>Save</button>
  {#if source && !imported && mode === 'frame' && frames.generation === source.generation}
    <button onclick={() => (imported = source!.imported)}>Import report</button>
  {/if}
  <span class="gap"></span>
  <span class="history">
    <button onclick={() => editor.undo()} disabled={imported !== null || !editor.canUndo}>Undo</button>
    <button onclick={() => editor.redo()} disabled={imported !== null || !editor.canRedo}>Redo</button>
  </span>
</header>

{#if imported}
  {const shown = $derived(imported!)}
  {#key shown}
    <ImportReport
      name={shown.name}
      report={shown.report}
      asks={shown.model ? sectionsToAsk(shown.model) : []}
      onopen={shown.model ? (sizes) => openModel(shown, sizes) : null}
      onclose={() => (imported = null)}
    />
  {/key}
{:else if mode === 'beam'}
  <BeamWorkspace editor={beams} onpick={startBeam} {problem} ondismiss={() => (problem = '')} />
{:else if mode === 'truss'}
  <TrussWorkspace editor={trusses} onpick={startTruss} {problem} ondismiss={() => (problem = '')} />
{:else}
  <FrameWorkspace editor={frames} onpick={startFrame} {problem} ondismiss={() => (problem = '')} />
{/if}

<footer>An educational tool for learning and checking coursework. Do not use it to certify construction.</footer>

<style>
  header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 16px;
    border-bottom: 1px solid var(--strong);
  }
  h1 {
    margin-right: 12px;
    font-size: 16px;
    letter-spacing: 0.04em;
  }
  .mode {
    display: flex;
    margin-right: 18px;
  }
  /* Plain tabs: the chosen one has a line under it. */
  .mode button {
    padding: 4px 10px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    background: none;
  }
  .mode button:hover {
    background: var(--control);
  }
  .mode button[aria-pressed='true'] {
    border-bottom-color: var(--accent);
    font-weight: 700;
  }
  .gap {
    flex: 1;
  }
  .break {
    display: none;
  }
  .history {
    display: flex;
    gap: 6px;
  }
  footer {
    position: sticky;
    bottom: 0;
    z-index: 4;
    padding: 7px 16px;
    border-top: 2px solid var(--strong);
    background: var(--control);
    font-weight: 600;
  }
  @media (max-width: 600px) {
    header {
      padding: 4px 8px;
    }
    h1 {
      margin-right: auto;
    }
    .mode {
      margin-right: 0;
    }
    /* The name and tabs take one row, the file buttons the next. */
    .break {
      display: block;
      width: 100%;
    }
    footer {
      padding: 6px 8px;
      font-size: 13px;
    }
  }
</style>
