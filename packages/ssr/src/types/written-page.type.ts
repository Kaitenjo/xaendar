/**
 * What the rendering of a page writes.
 */
export type WrittenPage = {
  /**
   * Its HTML, the whole of it or, for a page streaming parts, the first one.
   */
  readonly html: string;
  /**
   * The parts following it, `undefined` when there is none.
   */
  readonly stream: ReadableStream<string> | undefined;
};
