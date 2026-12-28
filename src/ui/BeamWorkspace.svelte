<script lang="ts">
  import { explain, type Beam, type Load, type SupportType } from '../solver'
  import BeamCanvas from './BeamCanvas.svelte'
  import { addLoad, addSupport, setLength } from './edits'
  import type { Editor } from './editor.svelte'
  import { EXAMPLES } from './examples'
  import HowPanel from './HowPanel.svelte'
  import ItemList from './ItemList.svelte'
  import NumberField from './NumberField.svelte'
  import Results from './Results.svelte'
  import Workspace from './Workspace.svelte'

  interface Props {
    editor: Editor
    onpick: (beam: Beam) => void
    problem: string
    ondismiss: () => void
  }
  let { editor, onpick, problem, ondismiss }: Props = $props()

  // The beam and result on screen, which match.
  const solved = $derived(editor.shown.result?.ok ? editor.shown.result : null)
  // Only worked out while the panel is open.
  const how = $derived(solved ? explain(editor.shown.project, solved) : null)

  const examples = EXAMPLES.map(({ name, beam }) => ({ name, project: beam }))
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
</script>

<Workspace {examples} current={editor.beam} {onpick} {problem} {ondismiss} working={solved ? working : null}>
  {#snippet tools()}
    <span>Add a support:</span>
    <div class="strip">
      {#each SUPPORTS as [type, name] (type)}
        <button onclick={() => editor.add(addSupport(editor.beam, type), 'support')}>{name}</button>
      {/each}
    </div>
    <span class="second">Add a load:</span>
    <div class="strip">
      {#each LOADS as [type, name] (type)}
        <button onclick={() => editor.add(addLoad(editor.beam, type), 'load')}>{name}</button>
      {/each}
    </div>
  {/snippet}

  {#snippet canvas()}
    <BeamCanvas {editor} />
  {/snippet}

  {#snippet side()}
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
    {#if solved}<Results solution={solved} />{/if}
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
  {/snippet}
</Workspace>

{#snippet working()}
  {#if how}
    <HowPanel method={how.isDeterminate ? 'equilibrium' : 'the stiffness method'} steps={how.steps} />
  {/if}
{/snippet}
