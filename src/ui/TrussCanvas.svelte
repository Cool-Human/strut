<script lang="ts" module>
  export type Tool = 'move' | 'joint' | 'member' | 'pin' | 'roller' | 'load'
</script>

<script lang="ts">
  import DrawingBoard, { type BoardEdits, type Drawing, type Scene } from './DrawingBoard.svelte'
  import { ZOOMED_OUT } from './crowding'
  import { drawPending, drawTruss } from './trussDraw'
  import { addJoint, addJointLoad, addMember, moveJoint, toggleSupport, type Part } from './trussEdits'
  import { exaggeration, FORCE_COLOURS } from './trussForces'
  import type { TrussEditor } from './trussEditor.svelte'
  import { isZoomedOut, byName, type View } from './trussView'

  let { editor, tool }: { editor: TrussEditor; tool: Tool } = $props()

  let showDeflected = $state(true)

  const edits: BoardEdits = {
    addJoint(point) {
      const added = addJoint(editor.truss, point)
      editor.change(added.truss)
      editor.select({ kind: 'joint', name: added.name })
    },
    connect(from, to) {
      editor.change(addMember(editor.truss, from, to))
      editor.select({ kind: 'member', from, to })
    },
    moveJoint: (name, point) => editor.change(moveJoint(editor.truss, name, point), 'drag'),
    select: (part) => editor.select(part),
    settle: () => editor.settle(),
  }

  function use(part: Part | null) {
    if (part?.kind !== 'joint') return
    if (tool === 'pin' || tool === 'roller') editor.change(toggleSupport(editor.truss, part.name, tool))
    else if (tool === 'load') editor.change(addJointLoad(editor.truss, part.name))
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
      case 'load':
        return 'Click a joint to add 10 kN down. Change the size in the list.'
    }
  }
  const status = $derived.by(() => {
    const { project, result } = editor.shown
    if (!result) return editor.waiting
    if (!result.ok) return result.message
    const isLoaded = project.joints.some((joint) => joint.right !== 0 || joint.down !== 0)
    return isLoaded ? '' : 'No loads yet. Choose Load, then click a joint.'
  })

  function draw(under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, { view, from }: Drawing) {
    const { project, result } = editor.shown
    drawTruss(under, over, {
      truss: project,
      result,
      view,
      selected: editor.selected,
      from,
      showDeflected,
    })
  }

  function drawPointer(ctx: CanvasRenderingContext2D, { view, pending }: Scene) {
    if (pending) drawPending(ctx, view.toPx(byName(editor.truss.joints).get(pending.from)!), pending.to)
  }
</script>

<DrawingBoard
  layout={editor.truss}
  generation={editor.generation}
  {tool}
  {edits}
  onpart={use}
  {hint}
  {status}
  {draw}
  {drawPointer}
  label="The truss with its supports and loads. Joints and members can also be edited in the list."
>
  {#snippet legend(view: View)}
    {const result = $derived(editor.shown.result)}
    {const isSolved = $derived(result?.ok && !status)}
    {const isZoomed = $derived(isZoomedOut(editor.shown.project, view.scale))}
    {#if isSolved || isZoomed}
      <div class="legend">
        {#if result?.ok && !status}
          <span><i style:background={FORCE_COLOURS.tension}></i>T: tension (+)</span>
          <span><i style:background={FORCE_COLOURS.compression}></i>C: compression (−)</span>
          <span><i class="thin" style:background={FORCE_COLOURS.zero}></i>0: no force</span>
          <span>in kN</span>
          <label>
            <input type="checkbox" bind:checked={showDeflected} />
            Deflected shape, exaggerated ×{exaggeration(result, view.scale).toLocaleString('en-GB')}
          </label>
        {/if}
        {#if isZoomed}<span>{ZOOMED_OUT}</span>{/if}
      </div>
    {/if}
  {/snippet}
</DrawingBoard>
