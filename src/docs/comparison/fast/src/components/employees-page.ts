import { FASTElement, html, observable, repeat, when } from '@microsoft/fast-element';
import { COLUMNS, createEmployees, DEPARTMENT_OPTIONS, type Employee, EMPTY_FILTERS, filterEmployees, type Filters, formatDate, formatSalary, raiseSalaries, STATUS_OPTIONS, statusClass } from '../../../shared/data';
import styles from '../../../shared/page.css?inline';
import './ui-button';
import './ui-date-input';
import './ui-select';
import './ui-text-input';

/**
 * The page: the filters, edited as a draft and applied on demand, and the table of the employees, whose rows can be
 * selected and whose salaries can be raised.
 *
 * Written with what FAST offers so that an update writes only what changed: each binding of the template observes
 * the properties it reads (`observable`), so selecting a row reruns only the class of each row; the rows are
 * computed again only when the data or the applied filters change (their `Changed` callbacks), and `repeat` reuses
 * the views of the rows when they are replaced.
 */
export class EmployeesPage extends FASTElement {
  /**
   * Every employee.
   */
  declare public employees: readonly Employee[];
  /**
   * The id of the selected row.
   */
  declare public selected: number | null;
  /**
   * The filters being edited.
   */
  declare public draft: Filters;
  /**
   * The filters applied to the table.
   */
  declare public applied: Filters;
  /**
   * The rows shown, the employees the applied filters keep.
   */
  declare public rows: readonly Employee[];

  public constructor() {
    super();
    this.draft = EMPTY_FILTERS;
    this.applied = EMPTY_FILTERS;
    this.selected = null;
    this.employees = createEmployees();
  }

  /**
   * Filters the table by the draft.
   */
  public apply(): void {
    this.applied = this.draft;
  }

  /**
   * Empties the filters and shows every employee.
   */
  public clearFilters(): void {
    this.draft = EMPTY_FILTERS;
    this.applied = EMPTY_FILTERS;
  }

  /**
   * Raises every salary by 5%.
   */
  public raise(): void {
    this.employees = raiseSalaries(this.employees);
  }

  /**
   * Writes one criterion of the draft, from the `value-change` event of its field.
   *
   * @param key - The criterion.
   * @param event - The event, holding the new value.
   */
  public edit(key: keyof Filters, event: Event): void {
    this.draft = { ...this.draft, [key]: (event as CustomEvent<string>).detail };
  }

  /**
   * Computes the rows again when the data change: called by FAST.
   */
  public employeesChanged(): void {
    this._filter();
  }

  /**
   * Computes the rows again when the applied filters change: called by FAST.
   */
  public appliedChanged(): void {
    this._filter();
  }

  /**
   * Computes the rows, once the data and the applied filters are both set.
   */
  private _filter(): void {
    if (this.employees && this.applied) {
      this.rows = filterEmployees(this.employees, this.applied);
    }
  }
}

for (const property of ['employees', 'selected', 'draft', 'applied', 'rows']) {
  observable(EmployeesPage.prototype, property);
}

const row = html<Employee, EmployeesPage>`
  <tr class="${(x, c) => x.id === c.parent.selected ? 'row--selected' : null}" @click="${(x, c) => c.parent.selected = x.id}">
    <td class="cell--muted">${x => x.id}</td>
    <td>${x => x.name}</td>
    <td class="cell--muted">${x => x.email}</td>
    <td>${x => x.department}</td>
    <td>${x => x.role}</td>
    <td><span class="${x => statusClass(x.status)}">${x => x.status}</span></td>
    <td>${x => formatDate(x.hireDate)}</td>
    <td class="cell--number">${x => formatSalary(x.salary)}</td>
  </tr>
`;

EmployeesPage.define({
  name: 'employees-page',
  template: html<EmployeesPage>`
    <main class="page">
      <header class="page__header">
        <h1 class="page__title">Employees</h1>
        <span class="page__framework">FAST</span>
      </header>
      <div class="filters">
        <ui-text-input label="Search" placeholder="Name or email" :value="${x => x.draft.search}" @value-change="${(x, c) => x.edit('search', c.event)}"></ui-text-input>
        <ui-select label="Department" :options="${() => DEPARTMENT_OPTIONS}" :value="${x => x.draft.department}" @value-change="${(x, c) => x.edit('department', c.event)}"></ui-select>
        <ui-select label="Status" :options="${() => STATUS_OPTIONS}" :value="${x => x.draft.status}" @value-change="${(x, c) => x.edit('status', c.event)}"></ui-select>
        <ui-date-input label="Hired from" :value="${x => x.draft.from}" @value-change="${(x, c) => x.edit('from', c.event)}"></ui-date-input>
        <ui-date-input label="Hired to" :value="${x => x.draft.to}" @value-change="${(x, c) => x.edit('to', c.event)}"></ui-date-input>
        <div class="filters__actions">
          <ui-button variant="primary" @click="${x => x.apply()}">Apply</ui-button>
          <ui-button @click="${x => x.clearFilters()}">Reset</ui-button>
          <ui-button @click="${x => x.raise()}">Raise 5%</ui-button>
        </div>
      </div>
      <p class="summary">Showing ${x => x.rows.length} of ${x => x.employees.length} employees</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>${repeat(() => COLUMNS, html<string>`<th>${x => x}</th>`)}</tr>
          </thead>
          <tbody>
            ${repeat(x => x.rows, row)}
          </tbody>
        </table>
        ${when(x => !x.rows.length, html`<p class="empty">No employee matches the filters.</p>`)}
      </div>
    </main>
  `,
  styles
});
