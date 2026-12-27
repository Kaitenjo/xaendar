import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { createBabelPlugin } from './packages/cli/src/utils/babel-plugin/babel-plugin.utils';
// for the plugins running in this process on a Node older than 26; the specs load it as a setup file
import './vitest.polyfills';

type Tsconfig = {
  compilerOptions: {
    paths: Record<string, [string]>,
  },
}

// reuse tsconfig paths as the single source of truth for @xaendar/* aliases
const { compilerOptions: { paths } }: Tsconfig = JSON.parse(readFileSync(resolve(import.meta.dirname, 'tsconfig.json'), 'utf-8'));

/**
 * Creates the plugin resolving the module the preset of `@xaendar/storybook` serves to the page of the stories, which the specs mock.
 *
 * @returns The plugin.
 */
function createDescriptionsPlugin(): Plugin {
  const id = 'virtual:xaendar-component-descriptions';
  return {
    name: 'component-descriptions',
    resolveId: source => source === id ? `\0${id}` : undefined,
    load: source => source === `\0${id}` ? 'export default {};' : undefined
  };
}

export default defineConfig({
    root: import.meta.dirname,
    resolve: {
      // exact-match regexes, so that e.g. '@xaendar/core' doesn't swallow '@xaendar/core/testing'
      alias: Object.entries(paths).map(([specifier, [path]]) => ({
        find: new RegExp(`^${specifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`),
        replacement: resolve(import.meta.dirname, `${path}.ts`)
      }))
    },
    test: {
      environment: 'node',
      maxWorkers: '50%',
      // many specs compile or type-check with TypeScript: a second or two alone, much more on a busy computer, as the ones of the CI are
      testTimeout: 60_000,
      hookTimeout: 60_000,
      setupFiles: ['./vitest.polyfills.ts'],
      projects: [
        {
          extends: true,
          test: {
            name: 'packages',
            include: ['packages/**/*.spec.ts'],
            exclude: ['packages/devtools/**', 'packages/directives/**', 'packages/forms/**', 'packages/router-directives/**', 'packages/storybook/**', '**/node_modules/**']
          }
        },
        {
          // the built-in directives, the forms, the router directives and the components the specs of the devtools and of Storybook show are written with decorators: Babel transpiles them, as the CLI does for a library
          extends: true,
          plugins: [createBabelPlugin(), createDescriptionsPlugin()],
          test: {
            name: 'directives',
            include: ['packages/devtools/**/*.spec.ts', 'packages/directives/**/*.spec.ts', 'packages/forms/**/*.spec.ts', 'packages/router-directives/**/*.spec.ts', 'packages/storybook/**/*.spec.ts'],
            // the specs of the components of the panel, whose templates the CLI compiles, run with `xd test`
            exclude: ['packages/devtools/panel/**/*.component.spec.ts', '**/node_modules/**']
          }
        },
        {
          // the scripts of the release: each test runs them as the release does, in a process of their own, which the coverage does not see
          extends: true,
          test: {
            name: 'schematics',
            include: ['schematics/src/**/*.spec.ts']
          }
        }
      ],
      coverage: {
        clean: true,
        include: ['packages/**/*.ts'],
        /*
          the build configurations of the packages are not library code; the directives written with decorators run in
          their specs, but Babel gives each `accessor` a setter that `@Property` replaces, never called, which v8 counts
          as uncovered lines of their source; the panel of the devtools is an application, whose components and entry run with
          the specs of its own
        */
        exclude: ['packages/**/*.spec.ts', 'packages/*/vite.config.ts', 'packages/devtools/panel/vite.config.ts', 'packages/devtools/panel/src/*.ts', 'packages/devtools/panel/**/*.component.ts', 'packages/directives/src/directives/**/*.directive.ts', 'packages/forms/src/directives/**/*.directive.ts', 'packages/router-directives/src/directives/**/*.directive.ts'],
        thresholds: {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100
        }
      }
    }
});
