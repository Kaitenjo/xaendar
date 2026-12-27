<script setup lang="ts">
import { UiCard, UiInput } from '@acme/ui/vue';

/* What vue-tsc has to refuse: an error it does not find is an unused @vue-expect-error, an error too */
const takeNumber = (value: number) => value;
</script>

<template>
  <!-- @vue-expect-error The heading is required -->
  <UiCard tone="danger" />
  <!-- @vue-expect-error No such tone -->
  <UiCard heading="Card" tone="blue" />
  <!-- @vue-expect-error No such input -->
  <UiCard heading="Card" :colour="1" />
  <!-- @vue-expect-error The detail is a string -->
  <UiCard heading="Card" @closed="takeNumber($event.detail)" />
  <!-- @vue-expect-error The detail of an output named like a native event is a string -->
  <UiInput @input="takeNumber($event.detail)" />
  <!-- @vue-expect-error The model is a string -->
  <UiInput :model-value="1" />
</template>
