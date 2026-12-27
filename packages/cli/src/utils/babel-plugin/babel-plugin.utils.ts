import decorators from '@babel/plugin-proposal-decorators';
import babel from '@rolldown/plugin-babel';
import type { PluginOption } from 'vite';
import { createBabelHelpersPlugin, importBabelHelpers } from '../babel-helpers/babel-helpers.utils';
import { linkDecoratorForms } from '../decorator-forms/decorator-forms.utils';

/**
 * Creates the Babel plugin transpiling the decorators, which the Xaendar plugin needs before it (the build of a library
 * adds the Xaendar plugin by itself), followed by the plugin giving the transpiled modules the helpers of the
 * decorators, which they import from a single module (see {@link importBabelHelpers}). A decorator of `@xaendar/core`
 * with several forms becomes the export of the form used, so that a bundle holds no other (see
 * {@link linkDecoratorForms}).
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
              importBabelHelpers
            ]
          }),
          rolldown: {
            filter: {
              code: '@'
            }
          }
        }
      ]
    }),
    createBabelHelpersPlugin()
  ];
}
