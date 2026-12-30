/**
 * Generates the content of the `tsconfig.json` of a library: the options of the workspace, with its `paths`, for the
 * sources of the library only, so that the editor checks its files in a project of their own. `declaration` makes it
 * report the types the declarations of the package cannot name, which the build of the library refuses. The specs, which the
 * package does not hold, are in the `tsconfig.spec.json` of the workspace.
 *
 * @returns The formatted JSON string.
 */
export function libraryTsconfigJson(): string {
  return `${JSON.stringify({
    extends: '../../tsconfig.json',
    compilerOptions: { declaration: true },
    include: ['src/**/*.ts'],
    exclude: ['**/*.spec.ts']
  }, null, 2)}\n`;
}
