import type { ServerOutput } from '../../types/server-output.type';

/**
 * Leaves an output no page will write: the parts rendered later that it holds, already started, cannot be stopped, but
 * their failure, and the one of the parts of their own output, is ignored. Dropped as they are, nothing waits for them:
 * a part rejecting would end Node (`unhandledRejection`), though the page rendered a `@catch` in their place or failed
 * with another error.
 *
 * @param output - The output dropped.
 */
export function abandonOutput(output: ServerOutput): void {
  for (let i = 0; i < output.length; i++) {
    const part = output[i];
    if (typeof part !== 'string') {
      part.then(abandonOutput, ignoreFailure);
    }
  }
}

/**
 * Ignores the failure of a part of an output left (see {@link abandonOutput}).
 */
function ignoreFailure(): void {
  // The page does not write the part: its failure tells nothing of the page
}
