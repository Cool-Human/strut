<script lang="ts">
  interface Props {
    label: string
    value: string
    /** Called on Enter or on leaving the field. A refused name just stays as it was. */
    onchange: (value: string) => void
  }
  let { label, value, onchange }: Props = $props()

  /** What is being typed, or null when the field just shows the value. */
  let typing = $state<string | null>(null)

  function submit() {
    const typed = typing
    typing = null
    if (typed !== null) onchange(typed)
  }
</script>

<label>
  <span>{label}</span>
  <input
    type="text"
    value={typing ?? value}
    oninput={(event) => (typing = event.currentTarget.value)}
    onkeydown={(event) => {
      if (event.key === 'Enter') submit()
      else if (event.key === 'Escape') typing = null
    }}
    onblur={submit}
  />
</label>

<style>
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  input {
    width: 142px;
    min-height: var(--target);
    flex: none;
    padding: 4px 8px;
    border: 1px solid var(--strong);
    border-radius: 0;
    background: var(--paper);
  }
  input:focus {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
</style>
