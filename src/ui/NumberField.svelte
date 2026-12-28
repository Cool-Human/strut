<script lang="ts">
  interface Props {
    label: string
    unit: string
    value: number
    /** Wait for Enter or leaving the field, instead of following each key. */
    lazy?: boolean
    onchange: (value: number) => void
    onsettle: () => void
  }
  let { label, unit, value, lazy = false, onchange, onsettle }: Props = $props()

  /** What is being typed, or null when the field just shows the value. */
  let typing = $state<string | null>(null)

  function submit(input: HTMLInputElement) {
    if (Number.isFinite(input.valueAsNumber)) onchange(input.valueAsNumber)
  }
</script>

<label>
  <span>{label}</span>
  <span class="box">
    <input
      type="number"
      step="any"
      value={typing ?? String(value)}
      oninput={(event) => {
        typing = event.currentTarget.value
        if (!lazy) submit(event.currentTarget)
      }}
      onchange={(event) => lazy && submit(event.currentTarget)}
      onblur={() => {
        typing = null
        onsettle()
      }}
    />
    <span class="unit">{unit}</span>
  </span>
</label>

<style>
  label {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .box {
    display: flex;
    align-items: center;
    width: 142px;
    min-height: var(--target);
    flex: none;
    border: 1px solid var(--strong);
    background: var(--paper);
  }
  .box:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
  input {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    padding: 4px 0 4px 8px;
    border: 0;
    outline: 0;
    background: none;
  }
  .unit {
    padding-right: 8px;
    color: var(--soft);
    font-size: 13px;
  }
</style>
