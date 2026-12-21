<script lang="ts">
  /*
    A date field with its label.
  */
  const { label, value, onchange }: { label: string; value: string; onchange: (value: string) => void } = $props();
</script>

<label class="ui-field">
  <span class="ui-field__label">{label}</span>
  <input class="ui-field__control" type="date" {value} oninput={event => onchange(event.currentTarget.value)} />
</label>
