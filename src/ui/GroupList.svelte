<script lang="ts">
  import type { Frame } from '../solver'
  import { addGroup, removeGroup, renameGroup, setGroup } from './frameEdits'
  import type { FrameEditor } from './frameEditor.svelte'
  import NumberField from './NumberField.svelte'
  import TextField from './TextField.svelte'

  let { editor }: { editor: FrameEditor } = $props()

  const frame = $derived(editor.frame)
  const PROPERTIES = [
    ['E', 'E (stiffness)', 'GPa'],
    ['A', 'A (area)', 'm²'],
    ['I', 'I (second moment)', 'm⁴'],
  ] as const

  function commit(next: Frame) {
    editor.change(next)
    editor.settle()
  }

  function users(group: string): string {
    const count = frame.members.filter((bar) => bar.group === group).length
    return `Used by ${count} ${count === 1 ? 'member' : 'members'}`
  }
</script>

<!-- Keyed by position, so renaming a group keeps its fields. -->
{#each frame.groups as group, index (index)}
  <div class="group" role="group" aria-label="Member group {group.name}">
    <TextField label="Name" value={group.name} onchange={(name) => commit(renameGroup(frame, index, name))} />
    {#each PROPERTIES as [key, label, unit] (key)}
      <NumberField
        {label}
        {unit}
        value={group[key]}
        lazy
        onchange={(value) => editor.change(setGroup(frame, index, { [key]: value }), `group-${index}-${key}`)}
        onsettle={() => editor.settle()}
      />
    {/each}
    <div class="foot">
      <span>{users(group.name)}</span>
      {#if frame.groups.length > 1}
        <button class="delete" onclick={() => commit(removeGroup(frame, index))}>Delete group</button>
      {/if}
    </div>
  </div>
{/each}
<button onclick={() => commit(addGroup(frame))}>Add member group</button>

<style>
  .group {
    display: grid;
    gap: 8px;
    margin: 8px 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--soft);
  }
  .delete {
    color: #b42318;
  }
</style>
