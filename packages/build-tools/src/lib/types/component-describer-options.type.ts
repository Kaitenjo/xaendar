import type { XaendarPluginOptions } from './xaendar-plugin-options.type';

/**
 * The options of `createComponentDescriber`, the ones of the plugin telling where the components are.
 */
export type ComponentDescriberOptions = Pick<XaendarPluginOptions, 'compilerExtensions' | 'libraries'> & {
  /**
   * The folder of the project, the one of its `tsconfig.json`. Defaults to the working directory.
   */
  dir?: string;
};
