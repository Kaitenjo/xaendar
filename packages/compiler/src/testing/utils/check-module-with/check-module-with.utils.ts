import * as typescript from 'typescript';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import type { ExtensionModule } from '../../../extension/types/extension-module.type';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { checkModuleWithExtensions } from '../../../extension/utils/module-checks/module-checks.utils';
import type { CheckWithDiagnostic } from '../../types/check-with-diagnostic.type';

/**
 * Checks a module with some extensions (`CompilerExtension.checkModule`), to specify them, as a build and the dev server do:
 * the ones naming the modules they care about read only a module importing one.
 *
 * @example
 * expect(checkModuleWith([myExtension], { code: 'import { route } from \'@acme/links\';', fileName: '/src/app.ts' })).toEqual([]);
 *
 * @param extensions - The extensions.
 * @param module - The module.
 * @returns The problems, in the order of the extensions.
 * @throws When the extensions are not valid (see `createRegistry`), or what a check throws.
 */
export function checkModuleWith(extensions: readonly CompilerExtension[], module: ExtensionModule): CheckWithDiagnostic[] {
  const rethrow = (error: unknown): never => {
    throw error;
  };

  return checkModuleWithExtensions(module, createRegistry(extensions), typescript, rethrow)?.map(({ extension, message, severity, span }) => ({ extension, message, severity, span })) ?? [];
}
