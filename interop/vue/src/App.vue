<script setup lang="ts">
import { UiCard, UiGroup, UiInput, UiList, UiOption, UiRating, UiSwitch, UiUser } from '@acme/ui/vue';
import { computed, ref, useTemplateRef } from 'vue';

/* Uses every kind of binding of the wrappers: inputs, events, v-model with and without a name, and the element */
const card = useTemplateRef<InstanceType<typeof UiCard>>('card');
const name = ref('Ada');
const email = ref<string | undefined>('ada@acme.com');
const user = ref<{ name: string, roles: string[] } | null>({ name: 'Ada', roles: ['admin'] });
const team = ref('blue');
const first = ref(true);
const second = ref(false);
const saving = ref(false);
const items = ref(['a', 'b']);
const on = ref(true);
const changes = ref(0);
const closed = ref('');
const picked = ref('');
const state = computed(() => JSON.stringify({ name: name.value, email: email.value, on: on.value, changes: changes.value, closed: closed.value, picked: picked.value, options: [first.value, second.value] }));
</script>

<template>
  <UiCard ref="card" :heading="'Hi ' + name" tone="danger" closable class="card" @closed="closed = $event.detail">
    <p>Hello {{ name }}</p>
    <b slot="footer">Footer</b>
  </UiCard>
  <UiInput id="model" v-model="name" @value-change="changes++" />
  <UiInput id="named" v-model:value="email" />
  <UiRating id="saving" :disabled="saving" name="rating" />
  <UiSwitch v-model="on" />
  <UiList :items="items" @item-picked="picked = $event.detail" />
  <UiGroup>
    <UiOption v-model:selected="first">First</UiOption>
    <UiOption v-model:selected="second">Second</UiOption>
  </UiGroup>
  <UiUser v-if="user" :user="user" :team="team" />
  <pre>{{ state }}</pre>
  <button id="set" @click="name = 'Zoe'; email = 'zoe@acme.com'">Set</button>
  <button id="remove" @click="user = null">Remove</button>
  <button id="add" @click="items.push('c')">Add</button>
  <button id="sort" @click="items.reverse()">Reverse</button>
  <button id="save" @click="saving = !saving">Save</button>
  <button id="close" @click="card!.$el.close('method')">Close</button>
</template>
