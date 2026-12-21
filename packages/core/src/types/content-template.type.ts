import type { TemplateRef } from './template-ref.type';

/**
 * A template passed as content to a component under a name it reads all the templates of, with
 * `@Query.contentTemplateAll`: the template read as a value, and the static attributes written on its `<template>`,
 * which describe it to the component (`<template column(order) header="Total">`, the header of a column).
 *
 * @template Params - The parameters of the template, e.g. `[row: Order]`.
 *
 * @example
 * ```html
 * @for (column of columns(); track $index) { <th>{ column.attributes.header }</th> }
 * @for (row of rows(); track row.id) { <tr>@for (column of columns(); track $index) { <td>@render column.template(row)</td> }</tr> }
 * ```
 */
export type ContentTemplate<Params extends unknown[] = []> = {
  /**
   * The template, rendered by a `@render` calling it with the arguments of its parameters.
   */
  readonly template: TemplateRef<Params>;
  /**
   * The static attributes written on the `<template>`, by name as written, in any case: an attribute written without
   * value holds `''`.
   */
  readonly attributes: Readonly<Record<string, string>>;
};
