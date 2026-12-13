<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { createEmployees, DEPARTMENT_OPTIONS, EMPTY_FILTERS, type Filters, filterEmployees, raiseSalaries, STATUS_OPTIONS } from '../../shared/data';
import Button from './components/Button.vue';
import DateInput from './components/DateInput.vue';
import EmployeeTable from './components/EmployeeTable.vue';
import SelectInput from './components/SelectInput.vue';
import TextInput from './components/TextInput.vue';

/*
  The page: the filters, edited as a draft and applied on demand, and the table of the employees, whose rows can be
  selected and whose salaries can be raised.

  Written with the optimizations Vue offers, so that an update renders only what it changes: the state is held in
  shallow refs (`shallowRef`), since the data is replaced rather than changed, so that Vue does not make every
  employee reactive; the rows are computed again only when the data or the applied filters change (`computed`); the
  table renders a row again only when its employee or its selection changes (`v-memo`).
*/
const draft = shallowRef<Filters>(EMPTY_FILTERS);
const applied = shallowRef<Filters>(EMPTY_FILTERS);
const employees = shallowRef(createEmployees());
const selected = shallowRef<number | null>(null);
const rows = computed(() => filterEmployees(employees.value, applied.value));

/**
 * Writes one criterion of the draft.
 *
 * @param key - The criterion.
 * @param value - Its new value.
 */
function edit(key: keyof Filters, value: string): void {
  draft.value = { ...draft.value, [key]: value };
}

/**
 * Applies the draft.
 */
function apply(): void {
  applied.value = draft.value;
}

/**
 * Empties the draft and the filters applied.
 */
function reset(): void {
  draft.value = EMPTY_FILTERS;
  applied.value = EMPTY_FILTERS;
}

/**
 * Raises every salary, replacing the employees with new ones.
 */
function raise(): void {
  employees.value = raiseSalaries(employees.value);
}
</script>

<template>
  <main class="page">
    <header class="page__header">
      <h1 class="page__title">Employees</h1>
      <span class="page__framework">Vue</span>
    </header>
    <div class="filters">
      <TextInput label="Search" placeholder="Name or email" :value="draft.search" @change="edit('search', $event)" />
      <SelectInput label="Department" :options="DEPARTMENT_OPTIONS" :value="draft.department" @change="edit('department', $event)" />
      <SelectInput label="Status" :options="STATUS_OPTIONS" :value="draft.status" @change="edit('status', $event)" />
      <DateInput label="Hired from" :value="draft.from" @change="edit('from', $event)" />
      <DateInput label="Hired to" :value="draft.to" @change="edit('to', $event)" />
      <div class="filters__actions">
        <Button variant="primary" @click="apply">Apply</Button>
        <Button @click="reset">Reset</Button>
        <Button @click="raise">Raise 5%</Button>
      </div>
    </div>
    <p class="summary">Showing {{ rows.length }} of {{ employees.length }} employees</p>
    <EmployeeTable :rows="rows" :selected="selected" @select="selected = $event" />
  </main>
</template>
