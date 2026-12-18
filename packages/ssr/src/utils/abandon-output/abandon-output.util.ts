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
 * Renders a part of a page later, once what it waited for settled, into an output of its own: when its rendering
 * throws, the parts it already started are left (see {@link abandonOutput}) before the page fails with that error.
 *
 * N.B. The output is local to the callback of a promise: thrown out of it, nothing else would ever wait for the parts
 * it holds.
 *
 * @param output - The output of the part.
 * @param render - Renders the part into it.
 * @returns The output.
 * @throws What the rendering throws.
 */
export function renderLater(output: ServerOutput, render: (output: ServerOutput) => void): ServerOutput {
  try {
    render(output);
  } catch (error) {
    abandonOutput(output);
    throw error;
  }

  return output;
}

/**
 * Ignores the failure of a part of an output left (see {@link abandonOutput}).
 */
function ignoreFailure(): void {
  // The page does not write the part: its failure tells nothing of the page
}
