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
    column-gap: 4px;
    row-gap: 0;
    padding: 2px 16px;
    border-bottom: 1px solid var(--line);
  }
  nav span {
    margin-right: 8px;
  }
  nav button {
    padding: 2px 10px;
    border: 0;
    background: none;
  }
  nav button:hover {
    background: none;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  nav button[aria-pressed='true'] {
    font-weight: 700;
  }
  .problem {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 8px 16px 0;
    padding: 6px 12px;
    border: 1px solid var(--line);
    border-left: 3px solid var(--warn);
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
    background: var(--paper);
    color: var(--accent);
    font-weight: 600;
  }
  .how:disabled {
    border-color: var(--line);
    color: var(--disabled);
  }
  main {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 8px 16px 10px;
  }
  .work {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  aside {
    display: flex;
    flex-direction: column;
    flex: 0 0 328px;
    gap: 16px;
    position: sticky;
    top: 8px;
    /* Clear of the footer before the page is scrolled. */
    max-height: calc(100vh - 136px);
    padding: 2px 2px 2px 12px;
    border-left: 1px solid var(--strong);
    overflow-y: auto;
  }
  /* Sections keep their own height, and the panel scrolls. */
  aside > :global(*) {
    flex: none;
  }
  aside :global(summary) {
    min-height: var(--target);
    border-bottom: 1px solid var(--strong);
    font-size: 13px;
    font-weight: 700;
    line-height: var(--target);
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
      padding: 8px 0 0;
      border-top: 1px solid var(--strong);
      border-left: 0;
    }
  }
  @media (max-width: 600px) {
    nav,
    main,
    .problem {
      padding-right: 8px;
      padding-left: 8px;
    }
    nav span {
      width: 100%;
      padding-top: 4px;
    }
    /* Each tool group's name sits over its strip. */
    .add :global(span:not(.gap)) {
      width: 100%;
      margin-bottom: -4px;
    }
    .problem {
      margin: 8px 8px 0;
    }
  }
</style>
