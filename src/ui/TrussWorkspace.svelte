<script lang="ts">
  import { untrack } from 'svelte'
  import { explainTruss, type Truss } from '../solver'
  import HowPanel from './HowPanel.svelte'
  import NumberField from './NumberField.svelte'
  import TrussCanvas, { type Tool } from './TrussCanvas.svelte'
  import type { TrussEditor } from './trussEditor.svelte'
  import { TRUSS_EXAMPLES } from './trussExamples'
  import TrussList from './TrussList.svelte'
  import TrussResults from './TrussResults.svelte'
  import Workspace from './Workspace.svelte'

  interface Props {
    editor: TrussEditor
    onpick: (truss: Truss) => void
    problem: string
    ondismiss: () => void
  }
  let { editor, onpick, problem, ondismiss }: Props = $props()

  // The truss and result on screen, which match.
  const solved = $derived(
    editor.shown.result?.ok ? { truss: editor.shown.project, solution: editor.shown.result } : null,
  )
  // Only worked out while the panel is open.
  const how = $derived(solved ? explainTruss(solved.truss, solved.solution) : null)

  const TOOLS: [Tool, string][] = [
    ['move', 'Move'],
    ['joint', 'Joint'],
    ['member', 'Member'],
    ['pin', 'Pin'],
    ['roller', 'Roller'],
    ['load', 'Load'],
  ]
  let tool = $state<Tool>('move')

  // A blank truss starts ready to draw. A finished one starts ready to move.
  $effect.pre(() => {
    void editor.generation
    tool = untrack(() => editor.truss.joints.length) === 0 ? 'joint' : 'move'
  })
</script>

<Workspace examples={TRUSS_EXAMPLES} current={editor.truss} {onpick} {problem} {ondismiss} working={solved ? working : null}>
  {#snippet tools()}
    <div class="tools" role="group" aria-label="Drawing tools">
      {#each TOOLS as [name, label] (name)}
        <button aria-pressed={tool === name} onclick={() => (tool = name)}>{label}</button>
      {/each}
    </div>
  {/snippet}

  {#snippet canvas()}
    <TrussCanvas {editor} {tool} />
  {/snippet}

  {#snippet side()}
    <TrussList {editor} />
    {#if solved}<TrussResults solution={solved.solution} joints={solved.truss.joints} />{/if}
    <details>
      <summary>Advanced</summary>
      <NumberField
        label="E (stiffness of the material)"
        unit="GPa"
        value={editor.truss.E}
        lazy
        onchange={(E) => E > 0 && editor.change({ ...editor.truss, E })}
        onsettle={() => editor.settle()}
      />
      <NumberField
        label="A (area of each member)"
        unit="mm²"
        value={editor.truss.A}
        lazy
        onchange={(A) => A > 0 && editor.change({ ...editor.truss, A })}
        onsettle={() => editor.settle()}
      />
    </details>
  {/snippet}
</Workspace>

{#snippet working()}
  {#if how}
    <HowPanel method={how.method === 'joints' ? 'the method of joints' : 'the stiffness method'} steps={how.steps} />
  {/if}
{/snippet}

<style>
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: #e6eefc;
    color: #1d4fc4;
    font-weight: 600;
  }
</style>
