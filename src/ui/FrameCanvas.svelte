<script lang="ts" module>
  export type Tool = 'move' | 'joint' | 'member' | 'pin' | 'roller' | 'fixed' | 'load'
</script>

<script lang="ts">
  import { ZOOMED_OUT } from './crowding'
  import DrawingBoard, { type BoardEdits, type Drawing, type Scene } from './DrawingBoard.svelte'
  import { largestMovement, type FrameView } from './frameDiagrams'
  import { drawFrameResult, drawReading } from './frameDiagramDraw'
  import { drawFrame, HEADROOM } from './frameDraw'
  import { addJoint, addJointLoad, addMember, addUniform, moveJoint, nextGroup, toggleSupport, totalLoads } from './frameEdits'
  import type { FrameEditor } from './frameEditor.svelte'
  import { drawPending } from './trussDraw'
  import type { Part } from './trussEdits'
  import { FORCE_COLOURS, roundScale } from './trussForces'
  import { isZoomedOut, byName, type View } from './trussView'

  interface Props {
    editor: FrameEditor
    tool: Tool
    /** What is on screen. Without a solution it is the loads. */
    show: FrameView
    onshow: (show: FrameView) => void
  }
  let { editor, tool, show, onshow }: Props = $props()

  const VIEWS: [FrameView, string][] = [
    ['loads', 'Loads'],
    ['axial', 'Axial'],
    ['shear', 'Shear'],
    ['moment', 'Moment'],
    ['deflected', 'Deflected'],
  ]
  // The frame, load choice and result on screen, which match.
  const shown = $derived(editor.shown)
  const solution = $derived(shown.result?.ok ? shown.result : null)
  const combination = $derived(
    shown.choice.kind === 'combination' ? shown.project.combinations[shown.choice.index]!.name : null,
  )
  const factorFor = (view: View) =>
    solution ? roundScale(largestMovement(solution), view.scale).toLocaleString('en-GB') : ''
  /** The loads of the case on screen, or null while a combination is. */
  const caseLoads = $derived(shown.choice.kind === 'case' ? shown.project.cases[shown.choice.index]!.loads : null)

  const edits: BoardEdits = {
    addJoint(point) {
      const added = addJoint(editor.frame, point)
      editor.change(added.frame)
      editor.select({ kind: 'joint', name: added.name })
    },
    connect(from, to) {
      editor.change(addMember(editor.frame, from, to, nextGroup(editor.frame)))
      editor.select({ kind: 'member', from, to })
    },
    moveJoint: (name, point) => editor.change(moveJoint(editor.frame, name, point), 'drag'),
    select: (part) => editor.select(part),
    settle: () => editor.settle(),
  }

  function use(part: Part | null) {
    if (!part) return
    const { frame, caseIndex } = editor
    if (tool === 'load') {
      if (caseIndex === null) return
      editor.change(
        part.kind === 'joint'
          ? addJointLoad(frame, caseIndex, part.name)
          : addUniform(frame, caseIndex, part.from, part.to),
      )
    } else if (part.kind === 'joint' && (tool === 'pin' || tool === 'roller' || tool === 'fixed')) {
      editor.change(toggleSupport(frame, part.name, tool))
    }
  }

  function hint(from: string | null): string {
    switch (tool) {
      case 'move':
        return 'Drag a joint to move it. Click a joint or member to select it.'
      case 'joint':
        return 'Click the grid to add a joint.'
      case 'member':
        return from ? `Now click the joint to connect ${from} to.` : 'Click a joint, then the joint to connect it to.'
      case 'pin':
        return 'Click a joint to hold it in place, both across and up.'
      case 'roller':
        return 'Click a joint to stop it moving up or down. It can still roll sideways.'
      case 'fixed':
        return 'Click a joint to hold it completely, so it cannot move or turn.'
      case 'load':
        return editor.caseIndex === null
          ? 'Choose a load case to add loads.'
          : 'Click a joint to add 10 kN down, or a member to add 10 kN/m down. Change it in the list.'
    }
  }

  /** The case on screen has none. A combination has no case of its own. */
  const isUnloaded = $derived(caseLoads?.length === 0)
  const status = $derived.by(() => {
    if (!shown.result) return editor.waiting
    if (!shown.result.ok) return shown.result.message
    return isUnloaded ? 'No loads yet. Choose Load, then click a joint or member.' : ''
  })

  function draw(under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, { view, from }: Drawing) {
    const { project: frame, result } = shown
    if (show !== 'loads' && solution) {
      drawFrameResult(under, { frame, solution, show, view, selected: editor.selected })
      return
    }
    drawFrame(under, over, {
      frame,
      // Without a solution there are only the case's own loads to show.
      loads: solution ? totalLoads(solution.loads) : (caseLoads ?? []),
      result,
      view,
      selected: editor.selected,
      from,
    })
  }

  function drawPointer(ctx: CanvasRenderingContext2D, { view, pending, pointer, dragging }: Scene) {
    if (show !== 'loads' && solution) {
      if (tool === 'move' && !dragging && pointer) {
        drawReading(ctx, { frame: shown.project, solution, show, view, pointer })
      }
      return
    }
    if (pending) drawPending(ctx, view.toPx(byName(editor.frame.joints).get(pending.from)!), pending.to)
  }
</script>

<DrawingBoard
  layout={editor.frame}
  headroom={HEADROOM}
  generation={editor.generation}
  {tool}
  {edits}
  onpart={use}
  usesMembers={tool === 'load' && editor.caseIndex !== null}
  {hint}
  {status}
  {draw}
  {drawPointer}
  label="The frame with its supports and loads. Joints and members can also be edited in the list."
>
  {#snippet legend(view: View)}
    <div class="show" role="group" aria-label="Show">
      {#each VIEWS as [name, label] (name)}
        <button aria-pressed={show === name} disabled={name !== 'loads' && !solution} onclick={() => onshow(name)}>
          {label}
        </button>
      {/each}
    </div>
    {const isZoomed = $derived(isZoomedOut(shown.project, view.scale))}
    {#if (show !== 'loads' && !status) || isZoomed}
      <div class="legend">
        {#if show !== 'loads' && !status}
          {#if combination}<span><strong>{combination}</strong></span>{/if}
          {#if show === 'axial'}
            <span><i style:background={FORCE_COLOURS.tension}></i>T: tension (+)</span>
            <span><i style:background={FORCE_COLOURS.compression}></i>C: compression (−)</span>
            <span>in kN</span>
          {:else if show === 'shear'}
            <span>Shear in kN. Positive is drawn above a member, or to the left of an upright one</span>
          {:else if show === 'moment'}
            <span>Moment in kN·m, drawn on the tension side</span>
          {:else}
            <span>Deflected shape, exaggerated ×{factorFor(view)}</span>
          {/if}
        {/if}
        {#if isZoomed}<span>{ZOOMED_OUT}</span>{/if}
      </div>
    {/if}
  {/snippet}
</DrawingBoard>

<style>
  .show {
    position: absolute;
    top: 44px;
    left: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-width: calc(100% - 20px);
  }
  button {
    padding: 3px 10px;
    font-size: 13px;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: #e6eefc;
    color: #1d4fc4;
    font-weight: 600;
  }
  /* On a phone the hint above wraps to as many as three lines. */
  @media (max-width: 600px) {
    .show {
      top: 76px;
    }
    button {
      padding: 3px 6px;
    }
  }
</style>
