import decorators from '@babel/plugin-proposal-decorators';
import babel from '@rolldown/plugin-babel';
import type { PluginOption } from 'vite';
import { linkDecoratorForms } from '../decorator-forms/decorator-forms.utils';
import { DECORATOR_HELPER_MODULE, importDecoratorHelper } from '../decorator-helper/decorator-helper.utils';

/**
 * Creates the Babel plugin transpiling the decorators, which the Xaendar plugin needs before it (the build of a library
 * adds the Xaendar plugin by itself), followed by a plugin for the function applying the decorators, which the transpiled
 * modules import from {@link DECORATOR_HELPER_MODULE} (see {@link importDecoratorHelper}): the dev server serves that small
 * module as it is, since Vite, which optimizes the packages the sources import, would find it only once the page runs,
 * and load the page again. A decorator of `@xaendar/core` with several forms becomes the
 * export of the form used, so that a bundle holds no other (see {@link linkDecoratorForms}).
 *
 * The plugin of the decorators is the one of the CLI, given as it is and not by its name, which Babel would look for in the
 * project: a package manager letting a package reach only what it declares would give that one no `@babel/core`.
 *
 * It imports nothing of `@xaendar/build-tools`, so that a configuration of Vitest needing only the decorators, as the
 * one of the repository for `@xaendar/directives`, loads it without the compiler.
 *
 * @returns The plugins.
 */
export function createBabelPlugin(): PluginOption {
  return [
    babel({
      presets: [
        {
          preset: () => ({
            plugins: [
              linkDecoratorForms,
              [
                decorators,
                { version: '2023-11' }
              ],
              importDecoratorHelper
            ]
          }),
          rolldown: {
            filter: {
              code: '@'
            }
          }
        }
      ],
      // The plugin reads as TypeScript the .ts and the .tsx files alone
      overrides: [
        {
          include: /\.[cm]ts(?:$|\?)/,
          parserOpts: { plugins: ['typescript'] }
        }
      ]
    }),
    {
      name: 'xaendar:decorator-helper',
      config: () => ({ optimizeDeps: { exclude: [DECORATOR_HELPER_MODULE] } })
    }
  ];
}
