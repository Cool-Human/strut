<script lang="ts">
  import { barName, type FrameBar, type FrameJoint, type FrameSupport } from '../solver'
  import { format } from '../solver/format'
  import {
    addPointLoad,
    isOn,
    jointLoad,
    removeLoad,
    setJointLoad,
    setJointPlace,
    setLoad,
    setMember,
    setSupport,
    setUniform,
    totalLoads,
    uniformLoad,
    type MemberLoad,
  } from './frameEdits'
  import { memberValueText, type FrameView } from './frameDiagrams'
  import type { FrameEditor } from './frameEditor.svelte'
  import NumberField from './NumberField.svelte'
  import { LISTED, shortlist, showingDrawn } from './shortlist'
  import type { Part } from './trussEdits'
  import { byName } from './trussView'

  let { editor, show }: { editor: FrameEditor; show: FrameView } = $props()

  const frame = $derived(editor.frame)
  const selected = $derived(editor.selected)
  const caseIndex = $derived(editor.caseIndex)
  const loads = $derived(caseIndex === null ? [] : frame.cases[caseIndex]!.loads)
  /** The result on screen, and its members by name. */
  const solved = $derived.by(() => {
    const { project, result } = editor.shown
    if (!result?.ok) return null
    const members = new Map(project.members.map(({ from, to }, n) => [`${from} ${to}`, result.members[n]!]))
    return { loads: result.loads, members }
  })
  /** What rows describe: the factored loads while a combination is on screen. */
  const shown = $derived(solved ? totalLoads(solved.loads) : loads)
  const SUPPORT_NAMES: Record<FrameSupport, string> = { pin: 'Pin', roller: 'Roller', fixed: 'Fixed' }

  const isJoint = (name: string) => selected?.kind === 'joint' && selected.name === name
  const isMember = (from: string, to: string) =>
    selected?.kind === 'member' &&
    ((selected.from === from && selected.to === to) || (selected.from === to && selected.to === from))
  const toggle = (part: Part, isOpen: boolean) => editor.select(isOpen ? null : part)
  const onsettle = () => editor.settle()

  const forces = (right: number, down: number, unit: string) =>
    [
      right && `${format(Math.abs(right))} ${unit} ${right > 0 ? '→' : '←'}`,
      down && `${format(Math.abs(down))} ${unit} ${down > 0 ? '↓' : '↑'}`,
    ].filter(Boolean)

  const turning = (moment: number) => moment && `${moment > 0 ? '↺' : '↻'} ${format(Math.abs(moment))} kN·m`

  /** The loads shown, by joint or by member, so no row searches them all. */
  const shownOn = $derived.by(() => {
    const on = new Map<string, typeof shown>()
    for (const load of shown) {
      const key = load.type === 'joint' ? load.joint : `${load.from} ${load.to}`
      const own = on.get(key)
      if (own) own.push(load)
      else on.set(key, [load])
    }
    return on
  })
  const joints = $derived(
    shortlist(frame.joints, selected?.kind === 'joint' ? frame.joints.findIndex((j) => j.name === selected.name) : -1),
  )
  const members = $derived(
    shortlist(frame.members, selected?.kind === 'member' ? frame.members.findIndex((bar) => isMember(bar.from, bar.to)) : -1),
  )

  function lengthOf(from: string, to: string): number {
    const [a, b] = [byName(frame.joints).get(from)!, byName(frame.joints).get(to)!]
    return Math.hypot(b.x - a.x, b.y - a.y)
  }

  function describeJoint({ name, x, y, support }: FrameJoint): string {
    const own = (shownOn.get(name) ?? []).flatMap((load) => (load.type === 'joint' ? [load] : []))
    const words = own.flatMap(({ right, down, moment }) => [
      ...forces(right, down, 'kN'),
      turning(moment),
    ])
    return [`(${format(x)}, ${format(y)})`, support && SUPPORT_NAMES[support], ...words].filter(Boolean).join(', ')
  }

  function describeMember({ from, to, releaseFrom, releaseTo }: FrameBar): string {
    // With a diagram on screen the row gives that member's largest value.
    const member = solved?.members.get(`${from} ${to}`)
    if (member && show !== 'loads' && show !== 'deflected') return memberValueText(member, show)
    const words = (shownOn.get(`${from} ${to}`) ?? []).flatMap((load) =>
      !isOn(load, from, to)
        ? []
        : load.type === 'moment'
          ? [turning(load.moment)]
          : forces(load.right, load.down, load.type === 'point' ? 'kN' : 'kN/m'),
    )
    const hinges = [releaseFrom && from, releaseTo && to].filter(Boolean)
    return [`${format(lengthOf(from, to))} m`, ...words, hinges.length && `hinge at ${hinges.join(' and ')}`]
      .filter(Boolean)
      .join(', ')
  }

  const place = (name: string, axis: 'x' | 'y', value: number) =>
    editor.change(setJointPlace(frame, name, { [axis]: value }), `${name}-${axis}`)
  const onJoint = (name: string, part: 'right' | 'down' | 'moment', value: number) =>
    editor.change(setJointLoad(frame, caseIndex!, name, { [part]: value }), `${name}-load-${part}`)
  const onUniform = (from: string, to: string, part: 'right' | 'down', value: number) =>
    editor.change(setUniform(frame, caseIndex!, from, to, { [part]: value }), `${from}-${to}-uniform-${part}`)
  const onPlaced = (index: number, load: MemberLoad, part: string, value: number) =>
    editor.change(setLoad(frame, caseIndex!, index, { ...load, [part]: value }), `load-${index}-${part}`)

  /** Ticks and lists are one change each. */
  function commit(next: typeof frame) {
    editor.change(next)
    editor.settle()
  }
</script>

<section aria-label="Joints">
  <h2>Joints</h2>
  {#if frame.joints.length === 0}
    <p class="hint">None yet. Choose Joint, then click the grid.</p>
  {/if}
  {#each joints as { item: joint } (joint.name)}
    <div class={['item', { open: isJoint(joint.name) }]}>
      <button class="row" aria-expanded={isJoint(joint.name)} onclick={() => toggle({ kind: 'joint', name: joint.name }, isJoint(joint.name))}>
        <strong>{joint.name}</strong>
        <span>{describeJoint(joint)}</span>
      </button>
      {#if isJoint(joint.name)}
        <div class="fields">
          <NumberField label="Across" unit="m" value={joint.x} onchange={(x) => place(joint.name, 'x', x)} {onsettle} />
          <NumberField label="Up" unit="m" value={joint.y} onchange={(y) => place(joint.name, 'y', y)} {onsettle} />
          <label class="choice">
            <span>Support</span>
            <select
              value={joint.support ?? ''}
              onchange={(event) =>
                commit(setSupport(frame, joint.name, (event.currentTarget.value || null) as FrameSupport | null))}
            >
              <option value="">None</option>
              {#each Object.entries(SUPPORT_NAMES) as [type, name] (type)}<option value={type}>{name}</option>{/each}
            </select>
          </label>
          {#if caseIndex === null}
            <p class="hint">Choose a load case to change loads.</p>
          {:else}
            {const load = $derived(jointLoad(loads, joint.name))}
            <NumberField
              label="Load to the right"
              unit="kN"
              value={load?.right ?? 0}
              onchange={(value) => onJoint(joint.name, 'right', value)}
              {onsettle}
            />
            <NumberField
              label="Load downward"
              unit="kN"
              value={load?.down ?? 0}
              onchange={(value) => onJoint(joint.name, 'down', value)}
              {onsettle}
            />
            <NumberField
              label="Moment (↺ is +)"
              unit="kN·m"
              value={load?.moment ?? 0}
              onchange={(value) => onJoint(joint.name, 'moment', value)}
              {onsettle}
            />
          {/if}
          <button class="delete" onclick={() => editor.remove({ kind: 'joint', name: joint.name })}>Delete joint</button>
        </div>
      {/if}
    </div>
  {/each}
  {#if frame.joints.length > LISTED}<p class="more">{showingDrawn(frame.joints.length)}</p>{/if}
</section>

<section aria-label="Members">
  <h2>Members</h2>
  {#if frame.members.length === 0}
    <p class="hint">None yet. Choose Member, then click two joints.</p>
  {/if}
  <!-- A file can connect two joints twice, so the key needs the place too. -->
  {#each members as { item: member, index } (`${member.from} ${member.to} ${index}`)}
    {const { from, to } = $derived(member)}
    <div class={['item', { open: isMember(from, to) }]}>
      <button class="row" aria-expanded={isMember(from, to)} onclick={() => toggle({ kind: 'member', from, to }, isMember(from, to))}>
        <strong>{barName(member)}</strong>
        <span>{describeMember(member)}</span>
      </button>
      {#if isMember(from, to)}
        <div class="fields">
          <span>{format(lengthOf(from, to))} m long</span>
          {#if frame.groups.length > 1}
            <label class="choice">
              <span>Group</span>
              <select
                value={member.group}
                onchange={(event) => commit(setMember(frame, from, to, { group: event.currentTarget.value }))}
              >
                {#each frame.groups as { name } (name)}<option value={name}>{name}</option>{/each}
              </select>
            </label>
          {/if}
          {#each [['releaseFrom', from], ['releaseTo', to]] as const as [key, end] (key)}
            <label class="check">
              <input
                type="checkbox"
                checked={member[key]}
                onchange={(event) => commit(setMember(frame, from, to, { [key]: event.currentTarget.checked }))}
              />
              Hinge at {end}
            </label>
          {/each}
          {#if caseIndex === null}
            <p class="hint">Choose a load case to change loads.</p>
          {:else}
            {const uniform = $derived(uniformLoad(loads, from, to))}
            <NumberField
              label="Uniform load to the right"
              unit="kN/m"
              value={uniform?.right ?? 0}
              onchange={(value) => onUniform(from, to, 'right', value)}
              {onsettle}
            />
            <NumberField
              label="Uniform load downward"
              unit="kN/m"
              value={uniform?.down ?? 0}
              onchange={(value) => onUniform(from, to, 'down', value)}
              {onsettle}
            />
            {#each loads as load, index (index)}
              {#if load.type === 'point' && isOn(load, from, to)}
                <div class="point" role="group" aria-label="Point load">
                  {@render field(index, load, `Distance from ${from}`, 'm', 'at', load.at)}
                  {@render field(index, load, 'To the right', 'kN', 'right', load.right)}
                  {@render field(index, load, 'Downward', 'kN', 'down', load.down)}
                  {@render remove(index)}
                </div>
              {:else if load.type === 'part' && isOn(load, from, to)}
                <div class="point" role="group" aria-label="Uniform load on part of the member">
                  <span>On part of the member</span>
                  {@render field(index, load, `Starts, from ${from}`, 'm', 'start', load.start)}
                  {@render field(index, load, `Ends, from ${from}`, 'm', 'end', load.end)}
                  {@render field(index, load, 'To the right', 'kN/m', 'right', load.right)}
                  {@render field(index, load, 'Downward', 'kN/m', 'down', load.down)}
                  {@render remove(index)}
                </div>
              {:else if load.type === 'moment' && isOn(load, from, to)}
                <div class="point" role="group" aria-label="Moment on the member">
                  {@render field(index, load, `Distance from ${from}`, 'm', 'at', load.at)}
                  {@render field(index, load, 'Moment (↺ is +)', 'kN·m', 'moment', load.moment)}
                  {@render remove(index)}
                </div>
              {/if}
            {/each}
            <button onclick={() => commit(addPointLoad(frame, caseIndex, from, to))}>Add point load</button>
          {/if}
          <button class="delete" onclick={() => editor.remove({ kind: 'member', from, to })}>Delete member</button>
        </div>
      {/if}
    </div>
  {/each}
  {#if frame.members.length > LISTED}<p class="more">{showingDrawn(frame.members.length)}</p>{/if}
</section>

{#snippet field(index: number, load: MemberLoad, label: string, unit: string, part: string, value: number)}
  <NumberField {label} {unit} {value} onchange={(next) => onPlaced(index, load, part, next)} {onsettle} />
{/snippet}

{#snippet remove(index: number)}
  <button class="delete" onclick={() => commit(removeLoad(frame, caseIndex!, index))}>Delete load</button>
{/snippet}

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
  .choice {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  select {
    width: 142px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: var(--target);
  }
  .check input {
    margin: 0;
    accent-color: var(--accent);
  }
  .point {
    display: grid;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .delete {
    justify-self: end;
    color: var(--danger);
  }
</style>
