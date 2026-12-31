import type { ParsedCommandLine } from 'typescript';

/**
 * The TypeScript project of a directory, as `loadTsConfig` reads it.
 */
export type TsConfig = Pick<ParsedCommandLine, 'options' | 'fileNames'> & {
  /**
   * The path of the configuration file the options come from: the `tsconfig.json`, or the project it refers to that holds
   * the components. `undefined` when no configuration is found.
   */
  readonly configPath: string | undefined;
  /**
   * Why the configuration could not be read whole, with what TypeScript says of each file of it, `undefined` when it was:
   * the options and the files are then the ones it understood, few or none. A command writing something from them stops
   * with it, the editor and the dev server tell it and go on.
   */
  readonly error?: string;
};
