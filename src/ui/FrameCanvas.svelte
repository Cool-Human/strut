<script lang="ts" module>
  export type Tool = 'move' | 'joint' | 'member' | 'pin' | 'roller' | 'fixed' | 'load'
</script>

<script lang="ts">
  import DrawingBoard, { type BoardEdits, type Scene } from './DrawingBoard.svelte'
  import { drawFrame, HEADROOM } from './frameDraw'
  import { addJoint, addJointLoad, addMember, addUniform, moveJoint, nextGroup, toggleSupport } from './frameEdits'
  import type { FrameEditor } from './frameEditor.svelte'
  import type { Part } from './trussEdits'

  let { editor, tool }: { editor: FrameEditor; tool: Tool } = $props()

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
  const isUnloaded = $derived(
    editor.caseIndex !== null && editor.frame.cases[editor.caseIndex]!.loads.length === 0,
  )
  const status = $derived.by(() => {
    if (!editor.result.ok) return editor.result.message
    return isUnloaded ? 'No loads yet. Choose Load, then click a joint or member.' : ''
  })

  function draw(ctx: CanvasRenderingContext2D, { view, pending }: Scene) {
    const { frame, result, caseIndex } = editor
    drawFrame(ctx, {
      frame,
      // Without a solution there are only the case's own loads to show.
      loads: result.ok ? result.loads : caseIndex === null ? [] : frame.cases[caseIndex]!.loads,
      result,
      view,
      selected: editor.selected,
      pending,
    })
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
  label="The frame with its supports and loads. Joints and members can also be edited in the list."
/>
