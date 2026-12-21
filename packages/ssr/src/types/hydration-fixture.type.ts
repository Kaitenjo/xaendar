import type { CustomElement } from '@xaendar/core';
import type { ComponentFixture } from '@xaendar/core/testing';
import type { HydrationReport } from './hydration-report.type';

/**
 * A component hydrated from the HTML of the server for a test, by `hydrateFixture` or `hydrateHtml` of
 * `@xaendar/ssr/testing`: the fixture of `createFixture`, whose `setInputs` throws (its inputs came from the HTML), with
 * the HTML it hydrated and what the hydration did other than adopting it.
 *
 * @template Component - The component hydrated.
 */
export type HydrationFixture<Component extends CustomElement> = ComponentFixture<Component> & {
  /**
   * The HTML the component hydrated from, without the script of the event contract.
   */
  readonly serverHtml: string;
  /**
   * The differences and the errors of the hydration: empty unless `mismatches: 'report'` was given, since any of them
   * fails the hydration otherwise.
   */
  readonly report: HydrationReport;
};
