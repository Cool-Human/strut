<script lang="ts">
  import type { Joint, SolvedBar, TrussSolution } from '../solver'
  import { format } from '../solver/format'
  import { LISTED, shortlist, showing } from './shortlist'
  import { forceKind, forceLabel, movement } from './trussForces'

  let { solution, joints }: { solution: TrussSolution; joints: Joint[] } = $props()

  const across = (right: number) => `${format(Math.abs(right))} kN ${right < -5e-7 ? 'left' : 'right'}`
  const upward = (up: number) => `${format(Math.abs(up))} kN ${up < -5e-7 ? 'down' : 'up'}`

  /** Members of one kind that share the largest force. */
  function largest(kind: 'tension' | 'compression') {
    const size = (bar: SolvedBar) => (forceKind(bar.force) === kind ? Math.abs(bar.force) : 0)
    // Not Math.max(...), which runs out of stack on a very large truss.
    const most = solution.members.reduce((most, bar) => Math.max(most, size(bar)), 0)
    if (most === 0) return null
    const bars = solution.members.filter((bar) => size(bar) > most * (1 - 1e-9))
    const names = bars.slice(0, LISTED).map((bar) => bar.from + bar.to).join(', ')
    const left = bars.length - LISTED
    return { force: bars[0]!.force, names: left > 0 ? `${names} and ${format(left)} more` : names }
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
    {#each shortlist(solution.reactions) as { item: reaction } (reaction.joint)}
      <dt>Reaction at {reaction.joint} ({reaction.type})</dt>
      <dd>
        {upward(reaction.up)}
        {#if reaction.type === 'pin'}<br />{across(reaction.right)}{/if}
      </dd>
    {/each}
    {#if solution.reactions.length > LISTED}<dt class="more">{showing(solution.reactions.length)}</dt>{/if}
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
