import type { ServerOutput } from '../../types/server-output.type';

/**
 * A part of an output rendered later, waited for.
 */
type SettledPart = {
  /**
   * Settles once the part is rendered, with every part of its own output.
   */
  readonly settled: Promise<void>;
  /**
   * The output of the part, `undefined` until it is rendered.
   */
  output?: ServerOutput;
};

/**
 * The parts waited for, each once: every shadow root and every `@try` around a part waits for it (see {@link settle}), and
 * waiting again at each level for all the ones below it would cost a page, in time and memory, the square of its depth.
 */
const settledParts = new WeakMap<Promise<ServerOutput>, SettledPart>();

/**
 * Waits for the parts of an output rendered later, and for the ones of their own output, all at once: a part waited
 * for after another would have no handler while the other is pending, and its rejection would end Node
 * (`unhandledRejection`) rather than the page.
 *
 * @param output - The output.
 * @returns A promise resolving once every part is rendered, rejected as soon as one is.
 */
export async function settle(output: ServerOutput): Promise<void> {
  const parts = new Array<Promise<void>>();
  for (let i = 0; i < output.length; i++) {
    const part = output[i];
    if (typeof part !== 'string') {
      parts.push((settledParts.get(part) ?? waitFor(part)).settled);
    }
  }

  await Promise.all(parts);
}

/**
 * Waits for a part of an output, keeping its own output for {@link flatten}.
 *
 * @param part - The part.
 * @returns The part, waited for.
 */
function waitFor(part: Promise<ServerOutput>): SettledPart {
  const waited: SettledPart = {
    settled: part.then(output => {
      waited.output = output;
      return settle(output);
    })
  };
  settledParts.set(part, waited);
  return waited;
}

/**
 * Joins the output of the rendering into its HTML, once the parts rendered later are (see {@link settle}). The texts are
 * joined all together, never level by level, which would copy the ones of the deepest parts once for each level.
 *
 * @param out - The output.
 * @returns A promise resolving to the HTML, rejected as soon as a part is.
 */
export async function flatten(out: ServerOutput): Promise<string> {
  await settle(out);
  const texts = new Array<string>();
  // The outputs being read, each inside the one before it: a page may nest more of them than calls fit in the stack
  const reading = [out.values()];
  for (let current = reading.at(-1); current; current = reading.at(-1)) {
    const { done, value } = current.next();
    if (done) {
      reading.pop();
    } else if (typeof value === 'string') {
      texts.push(value);
    } else {
      reading.push(settledParts.get(value)!.output!.values());
    }
  }

  return texts.join('');
}
