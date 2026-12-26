<script lang="ts" module>
  export type Tool = 'move' | 'joint' | 'member' | 'pin' | 'roller' | 'load'
</script>

<script lang="ts">
  import { untrack } from 'svelte'
  import { drawTruss } from './trussDraw'
  import { addJoint, addJointLoad, addMember, jointAt, moveJoint, snapPoint, toggleSupport, type Point } from './trussEdits'
  import { exaggeration, FORCE_COLOURS } from './trussForces'
  import type { TrussEditor } from './trussEditor.svelte'
  import { fitView, keepOrFit, partAt, type View } from './trussView'

  let { editor, tool }: { editor: TrussEditor; tool: Tool } = $props()

  let canvas: HTMLCanvasElement
  let width = $state(0)
  let height = $state(0)
  let view = $state.raw<View>(fitView(untrack(() => editor.truss), 900, 600))
  /** The joint being dragged. */
  let grabbed = $state<string | null>(null)
  /** The joint a new member starts from. */
  let start = $state<string | null>(null)
  let pointer = $state.raw<Point | null>(null)
  let showDeflected = $state(true)

  // A new truss or window size gets a fresh view. Edits keep the view still.
  $effect.pre(() => {
    void editor.generation
    if (width > 0 && height > 0) view = fitView(untrack(() => editor.truss), width, height)
  })
  $effect.pre(() => {
    const { truss } = editor
    if (grabbed === null && width > 0) view = keepOrFit(untrack(() => view), truss)
  })
  $effect.pre(() => {
    void tool
    start = null
  })

  const from = $derived(start !== null && editor.truss.joints.some((joint) => joint.name === start) ? start : null)
  const hint = $derived.by(() => {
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
  })
  const status = $derived.by(() => {
    if (!editor.result.ok) return editor.result.message
    const isLoaded = editor.truss.joints.some((joint) => joint.right !== 0 || joint.down !== 0)
    return isLoaded ? '' : 'No loads yet. Choose Load, then click a joint.'
  })

  $effect(() => {
    if (width === 0 || height === 0) return
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawTruss(ctx, {
      truss: editor.truss,
      result: editor.result,
      view,
      selected: editor.selected,
      pending: from && pointer ? { from, to: pointer } : null,
      showDeflected,
    })
  })

  const pointOf = (event: PointerEvent): Point => ({ x: event.offsetX, y: event.offsetY })

  function press(event: PointerEvent) {
    if (event.button !== 0) return
    const part = partAt(editor.truss, view, pointOf(event))
    const joint = part?.kind === 'joint' ? part.name : null
    editor.settle()
    pointer = pointOf(event)
    canvas.setPointerCapture(event.pointerId)

    if (tool === 'member') {
      if (from && joint && joint !== from) connect(from, joint)
      else start = joint === from ? null : joint
      return
    }
    if (tool === 'joint' && !joint) {
      const place = snapPoint(view.toMetres(pointOf(event)))
      const there = jointAt(editor.truss, place)
      if (there) {
        editor.select({ kind: 'joint', name: there.name })
        return
      }
      const added = addJoint(editor.truss, place)
      editor.change(added.truss)
      editor.select({ kind: 'joint', name: added.name })
      return
    }
    editor.select(part)
    if (!joint) return
    if (tool === 'pin' || tool === 'roller') editor.change(toggleSupport(editor.truss, joint, tool))
    else if (tool === 'load') editor.change(addJointLoad(editor.truss, joint))
    else grabbed = joint
  }

  function move(event: PointerEvent) {
    pointer = pointOf(event)
    if (grabbed === null) return
    editor.change(moveJoint(editor.truss, grabbed, snapPoint(view.toMetres(pointer))), 'drag')
  }

  function release(event: PointerEvent) {
    // Dragging from one joint to another also connects them.
    if (tool === 'member' && from) {
      const part = partAt(editor.truss, view, pointOf(event))
      if (part?.kind === 'joint' && part.name !== from) connect(from, part.name)
    }
    grabbed = null
    editor.settle()
  }

  function connect(a: string, b: string) {
    editor.change(addMember(editor.truss, a, b))
    editor.select({ kind: 'member', from: a, to: b })
    start = null
  }

  const cursor = $derived.by(() => {
    if (grabbed !== null) return 'grabbing'
    const part = pointer && partAt(editor.truss, view, pointer)
    if (tool === 'joint' && !part) return 'crosshair'
    if (part?.kind === 'joint') return tool === 'move' || tool === 'joint' ? 'grab' : 'pointer'
    return part && tool === 'move' ? 'pointer' : 'default'
  })
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (start = null)} />

<div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas
    bind:this={canvas}
    style:cursor
    aria-label="The truss with its supports and loads. Joints and members can also be edited in the list."
    onpointerdown={press}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={release}
    onpointerleave={() => (pointer = null)}
  ></canvas>
  <p class="hint">{hint}</p>
  <div class="status" role="status">
    {#if status}<p>{status}</p>{/if}
  </div>
  {#if editor.result.ok && !status}
    <div class="legend">
      <span><i style:background={FORCE_COLOURS.tension}></i>T: tension (+)</span>
      <span><i style:background={FORCE_COLOURS.compression}></i>C: compression (−)</span>
      <span><i class="thin" style:background={FORCE_COLOURS.zero}></i>0: no force</span>
      <span>in kN</span>
      <label>
        <input type="checkbox" bind:checked={showDeflected} />
        Deflected shape, exaggerated ×{exaggeration(editor.result, view.scale).toLocaleString('en-GB')}
      </label>
    </div>
  {/if}
</div>

<style>
  .stage {
    position: relative;
    /* Fills the window, less the header, examples, buttons and footer. */
    height: max(600px, calc(100vh - 204px));
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    /* Joints can be dragged any way, so the canvas takes every gesture. */
    touch-action: none;
  }
  .hint,
  .status {
    position: absolute;
    left: 50%;
    width: max-content;
    max-width: calc(100% - 24px);
    transform: translateX(-50%);
    pointer-events: none;
    text-align: center;
  }
  .hint {
    top: 10px;
    margin: 0;
    padding: 3px 12px;
    border-radius: 99px;
    background: #ffffffe0;
    color: var(--soft);
  }
  .status {
    bottom: 30px;
  }
  .legend {
    position: absolute;
    bottom: 26px;
    left: 44px;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    max-width: calc(100% - 56px);
    padding: 5px 12px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: #fffffff0;
    font-size: 13px;
    pointer-events: none;
  }
  .legend span,
  .legend label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .legend label {
    pointer-events: auto;
  }
  .legend input {
    margin: 0;
  }
  .legend i {
    width: 18px;
    height: 5px;
    border-radius: 2px;
  }
  .legend .thin {
    height: 2.5px;
  }
  .status p {
    max-width: 560px;
    margin: 0;
    padding: 10px 16px;
    border: 1px solid #ecdcae;
    border-radius: 12px;
    background: #fff7e0;
  }
</style>
