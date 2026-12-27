<script lang="ts">
  import { untrack } from 'svelte'
  import { explainFrame, type Frame } from '../solver'
  import FrameCanvas, { type Tool } from './FrameCanvas.svelte'
  import type { FrameEditor } from './frameEditor.svelte'
  import { FRAME_EXAMPLES } from './frameExamples'
  import FrameList from './FrameList.svelte'
  import GroupList from './GroupList.svelte'
  import HowPanel from './HowPanel.svelte'
  import LoadChoice from './LoadChoice.svelte'
  import Workspace from './Workspace.svelte'

  interface Props {
    editor: FrameEditor
    onpick: (frame: Frame) => void
    problem: string
    ondismiss: () => void
  }
  let { editor, onpick, problem, ondismiss }: Props = $props()

  const TOOLS: [Tool, string][] = [
    ['move', 'Move'],
    ['joint', 'Joint'],
    ['member', 'Member'],
    ['pin', 'Pin'],
    ['roller', 'Roller'],
    ['fixed', 'Fixed'],
    ['load', 'Load'],
  ]
  let tool = $state<Tool>('move')

  // Only worked out while the panel is open.
  const steps = $derived(editor.result.ok ? explainFrame(editor.frame, editor.choice, editor.result) : [])

  // A blank frame starts ready to draw. A finished one starts ready to move.
  $effect.pre(() => {
    void editor.generation
    tool = untrack(() => editor.frame.joints.length) === 0 ? 'joint' : 'move'
  })
</script>

<Workspace examples={FRAME_EXAMPLES} current={editor.frame} {onpick} {problem} {ondismiss} working={editor.result.ok ? working : null}>
  {#snippet tools()}
    <div class="tools" role="group" aria-label="Drawing tools">
      {#each TOOLS as [name, label] (name)}
        <button aria-pressed={tool === name} onclick={() => (tool = name)}>{label}</button>
      {/each}
    </div>
  {/snippet}

  {#snippet canvas()}
    <FrameCanvas {editor} {tool} />
  {/snippet}

  {#snippet side()}
    <LoadChoice {editor} />
    <FrameList {editor} />
    <details>
      <summary>Advanced</summary>
      <GroupList {editor} />
    </details>
  {/snippet}
</Workspace>

{#snippet working()}<HowPanel method="the stiffness method" {steps} />{/snippet}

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
