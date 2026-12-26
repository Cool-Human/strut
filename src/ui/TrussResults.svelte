<script lang="ts">
  import type { Joint, SolvedBar, TrussSolution } from '../solver'
  import { format } from '../solver/format'
  import { forceKind, forceLabel, movement } from './trussForces'

  let { solution, joints }: { solution: TrussSolution; joints: Joint[] } = $props()

  const across = (right: number) => `${format(Math.abs(right))} kN ${right < -5e-7 ? 'left' : 'right'}`
  const upward = (up: number) => `${format(Math.abs(up))} kN ${up < -5e-7 ? 'down' : 'up'}`

  /** Members of one kind that share the largest force. */
  function largest(kind: 'tension' | 'compression') {
    const size = (bar: SolvedBar) => (forceKind(bar.force) === kind ? Math.abs(bar.force) : 0)
    const most = Math.max(...solution.members.map(size))
    if (most === 0) return null
    const bars = solution.members.filter((bar) => size(bar) > most * (1 - 1e-9))
    return { force: bars[0]!.force, names: bars.map((bar) => bar.from + bar.to).join(', ') }
  }
  const peaks = $derived(
    [
      { name: 'Largest tension', peak: largest('tension') },
      { name: 'Largest compression', peak: largest('compression') },
    ].flatMap(({ name, peak }) => (peak ? [{ name, ...peak }] : [])),
  )
  const moved = $derived(
    solution.displacements
      .map((move, n) => ({ joint: joints[n]!.name, mm: movement(move) * 1000 }))
      .reduce((most, next) => (next.mm > most.mm * (1 + 1e-9) ? next : most)),
  )
</script>

<section aria-label="Results">
  <h2>Results</h2>
  <dl>
    {#each solution.reactions as reaction (reaction.joint)}
      <dt>Reaction at {reaction.joint} ({reaction.type})</dt>
      <dd>
        {upward(reaction.up)}
        {#if reaction.type === 'pin'}<br />{across(reaction.right)}{/if}
      </dd>
    {/each}
    {#each peaks as peak (peak.name)}
      <dt>{peak.name}</dt>
      <dd>{forceLabel(peak.force, ' kN')}<br /><small>{peak.names}</small></dd>
    {/each}
    {#if moved.mm > 5e-7}
      <dt>Largest movement</dt>
      <dd>{format(moved.mm)} mm<br /><small>joint {moved.joint}</small></dd>
    {/if}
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
