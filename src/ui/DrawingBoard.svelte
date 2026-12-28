<script lang="ts" module>
  import type { Part, Point } from './trussEdits'
  import type { View } from './trussView'

  /** What pressing, dragging and releasing may change. */
  export interface BoardEdits {
    addJoint: (point: Point) => void
    connect: (from: string, to: string) => void
    moveJoint: (name: string, point: Point) => void
    select: (part: Part | null) => void
    /** Ends one undo step. */
    settle: () => void
  }

  /** What changes only when the structure or the view does. */
  export interface Drawing {
    view: View
    /** The joint a new member is being drawn from. */
    from: string | null
  }

  /** What follows the pointer. */
  export interface Scene {
    view: View
    /** A member being drawn, from a joint to the pointer. */
    pending: { from: string; to: Point } | null
    pointer: Point | null
    /** Whether a joint is being dragged. */
    dragging: boolean
  }
</script>

<script lang="ts">
  // The canvas trusses and frames are drawn on, with the Move, Joint and Member tools.
  import { untrack, type Snippet } from 'svelte'
  import { jointAt, snapPoint } from './trussEdits'
  import { fitView, keepOrFit, partAt, type Sketch } from './trussView'

  interface Props {
    layout: Sketch
    /** Goes up when a whole new project is loaded. */
    generation: number
    tool: string
    edits: BoardEdits
    /** A click with any other tool. */
    onpart: (part: Part | null) => void
    /** Whether those tools act on members too. */
    usesMembers?: boolean
    hint: (from: string | null) => string
    status: string
    /** Draws the structure: `under` and `over` a member being drawn, one canvas when there is none. */
    draw: (under: CanvasRenderingContext2D, over: CanvasRenderingContext2D, drawing: Drawing) => void
    drawPointer: (ctx: CanvasRenderingContext2D, scene: Scene) => void
    label: string
    legend?: Snippet<[View]>
    /** Pixels kept clear above the highest joint, if more than usual is needed. */
    headroom?: number
  }
  let { layout, generation, tool, edits, onpart, usesMembers = false, hint, status, draw, drawPointer, label, legend, headroom }: Props =
    $props()

  let canvas: HTMLCanvasElement
  let width = $state(0)
  let height = $state(0)
  let view = $state.raw<View>(fitView(untrack(() => layout), 900, 600, untrack(() => headroom)))
  /** The joint being dragged. */
  let grabbed = $state<string | null>(null)
  /** The joint a new member starts from. */
  let start = $state<string | null>(null)
  let pointer = $state.raw<Point | null>(null)

  // A new project or window size gets a fresh view. Edits keep the view still.
  $effect.pre(() => {
    void generation
    if (width > 0 && height > 0) view = fitView(untrack(() => layout), width, height, headroom)
  })
  $effect.pre(() => {
    const drawn = layout
    if (grabbed === null && width > 0) view = keepOrFit(untrack(() => view), drawn, headroom)
  })
  $effect.pre(() => {
    void tool
    start = null
  })

  const from = $derived(start !== null && layout.joints.some((joint) => joint.name === start) ? start : null)

  // The structure is drawn off screen and kept, so that moving the pointer
  // only copies it and draws what follows the pointer.
  const below = document.createElement('canvas')
  const above = document.createElement('canvas')

  function fresh(layer: HTMLCanvasElement, ratio: number) {
    layer.width = Math.round(width * ratio)
    layer.height = Math.round(height * ratio)
    const ctx = layer.getContext('2d')!
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    return ctx
  }

  const drawn = $derived.by(() => {
    if (width === 0 || height === 0) return null
    const ratio = window.devicePixelRatio || 1
    const under = fresh(below, ratio)
    const over = from ? fresh(above, ratio) : under
    draw(under, over, { view, from })
    return { ratio, over: over === under ? null : above }
  })

  $effect(() => {
    if (!drawn) return
    const ctx = canvas.getContext('2d')!
    if (canvas.width !== below.width || canvas.height !== below.height) {
      canvas.width = below.width
      canvas.height = below.height
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(below, 0, 0)
    ctx.setTransform(drawn.ratio, 0, 0, drawn.ratio, 0, 0)
    drawPointer(ctx, { view, pending: from && pointer ? { from, to: pointer } : null, pointer, dragging: grabbed !== null })
    if (!drawn.over) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(drawn.over, 0, 0)
  })

  const pointOf = (event: PointerEvent): Point => ({ x: event.offsetX, y: event.offsetY })

  function press(event: PointerEvent) {
    // A second finger must not take hold of another joint mid-drag.
    if (event.button !== 0 || !event.isPrimary) return
    const part = partAt(layout, view, pointOf(event))
    const joint = part?.kind === 'joint' ? part.name : null
    edits.settle()
    pointer = pointOf(event)
    canvas.setPointerCapture(event.pointerId)

    if (tool === 'member') {
      if (from && joint && joint !== from) connect(from, joint)
      else start = joint === from ? null : joint
      return
    }
    if (tool === 'joint' && !joint) {
      const place = snapPoint(view.toMetres(pointOf(event)))
      const there = jointAt(layout, place)
      if (there) edits.select({ kind: 'joint', name: there.name })
      else edits.addJoint(place)
      return
    }
    edits.select(part)
    if (tool !== 'move' && tool !== 'joint') onpart(part)
    else if (joint) grabbed = joint
  }

  function move(event: PointerEvent) {
    if (!event.isPrimary) return
    pointer = pointOf(event)
    if (grabbed === null) return
    edits.moveJoint(grabbed, snapPoint(view.toMetres(pointer)))
  }

  function release(event: PointerEvent) {
    if (!event.isPrimary) return
    // Dragging from one joint to another also connects them.
    if (tool === 'member' && from) {
      const part = partAt(layout, view, pointOf(event))
      if (part?.kind === 'joint' && part.name !== from) connect(from, part.name)
    }
    grabbed = null
    edits.settle()
  }

  function connect(a: string, b: string) {
    edits.connect(a, b)
    start = null
  }

  const cursor = $derived.by(() => {
    if (grabbed !== null) return 'grabbing'
    const part = pointer && partAt(layout, view, pointer)
    if (tool === 'joint' && !part) return 'crosshair'
    if (part?.kind === 'joint') return tool === 'move' || tool === 'joint' ? 'grab' : 'pointer'
    return part && (tool === 'move' || usesMembers) ? 'pointer' : 'default'
  })
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (start = null)} />

<div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas
    bind:this={canvas}
    style:cursor
    aria-label={label}
    onpointerdown={press}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={release}
    onpointerleave={() => (pointer = null)}
  ></canvas>
  <p class="hint">{hint(from)}</p>
  <div class="status" role="status">
    {#if status}<p>{status}</p>{/if}
  </div>
  {@render legend?.(view)}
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
  .stage :global(.legend) {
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
  .stage :global(.legend span),
  .stage :global(.legend label) {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  /* A long name is cut short, or it would cover the drawing. */
  .stage :global(.legend span) {
    min-width: 0;
  }
  .stage :global(.legend strong) {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .stage :global(.legend label) {
    pointer-events: auto;
  }
  .stage :global(.legend input) {
    margin: 0;
  }
  .stage :global(.legend i) {
    width: 18px;
    height: 5px;
    border-radius: 2px;
  }
  .stage :global(.legend .thin) {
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
