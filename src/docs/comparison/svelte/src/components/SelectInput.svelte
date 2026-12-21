<script lang="ts">
  import type { Option } from '../../../shared/data';

  /*
    A select with its label.
  */
  const { label, options, value, onchange }: { label: string; options: readonly Option[]; value: string; onchange: (value: string) => void } = $props();
</script>

<label class="ui-field">
  <span class="ui-field__label">{label}</span>
  <select class="ui-field__control" {value} onchange={event => onchange(event.currentTarget.value)}>
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</label>
