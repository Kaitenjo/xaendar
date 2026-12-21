<script lang="ts">
  /*
    A text field with its label.
  */
  const { label, placeholder = '', value, onchange }: { label: string; placeholder?: string; value: string; onchange: (value: string) => void } = $props();
</script>

<label class="ui-field">
  <span class="ui-field__label">{label}</span>
  <input class="ui-field__control" type="search" {placeholder} {value} oninput={event => onchange(event.currentTarget.value)} />
</label>
