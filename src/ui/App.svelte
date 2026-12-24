<script lang="ts">
  import { tick } from 'svelte'
  import type { Load, SupportType } from '../solver'
  import BeamCanvas from './BeamCanvas.svelte'
  import { addLoad, addSupport, emptyBeam, setLength } from './edits'
  import { Editor } from './editor.svelte'
  import HowPanel from './HowPanel.svelte'
  import ItemList from './ItemList.svelte'
  import NumberField from './NumberField.svelte'
  import Results from './Results.svelte'

  const editor = new Editor({
    ...emptyBeam(),
    supports: [
      { type: 'pin', x: 0 },
      { type: 'roller', x: 6 },
    ],
    loads: [{ type: 'point', x: 3, P: 12 }],
  })

  let showHow = $state(false)
  let how = $state<HTMLElement>()

  async function toggleHow() {
    showHow = !showHow
    await tick()
    how?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const SUPPORTS: [SupportType, string][] = [
    ['pin', 'Pin'],
    ['roller', 'Roller'],
    ['fixed', 'Fixed'],
  ]
  const LOADS: [Load['type'], string][] = [
    ['point', 'Point load'],
    ['udl', 'Distributed load'],
    ['moment', 'Moment'],
  ]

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
      editor.remove(editor.selected)
    }
  }
</script>

<svelte:window onkeydown={keydown} />

<header>
  <h1>S.T.R.U.T.</h1>
  <button onclick={() => editor.load(emptyBeam())}>New beam</button>
  <span class="gap"></span>
  <button onclick={() => editor.undo()} disabled={!editor.canUndo}>Undo</button>
  <button onclick={() => editor.redo()} disabled={!editor.canRedo}>Redo</button>
</header>

<main>
  <div class="work">
    <div class="add">
      <span>Add a support:</span>
      {#each SUPPORTS as [type, name] (type)}
        <button onclick={() => editor.add(addSupport(editor.beam, type), 'support')}>{name}</button>
      {/each}
      <span class="second">Add a load:</span>
      {#each LOADS as [type, name] (type)}
        <button onclick={() => editor.add(addLoad(editor.beam, type), 'load')}>{name}</button>
      {/each}
      <span class="gap"></span>
      <button class="how" aria-expanded={showHow} disabled={!editor.result.ok} onclick={toggleHow}>
        {showHow ? 'Hide working' : 'Show me how'}
      </button>
    </div>
    <BeamCanvas {editor} />
    {#if showHow && editor.result.ok}
      <div bind:this={how}><HowPanel beam={editor.beam} solution={editor.result} /></div>
    {/if}
  </div>

  <aside>
    <section aria-label="Beam">
      <NumberField
        label="Beam length"
        unit="m"
        value={editor.beam.length}
        lazy
        onchange={(length) => length > 0 && editor.change(setLength(editor.beam, length))}
        onsettle={() => editor.settle()}
      />
    </section>
    <ItemList {editor} />
    {#if editor.result.ok}<Results solution={editor.result} />{/if}
    <details>
      <summary>Advanced</summary>
      <NumberField
        label="E (stiffness of the material)"
        unit="GPa"
        value={editor.beam.E}
        lazy
        onchange={(E) => E > 0 && editor.change({ ...editor.beam, E })}
        onsettle={() => editor.settle()}
      />
      <NumberField
        label="I (second moment of area)"
        unit="m⁴"
        value={editor.beam.I}
        lazy
        onchange={(I) => I > 0 && editor.change({ ...editor.beam, I })}
        onsettle={() => editor.settle()}
      />
    </details>
  </aside>
</main>

<footer>An educational tool for learning and checking coursework. Do not use it to certify construction.</footer>

<style>
  header,
  .add {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  header {
    padding: 10px 16px;
    background: var(--paper);
    border-bottom: 1px solid var(--line);
  }
  h1 {
    margin-right: 10px;
    font-size: 18px;
    letter-spacing: 0.04em;
  }
  .gap {
    flex: 1;
  }
  .add span {
    color: var(--soft);
  }
  .second {
    margin-left: 12px;
  }
  .how {
    border-color: var(--accent);
    background: var(--accent);
    color: #ffffff;
    font-weight: 600;
  }
  .how:hover:not(:disabled) {
    background: #1d4fc4;
  }
  main {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 12px 16px;
  }
  .work {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  aside {
    display: flex;
    flex-direction: column;
    flex: 0 0 316px;
    gap: 16px;
    position: sticky;
    top: 12px;
    max-height: calc(100vh - 60px);
    padding: 2px 4px;
    overflow-y: auto;
  }
  summary {
    color: var(--soft);
    cursor: pointer;
  }
  details[open] {
    display: grid;
    gap: 8px;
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
  @media (max-width: 820px) {
    main {
      flex-direction: column;
      align-items: stretch;
    }
    aside {
      position: static;
      flex: none;
      max-height: none;
    }
  }
</style>
