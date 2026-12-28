<script lang="ts">
  import type { Frame, LoadChoice } from '../solver'
  import {
    addCase,
    addCombination,
    removeCase,
    removeCombination,
    renameCase,
    renameCombination,
    setFactor,
  } from './frameEdits'
  import type { FrameEditor } from './frameEditor.svelte'
  import NumberField from './NumberField.svelte'
  import TextField from './TextField.svelte'

  let { editor }: { editor: FrameEditor } = $props()

  const frame = $derived(editor.frame)
  const choice = $derived(editor.choice)
  const isCase = $derived(choice.kind === 'case')
  const chosen = $derived((isCase ? frame.cases : frame.combinations)[choice.index]!)
  const combination = $derived(isCase ? null : frame.combinations[choice.index]!)

  /** Picks, names and buttons are one change each. */
  function commit(next: Frame) {
    editor.change(next)
    editor.settle()
  }

  function pick(value: string) {
    const [kind, index] = value.split(':')
    editor.choice = { kind: kind as LoadChoice['kind'], index: Number(index) }
  }

  function add(kind: LoadChoice['kind']) {
    const next = kind === 'case' ? addCase(frame) : addCombination(frame)
    commit(next)
    editor.choice = { kind, index: (kind === 'case' ? next.cases : next.combinations).length - 1 }
  }

  const rename = (name: string) =>
    commit((isCase ? renameCase : renameCombination)(frame, choice.index, name))
  const remove = () => commit((isCase ? removeCase : removeCombination)(frame, choice.index))
</script>

<section aria-label="Loading">
  <h2>Loading</h2>
  <label class="screen">
    <span>On screen</span>
    <select value="{choice.kind}:{choice.index}" onchange={(event) => pick(event.currentTarget.value)}>
      <optgroup label="Load cases">
        {#each frame.cases as { name }, index (index)}<option value="case:{index}">{name}</option>{/each}
      </optgroup>
      {#if frame.combinations.length > 0}
        <optgroup label="Combinations">
          {#each frame.combinations as { name }, index (index)}<option value="combination:{index}">{name}</option>{/each}
        </optgroup>
      {/if}
    </select>
  </label>
  <div class="chosen" role="group" aria-label={isCase ? 'Load case' : 'Combination'}>
    <TextField label="Name" value={chosen.name} onchange={rename} />
    {#if combination}
      <span class="heading">Factor for each load case</span>
      {#each frame.cases as { name }, index (index)}
        <NumberField
          label={name}
          unit=""
          value={combination.factors[index] ?? 0}
          onchange={(factor) =>
            editor.change(setFactor(frame, choice.index, index, factor), `factor-${choice.index}-${index}`)}
          onsettle={() => editor.settle()}
        />
      {/each}
    {/if}
    {#if !isCase || frame.cases.length > 1}
      <button class="delete" onclick={remove}>{isCase ? 'Delete load case' : 'Delete combination'}</button>
    {/if}
  </div>
  <div class="add">
    <button onclick={() => add('case')}>Add load case</button>
    <button onclick={() => add('combination')}>Add combination</button>
  </div>
</section>

<style>
  .screen {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  /* Wide enough to read a combination's name. */
  .chosen :global(input[type='text']) {
    width: 200px;
  }
  select {
    width: 210px;
    padding: 6px 5px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
    font: inherit;
    font-weight: 600;
  }
  .chosen {
    display: grid;
    /* A long name wraps instead of widening the panel. */
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
    gap: 8px;
    margin: 8px 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .heading {
    color: var(--soft);
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .delete {
    justify-self: end;
    color: #b42318;
  }
</style>
