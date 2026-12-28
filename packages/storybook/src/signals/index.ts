import { loadSignals } from '@xaendar/signals';

/*
  N.B. Deliberate: the first module of the page of the stories. `@xaendar/core`, which the next one imports, reads the global `Signal` as it is evaluated.
*/
loadSignals();

/**
 * The parameters of every story. An export the page reads, so that the build keeps this module.
 */
export const parameters = { renderer: 'xaendar' };
