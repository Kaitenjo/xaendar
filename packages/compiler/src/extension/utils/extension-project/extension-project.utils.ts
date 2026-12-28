import type { Program, TypeChecker } from 'typescript';
import type { ExtensionProject } from '../../types/extension-project.type';
import type { ExtensionTypescript } from '../../types/extension-typescript.type';

/**
 * Gives the extensions the TypeScript project the tool has: the program is asked for once, the first time an extension reads
 * it, and no other one is created.
 *
 * @param typescript - The TypeScript of the tool.
 * @param getProgram - Gives the program the tool holds.
 * @returns The project.
 */
export function createExtensionProject(typescript: ExtensionTypescript, getProgram: () => Program): ExtensionProject {
  let program: Program | undefined;
  let checker: TypeChecker | undefined;
  const readProgram = (): Program => program ??= getProgram();
  return {
    typescript,
    get program() {
      return readProgram();
    },
    get checker() {
      return checker ??= readProgram().getTypeChecker();
    }
  };
}
