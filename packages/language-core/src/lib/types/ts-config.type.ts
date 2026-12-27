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
};
