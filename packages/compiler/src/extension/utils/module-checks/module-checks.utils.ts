import type { SourceFile } from 'typescript';
import type { ExtensionRegistry } from '../../registry/extension-registry.model';
import type { ExtensionCheckDiagnostic } from '../../types/extension-check-diagnostic.type';
import type { ExtensionErrorHandler } from '../../types/extension-error-handler.type';
import type { ExtensionModule } from '../../types/extension-module.type';
import type { ExtensionTypescript } from '../../types/extension-typescript.type';

/**
 * Runs the checks of the modules the extensions give (`CompilerExtension.checkModule`) over a module of the project, the ones
 * naming the modules they care about (`checkModuleImports`) only over a text that writes one between quotes: a module that
 * concerns no extension is not parsed.
 *
 * @param module - The module, with its text as its file has it.
 * @param registry - The extensions.
 * @param typescript - The TypeScript of the tool.
 * @param onError - Told what a check throws, which is skipped.
 * @param sourceFile - The module already parsed, with the parents of its nodes set, when the tool has it.
 * @returns The problems, in the order of the extensions, `undefined` when no extension checks the module.
 */
export function checkModuleWithExtensions(module: ExtensionModule, registry: ExtensionRegistry, typescript: ExtensionTypescript, onError: ExtensionErrorHandler, sourceFile?: SourceFile): ExtensionCheckDiagnostic[] | undefined {
  const { code, fileName } = module;
  const entries = registry.moduleChecks.filter(({ imports }) => !imports || imports.some(name => code.includes(`'${name}'`) || code.includes(`"${name}"`)));
  if (!entries.length) {
    return undefined;
  }

  let parsed = sourceFile;
  const diagnostics = new Array<ExtensionCheckDiagnostic>();
  for (let i = 0; i < entries.length; i++) {
    const { extension, checkModule } = entries[i];
    try {
      checkModule(module, {
        typescript,
        get sourceFile() {
          return parsed ??= typescript.createSourceFile(fileName, code, typescript.ScriptTarget.Latest, true);
        },
        report: ({ message, span, severity }) => {
          diagnostics.push({ extension, message, span, severity });
        }
      });
    } catch (error) {
      onError(error, extension, 'checkModule');
    }
  }

  return diagnostics;
}
