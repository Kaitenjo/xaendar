/**
 * A module the build of a library writes: its code and its declarations.
 */
export type GeneratedModule = {
  /**
   * The JavaScript.
   */
  readonly js: string;
  /**
   * The declarations.
   */
  readonly dts: string;
};
