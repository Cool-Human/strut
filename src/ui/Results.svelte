<script lang="ts">
  import { nodeName, type Solution } from '../solver'
  import { format } from '../solver/format'
  import { LISTED, shortlist, showing } from './shortlist'

  let { solution }: { solution: Solution } = $props()

  const NAMES = { pin: 'Pin', roller: 'Roller', fixed: 'Fixed' }
  const numbers = $derived(new Map(solution.model.nodes.map((node, n) => [node.x, n])))
  const nameAt = (x: number) => nodeName(numbers.get(x)!)
  const up = (force: number) => `${format(Math.abs(force))} kN ${force < -5e-7 ? 'down' : 'up'}`
  const turn = (moment: number) => `${format(Math.abs(moment))} kN·m ${moment < -5e-7 ? '↻' : '↺'}`

  const peaks = $derived.by(() => {
    const { maxV, minV, maxM, minM, deflection } = solution.extremes
    const shear = Math.abs(minV.value) > Math.abs(maxV.value) + 5e-7 ? minV : maxV
    const mm = deflection.value * 1000
    return [
      { name: 'Largest shear', value: `${format(shear.value)} kN`, x: shear.x, size: shear.value },
      { name: 'Largest sagging moment', value: `${format(maxM.value)} kN·m`, x: maxM.x, size: maxM.value },
      { name: 'Largest hogging moment', value: `${format(minM.value)} kN·m`, x: minM.x, size: minM.value },
      { name: 'Largest deflection', value: `${format(Math.abs(mm))} mm ${mm < 0 ? 'down' : 'up'}`, x: deflection.x, size: mm },
    ].filter((peak) => Math.abs(peak.size) > 5e-7)
  })
</script>

<section aria-label="Results">
  <h2>Results</h2>
  <dl>
    {#each shortlist(solution.reactions) as { item: reaction } (reaction.x)}
      <dt>{nameAt(reaction.x)}: {NAMES[reaction.type].toLowerCase()} at {format(reaction.x)} m</dt>
      <dd>
        {up(reaction.force)}
        {#if reaction.type === 'fixed'}<br />{turn(reaction.moment)}{/if}
      </dd>
    {/each}
    {#if solution.reactions.length > LISTED}<dt class="more">{showing(solution.reactions.length)}</dt>{/if}
    {#each peaks as peak (peak.name)}
      <dt>{peak.name}</dt>
      <dd>{peak.value}<br /><small>at {format(peak.x)} m</small></dd>
    {/each}
  </dl>
</section>

<style>
  .more {
    grid-column: 1 / -1;
  }
  /* A ruled table: names on the left, figures on the right. */
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    margin: 0;
  }
  dt,
  dd {
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
  }
  dt {
    padding-right: 12px;
    color: var(--soft);
  }
  dd {
    margin: 0;
    text-align: right;
    font-weight: 600;
  }
  small {
    color: var(--soft);
    font-size: 13px;
    font-weight: 400;
  }
</style>
