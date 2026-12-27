/**
 * What the build tells its service worker.
 */
export type WorkerConfig = {
  /**
   * What names this version: another one whenever a file or the worker itself changes.
   */
  readonly version: string;
  /**
   * The files stored when the version is installed, by their URL relative to the worker, each with the start of the SHA-256 of its
   * content, in base64: the server has to answer with that very file.
   */
  readonly files: Readonly<Record<string, string>>;
  /**
   * The folder of the files whose names change with their content, `assets/`: the ones of the previous version stay there for
   * the pages opened with it. `undefined` when the build has none of its own.
   */
  readonly assets?: string;
  /**
   * What a page is: the `index.html` of the build, whichever its URL (`shell`), or what the server answers (`network`).
   */
  readonly pages: 'shell' | 'network';
  /**
   * The page shown when the server cannot be reached, one of `files`, with the pages of the `network`.
   */
  readonly offline?: string;
  /**
   * The paths of the pages always left to the server, with the pages of the `shell`: regular expressions.
   */
  readonly serverPaths: readonly string[];
};
