<script lang="ts">
  import type { Load, Support, SupportType } from '../solver'
  import { onBeam, setLoad, setSupport, type Item } from './edits'
  import type { Editor } from './editor.svelte'
  import { format } from '../solver/format'
  import NumberField from './NumberField.svelte'
  import { LISTED, shortlist, showingDrawn } from './shortlist'

  let { editor }: { editor: Editor } = $props()

  const beam = $derived(editor.beam)
  const onsettle = () => editor.settle()

  const SUPPORT_NAMES: Record<SupportType, string> = { pin: 'Pin', roller: 'Roller', fixed: 'Fixed' }
  const LOAD_NAMES = { point: 'Point load', udl: 'Distributed load', moment: 'Moment' }

  const isSelected = (kind: Item['kind'], index: number) =>
    editor.selected?.kind === kind && editor.selected.index === index

  const toggle = (kind: Item['kind'], index: number) =>
    editor.select(isSelected(kind, index) ? null : { kind, index })

  function describe(load: Load): string {
    if (load.type === 'point') return `${format(load.P)} kN at ${format(load.x)} m`
    if (load.type === 'moment') return `${format(load.M)} kN·m at ${format(load.x)} m`
    return `${format(load.w)} kN/m, ${format(load.start)} to ${format(load.end)} m`
  }

  const selectedIn = (kind: Item['kind']) => (editor.selected?.kind === kind ? editor.selected.index : -1)
  const supports = $derived(shortlist(beam.supports, selectedIn('support')))
  const loads = $derived(shortlist(beam.loads, selectedIn('load')))

  const editSupport = (index: number, support: Support, field: string) =>
    editor.change(setSupport(beam, index, support), `support-${index}-${field}`)
  const editLoad = (index: number, load: Load, field: string) =>
    editor.change(setLoad(beam, index, load), `load-${index}-${field}`)
</script>

<section aria-label="On your beam">
  <h2>On your beam</h2>
  {#if beam.supports.length + beam.loads.length === 0}
    <p class="hint">Nothing yet. Add supports first, then a load. Drag them to move them.</p>
  {/if}

  {#each supports as { item: support, index } (index)}
    <div class={['item', { open: isSelected('support', index) }]}>
      <button class="row" aria-expanded={isSelected('support', index)} onclick={() => toggle('support', index)}>
        <strong>{SUPPORT_NAMES[support.type]}</strong>
        <span>at {format(support.x)} m</span>
      </button>
      {#if isSelected('support', index)}
        <div class="fields">
          <label class="type">
            <span>Type</span>
            <select
              value={support.type}
              onchange={(event) => {
                editSupport(index, { ...support, type: event.currentTarget.value as SupportType }, 'type')
                editor.settle()
              }}
            >
              {#each Object.entries(SUPPORT_NAMES) as [type, name] (type)}
                <option value={type}>{name}</option>
              {/each}
            </select>
          </label>
          <NumberField
            label="Position"
            unit="m"
            value={support.x}
            onchange={(x) => editSupport(index, { ...support, x: onBeam(x, beam) }, 'x')}
            {onsettle}
          />
          <button class="delete" onclick={() => editor.remove({ kind: 'support', index })}>Delete support</button>
        </div>
      {/if}
    </div>
  {/each}

  {#if beam.supports.length > LISTED}<p class="more">{showingDrawn(beam.supports.length)}</p>{/if}

  {#each loads as { item: load, index } (index)}
    <div class={['item', { open: isSelected('load', index) }]}>
      <button class="row" aria-expanded={isSelected('load', index)} onclick={() => toggle('load', index)}>
        <strong>{LOAD_NAMES[load.type]}</strong>
        <span>{describe(load)}</span>
      </button>
      {#if isSelected('load', index)}
        <div class="fields">
          {#if load.type === 'point'}
            <NumberField
              label="Size (down is +)"
              unit="kN"
              value={load.P}
              onchange={(P) => editLoad(index, { ...load, P }, 'size')}
              {onsettle}
            />
          {:else if load.type === 'moment'}
            <NumberField
              label="Size (↺ is +)"
              unit="kN·m"
              value={load.M}
              onchange={(M) => editLoad(index, { ...load, M }, 'size')}
              {onsettle}
            />
          {:else}
            <NumberField
              label="Size (down is +)"
              unit="kN/m"
              value={load.w}
              onchange={(w) => editLoad(index, { ...load, w }, 'size')}
              {onsettle}
            />
          {/if}
          {#if load.type === 'udl'}
            <NumberField
              label="From"
              unit="m"
              value={load.start}
              onchange={(x) => editLoad(index, { ...load, start: onBeam(x, beam) }, 'start')}
              {onsettle}
            />
            <NumberField
              label="To"
              unit="m"
              value={load.end}
              onchange={(x) => editLoad(index, { ...load, end: onBeam(x, beam) }, 'end')}
              {onsettle}
            />
          {:else}
            <NumberField
              label="Position"
              unit="m"
              value={load.x}
              onchange={(x) => editLoad(index, { ...load, x: onBeam(x, beam) }, 'x')}
              {onsettle}
            />
          {/if}
          <button class="delete" onclick={() => editor.remove({ kind: 'load', index })}>Delete load</button>
        </div>
      {/if}
    </div>
  {/each}
  {#if beam.loads.length > LISTED}<p class="more">{showingDrawn(beam.loads.length)}</p>{/if}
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
  .type {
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
