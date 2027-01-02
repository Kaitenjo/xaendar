/**
 * A file of the build the service worker stores.
 */
export type BuildFile = {
  /**
   * Its path in the build, with `/` separators.
   */
  readonly path: string;
  /**
   * Its URL, relative to the root of the build: a folder for the `index.html` in it, as servers answer or redirect to it.
   */
  readonly url: string;
  /**
   * The hash of its content.
   */
  readonly hash: string;
  /**
   * Its size, in bytes.
   */
  readonly size: number;
  /**
   * Whether it is stored the first time a page asks for it, rather than in advance.
   */
  readonly lazy: boolean;
};
