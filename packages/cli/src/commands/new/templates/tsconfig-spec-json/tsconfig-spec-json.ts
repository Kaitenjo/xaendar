import { LIBRARIES_FOLDER } from '../../../../utils/library/library.utils';

/**
 * Generates the content of the project `tsconfig.spec.json`: the files only the tools run, the specs and the configuration of
 * Vite, with the options of `tsconfig.json`. The editor and ESLint read there the options and the `paths` of a spec, which
 * without a project would have none. The specs of the libraries are among them, for the project may become a workspace
 * (`xd add library`).
 *
 * @returns The formatted JSON string.
 */
export function tsconfigSpecJson(): string {
  return `${JSON.stringify({
    extends: './tsconfig.json',
    include: ['vite.config.ts', 'src/**/*.spec.ts', `${LIBRARIES_FOLDER}/*/src/**/*.spec.ts`]
  }, null, 2)}\n`;
}
