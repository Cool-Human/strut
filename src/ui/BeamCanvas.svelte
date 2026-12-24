<script lang="ts">
  import { drawDiagrams, keyPositions } from './diagrams'
  import { drawBeam } from './draw'
  import { dragTo, type Handle } from './edits'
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

  const layout = $derived(layoutFor(editor.beam, width, height))
  const cursor = $derived(
    !(grabbed ?? over) ? 'default' : (grabbed ?? over)!.part !== 'whole' ? 'ew-resize' : grabbed ? 'grabbing' : 'grab',
  )

  $effect(() => {
    if (width === 0 || height === 0) return
    const ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawBeam(ctx, editor.beam, editor.result, layout, editor.selected)
    if (editor.result.ok) drawDiagrams(ctx, editor.result, layout, hover)
  })

  /** Catches on nearby jumps and peaks, so exact values are easy to read. */
  function readingPosition(px: number): number | null {
    if (!editor.result.ok || px < layout.left - 12 || px > layout.right + 12) return null
    const near = keyPositions(editor.result)
      .map((x) => ({ x, gap: Math.abs(layout.toPx(x) - px) }))
      .sort((a, b) => a.gap - b.gap)[0]
    if (near && near.gap <= 7) return near.x
    return Math.min(Math.max(Number(layout.toX(px).toFixed(2)), 0), editor.beam.length)
  }

  const find = (event: PointerEvent) =>
    hitTest(editor.beam, layout, event.offsetX, event.offsetY, editor.selected)

  function press(event: PointerEvent) {
    if (event.button !== 0) return
    const handle = find(event)
    editor.settle()
    editor.select(handle && { kind: handle.kind, index: handle.index })
    if (!handle) return
    grabbed = handle
    hover = null
    canvas.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent) {
    if (!grabbed) {
      over = find(event)
      hover = over ? null : readingPosition(event.offsetX)
      return
    }
    const next = dragTo(editor.beam, grabbed, layout.toX(event.offsetX))
    // Snapping means most moves change nothing. Those are not worth an undo.
    if (JSON.stringify(next) !== JSON.stringify(editor.beam)) editor.change(next, 'drag')
  }

  function release() {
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
    {#if !editor.result.ok}<p>{editor.result.message}</p>{/if}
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
