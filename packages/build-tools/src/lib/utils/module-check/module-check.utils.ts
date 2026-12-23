import { checkModuleWithExtensions, type ExtensionRegistry, type Span } from '@xaendar/compiler';
import { readFile } from 'node:fs/promises';
import * as typescript from 'typescript';
import { describeTemplateWarning } from '../../plugin/plugin-utils/plugin.utils';
import type { ModuleCheckError } from '../../types/module-check-error.type';
import type { ModuleCheck } from '../../types/module-check.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { isTransformableModule } from '../module-transform/module-transform.utils';

/**
 * Runs the checks of the modules the compiler extensions of the project give (`CompilerExtension.checkModule`) over a module
 * the `transform` hook is given, once for each version of it: the environment of the server transforms the same modules as
 * the one of the browser, and gets the answer of the first. The options of the extensions have no part in it. The checks read
 * the module as its file has it: the code of the hook is already transpiled.
 *
 * A project whose extensions check no module costs a test, and a module that is not one of the project (see
 * `isTransformableModule`) the one of its id: nothing is read.
 *
 * @param state - The shared plugin state: the extensions of the project, and the modules already checked.
 * @param code - The code of the hook, checked when the module is no file (another plugin loads it).
 * @param path - The id of the module, the path of its file.
 * @param warn - Shows a warning, once for each version of the module.
 * @returns The errors, which fail the module in every environment, `undefined` when it has none.
 */
export async function checkProjectModule(state: Pick<XaendarPluginState, 'extensions' | 'moduleChecks'>, code: string, path: string, warn: (message: string) => void): Promise<ModuleCheckError | undefined> {
  const registry = state.extensions?.registry;
  if (!registry?.moduleChecks.length || !isTransformableModule(path)) {
    return undefined;
  }

  const source = await readFile(path, 'utf8').catch(() => code);
  // Nothing is awaited from here on: two environments given the module at once check it once
  const checks = state.moduleChecks ??= new Map<string, ModuleCheck>();
  const checked = checks.get(path);
  if (checked?.source === source) {
    return checked.error;
  }

  const error = checkSource(registry, source, path, warn);
  checks.set(path, { source, error });
  return error;
}

/**
 * Checks the text of a module.
 *
 * @param registry - The compiler extensions of the project.
 * @param source - The text.
 * @param path - The path of the file.
 * @param warn - Shows a warning.
 * @returns The errors, the ones the extensions throw naming them, `undefined` when there is none.
 */
function checkSource(registry: ExtensionRegistry, source: string, path: string, warn: (message: string) => void): ModuleCheckError | undefined {
  const messages = new Array<string>();
  const diagnostics = checkModuleWithExtensions({ code: source, fileName: path }, registry, typescript, (error, extension) => {
    messages.push(`The compiler extension "${extension}" failed while checking the module: ${error instanceof Error ? error.message : String(error)}`);
  }) ?? [];

  let first: Span | undefined;
  for (let i = 0; i < diagnostics.length; i++) {
    const { severity, span } = diagnostics[i];
    const description = describeTemplateWarning(source, diagnostics[i]);
    if (severity === 'warning') {
      warn(`${path}\n${description}`);
    } else {
      first ??= span;
      messages.push(description);
    }
  }

  return messages.length ? { message: `${path}\n${messages.join('\n')}`, id: path, loc: first && { file: path, ...toPosition(source, first.start) } } : undefined;
}

/**
 * Converts an offset of a text into the line, from 1, and the column, from 0, the hooks of Vite read.
 *
 * @param source - The text.
 * @param offset - The offset.
 * @returns The position.
 */
function toPosition(source: string, offset: number): { line: number, column: number } {
  const before = source.slice(0, offset).split('\n');
  return { line: before.length, column: before.at(-1)!.length };
}
