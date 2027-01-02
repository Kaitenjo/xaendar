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
   * The files stored the first time a page asks for them, written as `files`.
   */
  readonly lazy: Readonly<Record<string, string>>;
  /**
   * The folders of the files the bundler wrote, whose names change with their content, `assets/` by default: the ones of the
   * previous version are looked for there, for the pages opened with it, scripts and stylesheets anywhere. An empty one is the root of the
   * application, of which only the files the browser loads by itself (an image, a font) are, never what the application asks for with
   * `fetch()`.
   */
  readonly assets: readonly string[];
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
  /**
   * The pages of the build not stored, with the pages of the `shell`, by their URL relative to the worker: the server answers them, and
   * the paths they are the closest page of, so that the ones below another of them are not listed.
   */
  readonly excludedPages: readonly string[];
};
