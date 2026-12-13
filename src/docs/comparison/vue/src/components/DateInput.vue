<script setup lang="ts">
/*
  A date field with its label.
*/
defineProps<{ label: string; value: string }>();
defineEmits<{ change: [value: string] }>();
</script>

<template>
  <label class="ui-field">
    <span class="ui-field__label">{{ label }}</span>
    <input class="ui-field__control" type="date" :value="value" @input="$emit('change', ($event.target as HTMLInputElement).value)" />
  </label>
</template>
