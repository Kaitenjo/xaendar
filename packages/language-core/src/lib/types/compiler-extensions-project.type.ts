import type { LoadCompilerExtensionsOptions } from '@xaendar/compiler';

/**
 * Where the compiler extensions of the project holding a template are loaded from (see `findCompilerExtensionsProject`).
 */
export type CompilerExtensionsProject = {
  /**
   * The folder of the project, holding its `package.json`: the dependencies providing extensions are found from it.
   */
  readonly projectDir: string;
  /**
   * The extensions its `xaendar.json` lists and the folder of the file, none without a list.
   */
  readonly options: LoadCompilerExtensionsOptions;
};
