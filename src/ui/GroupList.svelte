<script lang="ts">
  import type { Frame } from '../solver'
  import { addGroup, removeGroup, renameGroup, setGroup } from './frameEdits'
  import type { FrameEditor } from './frameEditor.svelte'
  import NumberField from './NumberField.svelte'
  import { areaInCm2, areaInM2, inertiaInCm4, inertiaInM4 } from './sectionUnits'
  import TextField from './TextField.svelte'

  let { editor }: { editor: FrameEditor } = $props()

  const frame = $derived(editor.frame)
  const same = (value: number) => value
  /** Name, label, unit shown, and how to change to that unit and back. */
  const PROPERTIES = [
    ['E', 'E (stiffness)', 'GPa', same, same],
    ['A', 'A (area)', 'cm²', areaInCm2, areaInM2],
    ['I', 'I (second moment)', 'cm⁴', inertiaInCm4, inertiaInM4],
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
    {#each PROPERTIES as [key, label, unit, show, keep] (key)}
      <NumberField
        {label}
        {unit}
        value={show(group[key])}
        lazy
        onchange={(value) => editor.change(setGroup(frame, index, { [key]: keep(value) }), `group-${index}-${key}`)}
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
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--soft);
  }
  .delete {
    color: var(--danger);
  }
</style>
