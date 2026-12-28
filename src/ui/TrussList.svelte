<script lang="ts">
  import type { Joint, JointSupport } from '../solver'
  import { format } from '../solver/format'
  import { FORCE_COLOURS, forceKind, forceLabel } from './trussForces'
  import NumberField from './NumberField.svelte'
  import { LISTED, shortlist, showingDrawn } from './shortlist'
  import { setJoint, type Part } from './trussEdits'
  import type { TrussEditor } from './trussEditor.svelte'
  import { byName } from './trussView'

  let { editor }: { editor: TrussEditor } = $props()

  const truss = $derived(editor.truss)
  const selected = $derived(editor.selected)
  const SUPPORT_NAMES: Record<JointSupport, string> = { pin: 'Pin', roller: 'Roller' }

  const isJoint = (name: string) => selected?.kind === 'joint' && selected.name === name
  const isMember = (from: string, to: string) =>
    selected?.kind === 'member' &&
    ((selected.from === from && selected.to === to) || (selected.from === to && selected.to === from))
  const toggle = (part: Part, isOpen: boolean) => editor.select(isOpen ? null : part)

  const joints = $derived(
    shortlist(truss.joints, selected?.kind === 'joint' ? truss.joints.findIndex((j) => j.name === selected.name) : -1),
  )
  const members = $derived(
    shortlist(truss.members, selected?.kind === 'member' ? truss.members.findIndex((bar) => isMember(bar.from, bar.to)) : -1),
  )

  function describe({ x, y, support, right, down }: Joint): string {
    const loads = [
      right && `${format(Math.abs(right))} kN ${right > 0 ? '→' : '←'}`,
      down && `${format(Math.abs(down))} kN ${down > 0 ? '↓' : '↑'}`,
    ]
    return [`(${format(x)}, ${format(y)})`, support && SUPPORT_NAMES[support], ...loads].filter(Boolean).join(', ')
  }

  const edit = (name: string, changes: Partial<Joint>) =>
    editor.change(setJoint(truss, name, changes), `${name}-${Object.keys(changes)[0]}`)
  const onsettle = () => editor.settle()

  /** Member forces by name, from the truss and result on screen. */
  const forces = $derived.by(() => {
    const { project, result } = editor.shown
    return new Map(result?.ok ? project.members.map(({ from, to }, n) => [`${from} ${to}`, result.members[n]!.force]) : [])
  })

  function lengthOf(from: string, to: string): number {
    const [a, b] = [from, to].map((name) => byName(truss.joints).get(name)!)
    return Math.hypot(a!.x - b!.x, a!.y - b!.y)
  }
</script>

{#snippet forceOf(force: number)}
  <b style:color={FORCE_COLOURS[forceKind(force)]}>{forceLabel(force, ' kN')}</b>
{/snippet}

<section aria-label="Joints">
  <h2>Joints</h2>
  {#if truss.joints.length === 0}
    <p class="hint">None yet. Choose Joint, then click the grid.</p>
  {/if}
  {#each joints as { item: joint } (joint.name)}
    <div class={['item', { open: isJoint(joint.name) }]}>
      <button class="row" aria-expanded={isJoint(joint.name)} onclick={() => toggle({ kind: 'joint', name: joint.name }, isJoint(joint.name))}>
        <strong>{joint.name}</strong>
        <span>{describe(joint)}</span>
      </button>
      {#if isJoint(joint.name)}
        <div class="fields">
          <NumberField label="Across" unit="m" value={joint.x} onchange={(x) => edit(joint.name, { x })} {onsettle} />
          <NumberField label="Up" unit="m" value={joint.y} onchange={(y) => edit(joint.name, { y })} {onsettle} />
          <label class="support">
            <span>Support</span>
            <select
              value={joint.support ?? ''}
              onchange={(event) => {
                edit(joint.name, { support: (event.currentTarget.value || null) as JointSupport | null })
                editor.settle()
              }}
            >
              <option value="">None</option>
              {#each Object.entries(SUPPORT_NAMES) as [type, name] (type)}<option value={type}>{name}</option>{/each}
            </select>
          </label>
          <NumberField
            label="Load to the right"
            unit="kN"
            value={joint.right}
            onchange={(right) => edit(joint.name, { right })}
            {onsettle}
          />
          <NumberField
            label="Load downward"
            unit="kN"
            value={joint.down}
            onchange={(down) => edit(joint.name, { down })}
            {onsettle}
          />
          <button class="delete" onclick={() => editor.remove({ kind: 'joint', name: joint.name })}>Delete joint</button>
        </div>
      {/if}
    </div>
  {/each}
  {#if truss.joints.length > LISTED}<p class="more">{showingDrawn(truss.joints.length)}</p>{/if}
</section>

<section aria-label="Members">
  <h2>Members</h2>
  {#if truss.members.length === 0}
    <p class="hint">None yet. Choose Member, then click two joints.</p>
  {/if}
  <!-- A file can connect two joints twice, so the key needs the place too. -->
  {#each members as { item: { from, to }, index } (`${from} ${to} ${index}`)}
    <div class={['item', { open: isMember(from, to) }]}>
      <button class="row" aria-expanded={isMember(from, to)} onclick={() => toggle({ kind: 'member', from, to }, isMember(from, to))}>
        <strong>{from}{to}</strong>
        {#if forces.has(`${from} ${to}`)}
          {@render forceOf(forces.get(`${from} ${to}`)!)}
        {/if}
      </button>
      {#if isMember(from, to)}
        <div class="fields">
          <span>{format(lengthOf(from, to))} m long</span>
          <button class="delete" onclick={() => editor.remove({ kind: 'member', from, to })}>Delete member</button>
        </div>
      {/if}
    </div>
  {/each}
  {#if truss.members.length > LISTED}<p class="more">{showingDrawn(truss.members.length)}</p>{/if}
</section>

<style>
  .more {
    margin: 4px 0 8px;
    color: var(--soft);
  }
  .hint {
    margin: 0;
    padding: 4px 0;
    color: var(--soft);
  }
  /* Ruled rows, like a table. The bar at the left marks the open one. */
  .item {
    border-bottom: 1px solid var(--line);
    border-left: 3px solid transparent;
  }
  .item.open {
    border-left-color: var(--accent);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 4px 4px 4px 3px;
    border: 0;
    border-radius: 0;
    background: var(--paper);
    text-align: left;
  }
  .row span {
    color: var(--soft);
    text-align: right;
  }
  .fields {
    display: grid;
    gap: 8px;
    padding: 8px 4px 8px 3px;
    background: var(--control);
  }
  .support {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  select {
    width: 142px;
  }
  .delete {
    justify-self: end;
    color: var(--danger);
  }
</style>
