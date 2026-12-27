<script setup lang="ts">
import type {} from '@acme/ui/vue';
import { ref } from 'vue';

/* The tags themselves, without the wrappers, are typed too: only vue-tsc reads this component */
const takeString = (value: string) => value;
const takeNumber = (value: number) => value;
const saving = ref(false);
</script>

<template>
  <ui-card heading="Card" tone="danger" @closed="takeString($event.detail)" />
  <ui-input value="text" @valueChange="takeString($event.detail)" @input="takeString($event.detail)" />
  <!-- @vue-expect-error The detail is a string -->
  <ui-input @input="takeNumber($event.detail)" />
  <ui-rating :value="3" name="rating" form="signup" disabled />
  <ui-rating :disabled="saving || undefined" />
  <!-- @vue-expect-error Vue writes false as text, which disables the field -->
  <ui-rating :disabled="saving" />
  <!-- @vue-expect-error No field of a form -->
  <ui-card heading="Card" name="card" />
  <!-- @vue-expect-error No such tone -->
  <ui-card heading="Card" tone="blue" />
</template>
