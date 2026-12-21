<script setup lang="ts">
/*
  The button of the page.
*/
withDefaults(defineProps<{ variant?: 'primary' | 'secondary' }>(), { variant: 'secondary' });
defineEmits<{ click: [] }>();
</script>

<template>
  <button :class="`ui-button ui-button--${variant}`" type="button" @click="$emit('click')"><slot /></button>
</template>
