<script lang="ts">
  import { nodeName, type Solution } from '../solver'
  import { format } from '../solver/format'

  let { solution }: { solution: Solution } = $props()

  const NAMES = { pin: 'Pin', roller: 'Roller', fixed: 'Fixed' }
  const nameAt = (x: number) => nodeName(solution.model.nodes.findIndex((node) => node.x === x))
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
    {#each solution.reactions as reaction (reaction.x)}
      <dt>{nameAt(reaction.x)}: {NAMES[reaction.type].toLowerCase()} at {format(reaction.x)} m</dt>
      <dd>
        {up(reaction.force)}
        {#if reaction.type === 'fixed'}<br />{turn(reaction.moment)}{/if}
      </dd>
    {/each}
    {#each peaks as peak (peak.name)}
      <dt>{peak.name}</dt>
      <dd>{peak.value}<br /><small>at {format(peak.x)} m</small></dd>
    {/each}
  </dl>
</section>

<style>
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 5px 12px;
    margin: 0;
  }
  dt {
    color: var(--soft);
  }
  dd {
    margin: 0;
    text-align: right;
    font-weight: 600;
  }
  small {
    color: var(--soft);
    font-weight: 400;
  }
</style>
