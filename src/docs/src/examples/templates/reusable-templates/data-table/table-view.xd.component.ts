import type { ContentTemplate } from '@xaendar/core';
import { CustomElement, Property, Query, WebComponent } from '@xaendar/core';
import type { InputSignal, QuerySignal } from '@xaendar/core/signals';

/**
 * A table of any rows, whose columns the parent describes: each `<template column(row)>` passed as content is a
 * column, rendering the cell of a row, with its header in the static attribute `header` and its alignment in `align`.
 */
@WebComponent({
  selector: 'ex-table-view',
  styleUrl: './table-view.css',
  templateUrl: './table-view.xd.component.html'
})
export class TableViewComponent<Row> extends CustomElement {
  /**
   * The rows of the table, one per line.
   */
  @Property.required()
  public accessor rows!: InputSignal<readonly Row[]>;
  /**
   * The columns, in the order the parent writes them: each one renders the cell of a row.
   */
  @Query.contentTemplateAll<[row: Row]>('column')
  public accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>;
}
