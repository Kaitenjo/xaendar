<script setup lang="ts">
import { COLUMNS, type Employee, formatDate, formatSalary, statusClass } from '../../../shared/data';

/*
  The table of the employees, its rows keyed by their id. A row is rendered again only when its employee or its
  selection changes (`v-memo`): selecting a row renders the two rows whose selection changed, not the 1,000.
*/
defineProps<{ rows: readonly Employee[]; selected: number | null }>();
defineEmits<{ select: [id: number] }>();
</script>

<template>
  <div class="table-wrap">
    <table>
      <thead>
        <tr><th v-for="column in COLUMNS" :key="column">{{ column }}</th></tr>
      </thead>
      <tbody>
        <tr
          v-for="employee in rows"
          :key="employee.id"
          v-memo="[employee, employee.id === selected]"
          :class="employee.id === selected ? 'row--selected' : undefined"
          @click="$emit('select', employee.id)"
        >
          <td class="cell--muted">{{ employee.id }}</td>
          <td>{{ employee.name }}</td>
          <td class="cell--muted">{{ employee.email }}</td>
          <td>{{ employee.department }}</td>
          <td>{{ employee.role }}</td>
          <td><span :class="statusClass(employee.status)">{{ employee.status }}</span></td>
          <td>{{ formatDate(employee.hireDate) }}</td>
          <td class="cell--number">{{ formatSalary(employee.salary) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-if="!rows.length" class="empty">No employee matches the filters.</p>
  </div>
</template>
