import type { ProjectRendering } from '../../types/project-rendering.type';

/**
 * Generates the content of the project `tsconfig.app.json`: the files of the application, with the options of `tsconfig.json`.
 * They are the ones the build type-checks and `xd extract-i18n` reads, so the specs are left out: a build needs neither them to
 * be right nor Vitest.
 *
 * @param rendering - The rendering of the project, with the files outside of `src` it type-checks: `server.ts` for a project
 *   rendering its pages on the server.
 * @returns The formatted JSON string.
 */
export function tsconfigAppJson({ include = [] }: Pick<ProjectRendering, 'include'>): string {
  return `${JSON.stringify({
    extends: './tsconfig.json',
    include: ['src/**/*.ts', ...include],
    exclude: ['dist', 'node_modules', '**/*.spec.ts']
  }, null, 2)}\n`;
}
