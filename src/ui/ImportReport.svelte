<script lang="ts">
  import { linesOf, verdictOn, type Finding, type StdReport } from '../std/report'
  import type { Sizes } from '../std/toFrame'
  import { areaInM2, inertiaInM4 } from './sectionUnits'

  interface Props {
    /** The file's name. */
    name: string
    report: StdReport
    /** Sections whose sizes are not in the file. */
    asks: string[]
    /** Opens the model, or null if it cannot be. */
    onopen: ((sizes: Map<string, Sizes>) => void) | null
    onclose: () => void
  }
  let { name, report, asks, onopen, onclose }: Props = $props()

  const stops = $derived(report.unsupported.length + report.mistakes.length > 0)

  /** A in cm² and I in cm⁴, as typed. */
  let typed = $state<{ A: number | null; I: number | null }[]>([])
  $effect.pre(() => {
    typed = asks.map(() => ({ A: null, I: null }))
  })
  const isReady = $derived(typed.every(({ A, I }) => (A ?? 0) > 0 && (I ?? 0) > 0))

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (!isReady) return
    onopen?.(new Map(asks.map((section, n) => [section, { A: areaInM2(typed[n]!.A!), I: inertiaInM4(typed[n]!.I!) }])))
  }
</script>

{#snippet findings(title: string, why: string, found: Finding[])}
  {#if found.length > 0}
    <section aria-label={title}>
      <h2>{title}</h2>
      <p class="why">{why}</p>
      <table>
        <tbody>
          {#each found as finding, n (n)}
            <tr>
              <th scope="row">{finding.command}</th>
              <td>{finding.text}</td>
              <td class="lines">{linesOf(finding)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
{/snippet}

<main aria-label="Import report">
  <div class="top">
    <h1>{name}</h1>
    <button onclick={onclose}>Close report</button>
  </div>
  {#if report.title}<p>{report.title}</p>{/if}
  <p class={['verdict', { stops }]} role="status">{verdictOn(report)}</p>
  <p>{report.type} file with {report.contents.join(', ')}.</p>

  {#if onopen}
    <form onsubmit={submit}>
      {#if asks.length > 0}
        <section aria-label="Section sizes">
          <h2>Section sizes</h2>
          <p class="why">The file names these sections without their sizes. I is the one for bending in the plane of the frame, which is IZ in the file. For an upright I-section it is the larger of the two.</p>
          <table>
            <tbody>
              {#each asks as section, n (section)}
                <tr>
                  <th scope="row">{section}</th>
                  <td>
                    <div class="sizes">
                    {#if typed[n]}
                      <label>A <input type="number" step="any" aria-label="A of {section}" bind:value={typed[n].A} /> cm²</label>
                      <label>I <input type="number" step="any" aria-label="I of {section}" bind:value={typed[n].I} /> cm⁴</label>
                    {/if}
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </section>
      {/if}
      <button class="open" disabled={!isReady}>Open as a frame</button>
    </form>
  {/if}

  {@render findings('Not supported', 'These could change the answer, so the file is not solved.', report.unsupported)}
  {@render findings('Could not be read', 'Something is wrong or missing on these lines.', report.mistakes)}
  {@render findings('Check these', 'These were read, but may not be what you meant, or may explain a difference.', report.checks)}
  {@render findings('Left out', 'These do not change the answer.', report.leftOut)}
  {#if report.read.length > 0}
    <section aria-label="Read">
      <h2>Read</h2>
      <table>
        <tbody>
          {#each report.read as finding, n (n)}
            <tr>
              <th scope="row">{finding.command}</th>
              <td></td>
              <td class="lines">{linesOf(finding)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}
</main>

<style>
  main {
    max-width: 860px;
    padding: 12px 16px 24px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  h1 {
    min-width: 0;
    font-size: 18px;
    overflow-wrap: anywhere;
  }
  p {
    margin: 6px 0;
    overflow-wrap: anywhere;
  }
  .verdict {
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-left: 3px solid var(--accent);
    font-weight: 600;
  }
  .verdict.stops {
    border-left-color: var(--warn);
  }
  section {
    margin-top: 18px;
  }
  .open {
    margin-top: 12px;
    border-color: var(--accent);
    color: var(--accent);
    background: var(--paper);
    font-weight: 600;
  }
  .open:disabled {
    border-color: var(--line);
    color: var(--disabled);
  }
  .sizes {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
  }
  .sizes input {
    width: 110px;
    min-height: var(--target);
    padding: 4px 8px;
    border: 1px solid var(--strong);
    background: var(--paper);
  }
  .why {
    color: var(--soft);
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th,
  td {
    padding: 5px 12px 5px 0;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: top;
  }
  th {
    width: 190px;
    overflow-wrap: anywhere;
  }
  td {
    overflow-wrap: anywhere;
  }
  .lines {
    width: 130px;
    padding-right: 0;
    color: var(--soft);
    text-align: right;
  }
  @media (max-width: 820px) {
    th {
      width: 34%;
    }
    .lines {
      width: 84px;
    }
  }
</style>
