<script setup lang="ts">
/*
  A text field with its label.
*/
withDefaults(defineProps<{ label: string; placeholder?: string; value: string }>(), { placeholder: '' });
defineEmits<{ change: [value: string] }>();
</script>

<template>
  <label class="ui-field">
    <span class="ui-field__label">{{ label }}</span>
    <input class="ui-field__control" type="search" :placeholder="placeholder" :value="value" @input="$emit('change', ($event.target as HTMLInputElement).value)" />
  </label>
</template>
