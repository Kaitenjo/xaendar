import type { ServerOutput } from '../../types/server-output.type';

/**
 * Joins the output of the rendering into its HTML, waiting for the parts rendered later, all at once: a part waited
 * for after another would have no handler while the other is pending, and its rejection would end Node
 * (`unhandledRejection`) rather than the page.
 *
 * @param out - The output.
 * @returns A promise resolving to the HTML, rejected as soon as a part is.
 */
export async function flatten(out: ServerOutput): Promise<string> {
  const parts = new Array<string | Promise<string>>(out.length);
  for (let i = 0; i < out.length; i++) {
    const part = out[i];
    parts[i] = typeof part === 'string' ? part : part.then(flatten);
  }

  return (await Promise.all(parts)).join('');
}
