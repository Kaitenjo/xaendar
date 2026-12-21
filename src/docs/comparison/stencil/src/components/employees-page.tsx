import { Component, h, State } from '@stencil/core';
import { COLUMNS, createEmployees, DEPARTMENT_OPTIONS, type Employee, EMPTY_FILTERS, filterEmployees, type Filters, formatDate, formatSalary, raiseSalaries, STATUS_OPTIONS, statusClass } from '../../../shared/data';

/**
 * The page: the filters, edited as a draft and applied on demand, and the table of the employees, whose rows can be
 * selected and whose salaries can be raised.
 *
 * Written with what Stencil offers so that an update writes only what changed: every update renders the page again
 * into its virtual DOM, which Stencil compares with the previous one to write only the differences; the rows are keyed
 * by their id (`key`), and computed again only when the data or the applied filters change.
 */
@Component({
  tag: 'employees-page',
  styleUrl: '../../../shared/page.css',
  shadow: true
})
export class EmployeesPage {
  /**
   * Every employee.
   */
  @State() public employees: readonly Employee[] = createEmployees();
  /**
   * The id of the selected row.
   */
  @State() public selected: number | null = null;
  /**
   * The filters being edited.
   */
  @State() public draft: Filters = EMPTY_FILTERS;
  /**
   * The filters applied to the table.
   */
  @State() public applied: Filters = EMPTY_FILTERS;
  /**
   * The rows shown, the employees the applied filters keep, and what they were computed from.
   */
  private _rows: { employees: readonly Employee[]; applied: Filters; rows: readonly Employee[] } | null = null;
  /**
   * The listeners writing each criterion of the draft, created once so that they keep their identity across updates.
   */
  private readonly _editors = {
    search: this._edit('search'),
    department: this._edit('department'),
    status: this._edit('status'),
    from: this._edit('from'),
    to: this._edit('to')
  };

  public render() {
    const rows = this._computeRows();
    return (
      <main class="page">
        <header class="page__header">
          <h1 class="page__title">Employees</h1>
          <span class="page__framework">Stencil</span>
        </header>
        <div class="filters">
          <ui-text-input label="Search" placeholder="Name or email" value={this.draft.search} onValueChange={this._editors.search} />
          <ui-select label="Department" options={DEPARTMENT_OPTIONS} value={this.draft.department} onValueChange={this._editors.department} />
          <ui-select label="Status" options={STATUS_OPTIONS} value={this.draft.status} onValueChange={this._editors.status} />
          <ui-date-input label="Hired from" value={this.draft.from} onValueChange={this._editors.from} />
          <ui-date-input label="Hired to" value={this.draft.to} onValueChange={this._editors.to} />
          <div class="filters__actions">
            <ui-button variant="primary" onClick={this._apply}>Apply</ui-button>
            <ui-button onClick={this._reset}>Reset</ui-button>
            <ui-button onClick={this._raise}>Raise 5%</ui-button>
          </div>
        </div>
        <p class="summary">Showing {rows.length} of {this.employees.length} employees</p>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>{COLUMNS.map(column => <th key={column}>{column}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(employee => (
                <tr key={employee.id} class={employee.id === this.selected ? 'row--selected' : undefined} onClick={() => this.selected = employee.id}>
                  <td class="cell--muted">{employee.id}</td>
                  <td>{employee.name}</td>
                  <td class="cell--muted">{employee.email}</td>
                  <td>{employee.department}</td>
                  <td>{employee.role}</td>
                  <td><span class={statusClass(employee.status)}>{employee.status}</span></td>
                  <td>{formatDate(employee.hireDate)}</td>
                  <td class="cell--number">{formatSalary(employee.salary)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length ? null : <p class="empty">No employee matches the filters.</p>}
        </div>
      </main>
    );
  }

  /**
   * Gives the rows shown, computed again only when the data or the applied filters changed.
   *
   * @returns The employees the applied filters keep.
   */
  private _computeRows(): readonly Employee[] {
    if (this._rows?.employees !== this.employees || this._rows.applied !== this.applied) {
      this._rows = { employees: this.employees, applied: this.applied, rows: filterEmployees(this.employees, this.applied) };
    }

    return this._rows.rows;
  }

  /**
   * Filters the table by the draft.
   */
  private readonly _apply = (): void => {
    this.applied = this.draft;
  };

  /**
   * Empties the filters and shows every employee.
   */
  private readonly _reset = (): void => {
    this.draft = EMPTY_FILTERS;
    this.applied = EMPTY_FILTERS;
  };

  /**
   * Raises every salary by 5%.
   */
  private readonly _raise = (): void => {
    this.employees = raiseSalaries(this.employees);
  };

  /**
   * Gives the listener writing one criterion of the draft, from the `valueChange` event of its field.
   *
   * @param key - The criterion.
   * @returns The listener.
   */
  private _edit(key: keyof Filters): (event: CustomEvent<string>) => void {
    return event => this.draft = { ...this.draft, [key]: event.detail };
  }
}
