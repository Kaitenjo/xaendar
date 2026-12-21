/**
 * A source map (version 3) of a module an extension rewrote: what maps the code it returns back to the code it was given.
 * The `SourceMap` of `magic-string` is one.
 */
export type ExtensionModuleMap = {
  /**
   * The version of the format, 3.
   */
  readonly version: number;
  /**
   * The files the positions map to: the one of the module the extension was given.
   */
  readonly sources: (string | null)[];
  /**
   * The names the segments may refer to.
   */
  readonly names: string[];
  /**
   * The segments, in the encoding of the format (Base64 VLQ, `;` between lines).
   */
  readonly mappings: string;
  /**
   * The code of each file in `sources`, when the map holds it.
   */
  readonly sourcesContent?: (string | null)[];
  /**
   * The generated file the map is of.
   */
  readonly file?: string;
};
