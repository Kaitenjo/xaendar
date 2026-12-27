import { pathToFileURL } from 'node:url';
import { findDependencyRoot } from '../../../utils/package-libraries/package-libraries.utils';

/**
 * Finds a module that reaches `@xaendar/compiler`, for an extension whose package reaches none: a module of the running
 * compiler, or, in the language server, whose bundle holds the compiler and is no package, the CLI or the build tools of the
 * project, which depend on it.
 *
 * @param compiler - The URL of a module of the running compiler, `undefined` in a bundle.
 * @param projectDir - The folder of the project.
 * @returns The URL of the module, `undefined` when the project has none.
 */
export function findCompilerHost(compiler: string | undefined, projectDir: string): string | undefined {
  if (compiler !== undefined) {
    return compiler;
  }

  const root = findDependencyRoot(projectDir, '@xaendar/cli') ?? findDependencyRoot(projectDir, '@xaendar/build-tools');
  return root && pathToFileURL(`${root}/package.json`).href;
}
