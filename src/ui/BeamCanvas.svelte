<script lang="ts">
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
  })

  const find = (event: PointerEvent) =>
    hitTest(editor.beam, layout, event.offsetX, event.offsetY, editor.selected)

  function press(event: PointerEvent) {
    if (event.button !== 0) return
    const handle = find(event)
    editor.settle()
    editor.select(handle && { kind: handle.kind, index: handle.index })
    if (!handle) return
    grabbed = handle
    canvas.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent) {
    if (!grabbed) {
      over = find(event)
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
    onpointerleave={() => (over = null)}
  ></canvas>
</div>

<style>
  .stage {
    position: relative;
    flex: 1;
    min-height: 600px;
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
</style>
