import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * A page being rendered, as the registries of the server see it: the part of `PageContext` they need.
 */
export type WaitingPage = {
  /**
   * What forgets each `customElements.whenDefined()` the code of the page waits for, called once the page is over:
   * `undefined` from then on, when what its code still waits for is not kept.
   */
  definitionWaits?: NoArgsVoidFunction[];
};
