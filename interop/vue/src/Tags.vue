<script setup lang="ts">
import type {} from '@acme/ui/vue';

/* The tags themselves, without the wrappers, are typed too: only vue-tsc reads this component */
const takeString = (value: string) => value;
</script>

<template>
  <ui-card heading="Card" tone="danger" @closed="takeString($event.detail)" />
  <ui-input value="text" @valueChange="takeString($event.detail)" />
  <!-- @vue-expect-error No such tone -->
  <ui-card heading="Card" tone="blue" />
</template>
