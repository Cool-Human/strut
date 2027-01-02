<script lang="ts">
  import type { WorkingStep } from '../solver'

  let { method, steps }: { method: string; steps: WorkingStep[] } = $props()

  /** Splits "R_A × 6" into plain and subscript pieces. */
  const pieces = (words: string) => words.split(/_((?:[A-Z]\d*)+|[xy])/).map((words, n) => ({ words, isSub: n % 2 === 1 }))
</script>

{#snippet rich(words: string)}
  {#each pieces(words) as piece, n (n)}{#if piece.isSub}<sub>{piece.words}</sub>{:else}{piece.words}{/if}{/each}
{/snippet}

<section aria-label="Show me how">
  <h2>How it works: {method}</h2>
  <p class="note">Numbers are rounded here to keep them readable. The calculation itself is not rounded.</p>
  <ol>
    {#each steps as step (step.title)}
      <li>
        <h3>{step.title}</h3>
        {#each step.blocks as block, n (n)}
          {#if block.kind === 'text'}
            <p>{@render rich(block.text)}</p>
          {:else if block.kind === 'equation'}
            <p class="equation">{#if block.plain}{block.text}{:else}{@render rich(block.text)}{/if}</p>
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
                  <!-- Not keyed by name: a member's own name may match another's joints. -->
                  {#each block.rows as row, r (r)}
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
    padding-top: 4px;
    scroll-margin-top: 8px;
  }
  h2 {
    font-size: 15px;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 14px;
  }
  ol {
    margin: 0;
    padding-left: 22px;
  }
  li {
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  li::marker {
    font-weight: 700;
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
    overflow-wrap: anywhere;
    padding: 1px 12px;
    border-left: 1px solid var(--strong);
  }
  .scroll {
    overflow-x: auto;
  }
  /* Ruled across only. */
  table {
    margin: 8px 0;
    border-collapse: collapse;
  }
  caption {
    padding-bottom: 4px;
    color: var(--soft);
    text-align: left;
    white-space: nowrap;
  }
  th,
  td {
    padding: 3px 12px;
    border-bottom: 1px solid var(--line);
    text-align: right;
    white-space: nowrap;
  }
  thead th {
    border-bottom-color: var(--strong);
  }
  th {
    font-weight: 600;
  }
</style>
