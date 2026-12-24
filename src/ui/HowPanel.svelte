<script lang="ts">
  import { explain, type Beam, type Solution } from '../solver'

  let { beam, solution }: { beam: Beam; solution: Solution } = $props()

  const working = $derived(explain(beam, solution))

  /** Splits "R_A × 6" into plain and subscript pieces. */
  const pieces = (words: string) => words.split(/_([A-Z]\d*)/).map((words, n) => ({ words, isSub: n % 2 === 1 }))
</script>

{#snippet rich(words: string)}
  {#each pieces(words) as piece, n (n)}{#if piece.isSub}<sub>{piece.words}</sub>{:else}{piece.words}{/if}{/each}
{/snippet}

<section aria-label="Show me how">
  <h2>
    {working.isDeterminate ? 'How it works: equilibrium' : 'How it works: the stiffness method'}
  </h2>
  <p class="note">Numbers are rounded here to keep them readable. The calculation itself is not rounded.</p>
  <ol>
    {#each working.steps as step (step.title)}
      <li>
        <h3>{step.title}</h3>
        {#each step.blocks as block, n (n)}
          {#if block.kind === 'text'}
            <p>{@render rich(block.text)}</p>
          {:else if block.kind === 'equation'}
            <p class="equation">{@render rich(block.text)}</p>
          {:else}
            <div class="scroll">
              <table>
                <caption>{block.caption}</caption>
                <thead>
                  <tr>
                    <td></td>
                    {#each block.columns as column (column)}<th scope="col">{@render rich(column)}</th>{/each}
                  </tr>
                </thead>
                <tbody>
                  {#each block.rows as row (row.name)}
                    <tr>
                      <th scope="row">{@render rich(row.name)}</th>
                      {#each row.cells as cell, c (c)}<td>{cell}</td>{/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        {/each}
      </li>
    {/each}
  </ol>
</section>

<style>
  section {
    padding: 18px 22px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--paper);
    scroll-margin-top: 12px;
  }
  h2 {
    font-size: 17px;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 15px;
  }
  ol {
    margin: 0;
    padding-left: 22px;
  }
  li {
    margin-top: 18px;
  }
  li::marker {
    color: var(--soft);
    font-weight: 600;
  }
  p {
    max-width: 72ch;
    margin: 4px 0;
  }
  .note {
    color: var(--soft);
  }
  .equation {
    max-width: none;
    padding: 3px 12px;
    border-left: 3px solid #c9d8f5;
    font: 15px/1.6 Cambria, 'STIX Two Text', Georgia, serif;
  }
  .scroll {
    overflow-x: auto;
  }
  table {
    margin: 8px 0;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  caption {
    padding-bottom: 4px;
    color: var(--soft);
    text-align: left;
    white-space: nowrap;
  }
  th,
  td {
    padding: 4px 12px;
    border: 1px solid var(--line);
    text-align: right;
    white-space: nowrap;
  }
  th {
    background: #f4f6f9;
    font-weight: 600;
  }
  thead td {
    border: 0;
  }
</style>
