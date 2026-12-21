<script setup lang="ts">
import type { Option } from '../../../shared/data';

/*
  A select with its label.
*/
defineProps<{ label: string; options: readonly Option[]; value: string }>();
defineEmits<{ change: [value: string] }>();
</script>

<template>
  <label class="ui-field">
    <span class="ui-field__label">{{ label }}</span>
    <select class="ui-field__control" :value="value" @change="$emit('change', ($event.target as HTMLSelectElement).value)">
      <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
    </select>
  </label>
</template>
