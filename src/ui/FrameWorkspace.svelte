<script lang="ts">
  import { untrack } from 'svelte'
  import { explainFrame, type Frame } from '../solver'
  import FrameCanvas, { type Tool } from './FrameCanvas.svelte'
  import type { FrameView } from './frameDiagrams'
  import type { FrameEditor } from './frameEditor.svelte'
  import { FRAME_EXAMPLES } from './frameExamples'
  import FrameList from './FrameList.svelte'
  import FrameResults from './FrameResults.svelte'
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
  let view = $state<FrameView>('moment')
  // The frame, load choice and result on screen, which match.
  const solved = $derived.by(() => {
    const { project, choice, result } = editor.shown
    return result?.ok ? { frame: project, choice, solution: result } : null
  })
  const show = $derived(solved ? view : 'loads')

  function choose(name: Tool) {
    tool = name
    // Drawing and loading are easier to follow with the loads on screen.
    if (name !== 'move') view = 'loads'
  }

  // Only worked out while the panel is open.
  const steps = $derived(solved ? explainFrame(solved.frame, solved.choice, solved.solution) : [])

  // A blank frame starts ready to draw. A finished one starts ready to move.
  $effect.pre(() => {
    void editor.generation
    const isBlank = untrack(() => editor.frame.joints.length) === 0
    tool = isBlank ? 'joint' : 'move'
    view = isBlank ? 'loads' : 'moment'
  })
</script>

<Workspace examples={FRAME_EXAMPLES} current={editor.frame} {onpick} {problem} {ondismiss} working={solved ? working : null}>
  {#snippet tools()}
    <div class="tools" role="group" aria-label="Drawing tools">
      {#each TOOLS as [name, label] (name)}
        <button aria-pressed={tool === name} onclick={() => choose(name)}>{label}</button>
      {/each}
    </div>
  {/snippet}

  {#snippet canvas()}
    <FrameCanvas {editor} {tool} {show} onshow={(next) => (view = next)} />
  {/snippet}

  {#snippet side()}
    <LoadChoice {editor} />
    <FrameList {editor} {show} />
    {#if solved}<FrameResults {...solved} />{/if}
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
