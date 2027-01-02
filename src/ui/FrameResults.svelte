<script lang="ts">
  import {
    barName,
    findFramePeaks,
    type Frame,
    type FramePeak,
    type FrameReaction,
    type FrameSolution,
    type LoadChoice,
  } from '../solver'
  import { format } from '../solver/format'
  import { fromDistance, isZero, valueText } from './frameDiagrams'
  import { LISTED, shortlist, showing } from './shortlist'

  let { frame, choice, solution }: { frame: Frame; choice: LoadChoice; solution: FrameSolution } = $props()

  const chosen = $derived.by(() => {
    const { kind, index } = choice
    const list = kind === 'case' ? frame.cases : frame.combinations
    return `${kind === 'case' ? 'Load case' : 'Combination'}: ${list[index]?.name ?? ''}`
  })

  function reactionLines({ right, up, moment }: FrameReaction): string[] {
    const lines = [
      !isZero(up) && `${format(Math.abs(up))} kN ${up < 0 ? 'down' : 'up'}`,
      !isZero(right) && `${format(Math.abs(right))} kN ${right < 0 ? 'left' : 'right'}`,
      !isZero(moment) && `${format(Math.abs(moment))} kN·m ${moment < 0 ? '↻' : '↺'}`,
    ].filter((line) => line !== false)
    return lines.length ? lines : ['0 kN']
  }

  function where({ member, x }: FramePeak): string {
    const bar = frame.members[member]!
    const { from } = bar
    return `${barName(bar)}, ${format(fromDistance(solution.members[member]!, from, x))} m from ${from}`
  }

  const moved = ({ value }: FramePeak, ways: [string, string]) =>
    `${format(Math.abs(value * 1000))} mm ${ways[value > 0 ? 0 : 1]}`

  const largest = $derived.by(() => {
    const { tension, compression, shear, moment, sideways, vertical } = findFramePeaks(solution)
    return [
      { name: 'Largest tension', peak: tension, words: tension && valueText('axial', tension.value, true) },
      { name: 'Largest compression', peak: compression, words: compression && valueText('axial', compression.value, true) },
      { name: 'Largest shear', peak: shear, words: shear && valueText('shear', shear.value, true) },
      { name: 'Largest moment', peak: moment, words: moment && valueText('moment', moment.value, true) },
      { name: 'Largest sideways movement', peak: sideways, words: sideways && moved(sideways, ['right', 'left']) },
      { name: 'Largest vertical movement', peak: vertical, words: vertical && moved(vertical, ['up', 'down']) },
    ].flatMap(({ name, peak, words }) => (peak ? [{ name, words, where: where(peak) }] : []))
  })
</script>

<section aria-label="Results">
  <h2>Results</h2>
  <p>{chosen}</p>
  <dl>
    {#each shortlist(solution.reactions) as { item: reaction } (reaction.joint)}
      <dt>Reaction at {reaction.joint} ({reaction.type})</dt>
      <dd>
        {#each reactionLines(reaction) as line (line)}<div>{line}</div>{/each}
      </dd>
    {/each}
    {#if solution.reactions.length > LISTED}<dt class="more">{showing(solution.reactions.length)}</dt>{/if}
    {#each largest as item (item.name)}
      <dt>{item.name}</dt>
      <dd>{item.words}<br /><small>{item.where}</small></dd>
    {/each}
  </dl>
</section>

<style>
  .more {
    grid-column: 1 / -1;
  }
  p {
    margin: 0;
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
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
