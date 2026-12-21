<script lang="ts">
  import { COLUMNS, createEmployees, DEPARTMENT_OPTIONS, EMPTY_FILTERS, type Filters, filterEmployees, formatDate, formatSalary, raiseSalaries, STATUS_OPTIONS, statusClass } from '../../shared/data';
  import Button from './components/Button.svelte';
  import DateInput from './components/DateInput.svelte';
  import SelectInput from './components/SelectInput.svelte';
  import TextInput from './components/TextInput.svelte';

  /*
    The page: the filters, edited as a draft and applied on demand, and the table of the employees, whose rows can be
    selected and whose salaries can be raised.

    Written with what Svelte offers so that an update writes only what changed: the compiler turns each binding into
    an effect on the state it reads, so selecting a row reruns only the class of each row; the state is raw
    (`$state.raw`), since the data is replaced rather than changed, so that Svelte does not wrap every employee in a
    proxy; the rows are computed again only when the data or the applied filters change (`$derived`), and keyed by
    their id.
  */
  let draft = $state.raw<Filters>(EMPTY_FILTERS);
  let applied = $state.raw<Filters>(EMPTY_FILTERS);
  let employees = $state.raw(createEmployees());
  let selected = $state.raw<number | null>(null);
  const rows = $derived(filterEmployees(employees, applied));

  /**
   * Writes one criterion of the draft.
   *
   * @param key - The criterion.
   * @param value - Its new value.
   */
  function edit(key: keyof Filters, value: string): void {
    draft = { ...draft, [key]: value };
  }

  /**
   * Applies the draft.
   */
  function apply(): void {
    applied = draft;
  }

  /**
   * Empties the draft and the filters applied.
   */
  function reset(): void {
    draft = EMPTY_FILTERS;
    applied = EMPTY_FILTERS;
  }

  /**
   * Raises every salary, replacing the employees with new ones.
   */
  function raise(): void {
    employees = raiseSalaries(employees);
  }
</script>

<main class="page">
  <header class="page__header">
    <h1 class="page__title">Employees</h1>
    <span class="page__framework">Svelte</span>
  </header>
  <div class="filters">
    <TextInput label="Search" placeholder="Name or email" value={draft.search} onchange={value => edit('search', value)} />
    <SelectInput label="Department" options={DEPARTMENT_OPTIONS} value={draft.department} onchange={value => edit('department', value)} />
    <SelectInput label="Status" options={STATUS_OPTIONS} value={draft.status} onchange={value => edit('status', value)} />
    <DateInput label="Hired from" value={draft.from} onchange={value => edit('from', value)} />
    <DateInput label="Hired to" value={draft.to} onchange={value => edit('to', value)} />
    <div class="filters__actions">
      <Button variant="primary" onclick={apply}>Apply</Button>
      <Button onclick={reset}>Reset</Button>
      <Button onclick={raise}>Raise 5%</Button>
    </div>
  </div>
  <p class="summary">Showing {rows.length} of {employees.length} employees</p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          {#each COLUMNS as column (column)}
            <th>{column}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as employee (employee.id)}
          <tr class={employee.id === selected ? 'row--selected' : undefined} onclick={() => selected = employee.id}>
            <td class="cell--muted">{employee.id}</td>
            <td>{employee.name}</td>
            <td class="cell--muted">{employee.email}</td>
            <td>{employee.department}</td>
            <td>{employee.role}</td>
            <td><span class={statusClass(employee.status)}>{employee.status}</span></td>
            <td>{formatDate(employee.hireDate)}</td>
            <td class="cell--number">{formatSalary(employee.salary)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if !rows.length}
      <p class="empty">No employee matches the filters.</p>
    {/if}
  </div>
</main>
