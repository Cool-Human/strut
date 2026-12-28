<script lang="ts">
  import { isBeamCrowded } from './crowding'
  import { drawDiagrams, drawHoverLine, drawHoverValues, keyPositions } from './diagrams'
  import { drawBeam } from './draw'
  import { dragTo, itemAt, type Handle } from './edits'
  import type { Editor } from './editor.svelte'
  import { hitTest, layoutFor } from './layout'

  let { editor }: { editor: Editor } = $props()

  let canvas: HTMLCanvasElement
  let width = $state(0)
  let height = $state(0)
  let grabbed = $state.raw<Handle | null>(null)
  let over = $state.raw<Handle | null>(null)
  /** Where the pointer is along the beam, in metres. */
  let hover = $state<number | null>(null)

  // Pointers act on the beam as it is now. What is drawn is the last beam to
  // have its result, which can be a moment behind.
  const layout = $derived(layoutFor(editor.beam, width, height))
  const shown = $derived(editor.shown)
  const solution = $derived(shown.result?.ok ? shown.result : null)
  const drawLayout = $derived(shown.project === editor.beam ? layout : layoutFor(shown.project, width, height))
  const cursor = $derived(
    !(grabbed ?? over) ? 'default' : (grabbed ?? over)!.part !== 'whole' ? 'ew-resize' : grabbed ? 'grabbing' : 'grab',
  )

  // The beam, its diagrams and their labels are drawn off screen and kept, so
  // that moving the pointer only copies them and draws the values read.
  const beamLayer = document.createElement('canvas')
  const diagramLayer = document.createElement('canvas')
  const labelLayer = document.createElement('canvas')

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
    // A newly added item is not on the beam being drawn yet.
    const selected = editor.selected && itemAt(shown.project, editor.selected) ? editor.selected : null
    drawBeam(fresh(beamLayer, ratio), shown.project, shown.result, drawLayout, selected)
    const diagrams = fresh(diagramLayer, ratio)
    const labels = fresh(labelLayer, ratio)
    const isCrowded = isBeamCrowded(shown.project, drawLayout.right - drawLayout.left)
    const plots = solution ? drawDiagrams(diagrams, labels, solution, drawLayout, isCrowded) : []
    return { ratio, plots }
  })

  $effect(() => {
    if (!drawn) return
    const ctx = canvas.getContext('2d')!
    if (canvas.width !== beamLayer.width || canvas.height !== beamLayer.height) {
      canvas.width = beamLayer.width
      canvas.height = beamLayer.height
    }
    const copy = (layer: HTMLCanvasElement) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(layer, 0, 0)
      ctx.setTransform(drawn.ratio, 0, 0, drawn.ratio, 0, 0)
    }
    const reading = solution ? hover : null
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    copy(beamLayer)
    if (reading !== null) drawHoverLine(ctx, drawLayout, reading)
    copy(diagramLayer)
    // Labels give way to the values being read.
    if (reading === null) copy(labelLayer)
    else if (solution) drawHoverValues(ctx, drawn.plots, solution, drawLayout, reading)
  })

  /** Catches on nearby jumps and peaks, so exact values are easy to read. */
  function readingPosition(px: number): number | null {
    if (!solution || px < drawLayout.left - 12 || px > drawLayout.right + 12) return null
    let near: number | null = null
    let gap = 7
    for (const x of keyPositions(solution)) {
      const next = Math.abs(drawLayout.toPx(x) - px)
      if (next < gap || (near === null && next === gap)) [near, gap] = [x, next]
    }
    if (near !== null) return near
    return Math.min(Math.max(Number(drawLayout.toX(px).toFixed(2)), 0), shown.project.length)
  }

  const find = (event: PointerEvent) =>
    hitTest(editor.beam, layout, event.offsetX, event.offsetY, editor.selected)

  function press(event: PointerEvent) {
    // A second finger must not take hold of another item mid-drag.
    if (event.button !== 0 || !event.isPrimary) return
    const handle = find(event)
    editor.settle()
    editor.select(handle && { kind: handle.kind, index: handle.index })
    if (!handle) return
    grabbed = handle
    hover = null
    canvas.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent) {
    if (!event.isPrimary) return
    // Deleted or undone mid-drag, its place in the list may now be another item's.
    if (grabbed && !(editor.selected?.kind === grabbed.kind && editor.selected.index === grabbed.index)) grabbed = null
    if (!grabbed) {
      over = find(event)
      hover = over ? null : readingPosition(event.offsetX)
      return
    }
    const next = dragTo(editor.beam, grabbed, layout.toX(event.offsetX))
    // Snapping means most moves change nothing. Those are not worth an undo.
    if (JSON.stringify(next) !== JSON.stringify(editor.beam)) editor.change(next, 'drag')
  }

  function release(event: PointerEvent) {
    if (!event.isPrimary) return
    grabbed = null
    editor.settle()
  }
</script>

<div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
  <canvas
    bind:this={canvas}
    style:cursor
    aria-label="The beam with its supports and loads. Every item can also be edited in the list."
    onpointerdown={press}
    onpointermove={move}
    onpointerup={release}
    onpointercancel={release}
    onpointerleave={() => {
      over = null
      hover = null
    }}
  ></canvas>
  <div class="problem" role="status">
    {#if !shown.result}
      {#if editor.waiting}<p>{editor.waiting}</p>{/if}
    {:else if !shown.result.ok}
      <p>{shown.result.message}</p>
    {/if}
  </div>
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
    /* Drags are sideways, so up-and-down swipes can still scroll the page. */
    touch-action: pan-y;
  }
  .problem {
    position: absolute;
    top: 50%;
    left: 50%;
    width: min(460px, 90%);
    transform: translateX(-50%);
    pointer-events: none;
  }
  .problem p {
    margin: 0;
    padding: 16px 20px;
    border: 1px solid #ecdcae;
    border-radius: 12px;
    background: #fff7e0;
    font-size: 16px;
    text-align: center;
  }
</style>
