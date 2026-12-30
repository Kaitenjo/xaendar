/**
 * What `loadCompilerExtensions` reads besides the dependencies of the project.
 */
export type LoadCompilerExtensionsOptions = {
  /**
   * The `compilerExtensions` of the `xaendar.json` of the project: names of packages, or paths of files starting with `.`
   * (`./tools/compiler-extension.js`), loaded first, in the order they are written. A package of anyone but Xaendar
   * runs its code only when it is listed. Defaults to none.
   */
  readonly compilerExtensions?: readonly string[];
  /**
   * The folder of the `xaendar.json` listing them, which the packages are found from and the files resolved against.
   * Defaults to the folder of the project.
   */
  readonly configDir?: string;
};
