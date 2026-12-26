<script lang="ts" generics="T extends object">
  // The layout beams and trusses share: examples, buttons, canvas, side panel.
  import { tick, type Snippet } from 'svelte'

  interface Props {
    examples: { name: string; project: T }[]
    current: T
    onpick: (project: T) => void
    /** Something that went wrong with a file. */
    problem: string
    ondismiss: () => void
    tools: Snippet
    canvas: Snippet
    /** The written working, or nothing if there is no solution. */
    working: Snippet | null
    side: Snippet
  }
  let { examples, current, onpick, problem, ondismiss, tools, canvas, working, side }: Props = $props()

  let showHow = $state(false)
  let how = $state<HTMLElement>()

  async function toggleHow() {
    showHow = !showHow
    await tick()
    how?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
</script>

<nav aria-label="Solved examples">
  <span>Start from a solved example:</span>
  {#each examples as { name, project } (name)}
    <button aria-pressed={current === project} onclick={() => onpick(project)}>{name}</button>
  {/each}
</nav>

{#if problem}
  <p class="problem" role="alert">{problem} <button onclick={ondismiss}>Close</button></p>
{/if}

<main>
  <div class="work">
    <div class="add">
      {@render tools()}
      <span class="gap"></span>
      <button class="how" aria-expanded={showHow} disabled={!working} onclick={toggleHow}>
        {showHow ? 'Hide working' : 'Show me how'}
      </button>
    </div>
    {@render canvas()}
    {#if showHow && working}
      <div bind:this={how}>{@render working()}</div>
    {/if}
  </div>
  <aside>{@render side()}</aside>
</main>

<style>
  nav,
  .add {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }
  nav {
    padding: 8px 16px 0;
  }
  nav button {
    padding: 4px 11px;
    border-radius: 99px;
  }
  nav button[aria-pressed='true'] {
    border-color: var(--accent);
    background: #e6eefc;
    color: #1d4fc4;
  }
  .problem {
    margin: 10px 16px 0;
    padding: 8px 14px;
    border: 1px solid #f1b8b2;
    border-radius: 10px;
    background: #fdeeec;
  }
  .gap {
    flex: 1;
  }
  nav span,
  .add :global(span) {
    color: var(--soft);
  }
  .add :global(.second) {
    margin-left: 12px;
  }
  .how {
    border-color: var(--accent);
    background: var(--accent);
    color: #ffffff;
    font-weight: 600;
  }
  .how:hover:not(:disabled) {
    background: #1d4fc4;
  }
  main {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 12px 16px;
  }
  .work {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  aside {
    display: flex;
    flex-direction: column;
    flex: 0 0 316px;
    gap: 16px;
    position: sticky;
    top: 12px;
    max-height: calc(100vh - 60px);
    padding: 2px 4px;
    overflow-y: auto;
  }
  aside :global(summary) {
    color: var(--soft);
    cursor: pointer;
  }
  aside :global(details[open]) {
    display: grid;
    gap: 8px;
  }
  @media (max-width: 820px) {
    .add :global(.second) {
      margin-left: 0;
    }
    main {
      flex-direction: column;
      align-items: stretch;
    }
    aside {
      position: static;
      flex: none;
      max-height: none;
    }
  }
</style>
