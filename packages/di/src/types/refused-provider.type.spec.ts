import { fileURLToPath } from 'node:url';
import { createCompilerHost, createProgram, createSourceFile, flattenDiagnosticMessageText, ModuleKind, ModuleResolutionKind, ScriptTarget } from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * Gives the errors TypeScript reports on lists of providers, one list for each call.
 */
function errorsOf(...lists: readonly string[]): string[] {
  const path = fileURLToPath(new URL('./refused.ts', import.meta.url));
  const text = `import { DIToken } from '../models/di-token/di-token.model';
import type { InjectorProvidersOf } from './injector-providers-of.type';
import type { ProvidersOf } from './providers-of.type';
declare function provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): void;
declare function create<const Values extends readonly unknown[]>(providers: InjectorProvidersOf<Values>): void;
declare const COUNT: DIToken<number>;
declare const NAMES: DIToken<string[]>;
declare const TAGS: DIToken<string[], true>;
class Service { constructor(public readonly name: string) {} }
${lists.join('\n')}`;
  const options = { strict: true, noEmit: true, types: [], target: ScriptTarget.ESNext, module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler };
  const host = createCompilerHost(options);
  const { getSourceFile, fileExists } = host;
  host.fileExists = file => file === path || fileExists(file);
  host.getSourceFile = (file, ...args) => file === path ? createSourceFile(path, text, ScriptTarget.ESNext) : getSourceFile(file, ...args);
  return createProgram([path], options, host).getSemanticDiagnostics().map(({ messageText }) => flattenDiagnosticMessageText(messageText, '\n'));
}

describe('RefusedProvider', () => {
  it('names the type the token asks for, in the error of a value, a class or a factory of another one', () => {
    const errors = errorsOf(
      `provide([{ token: COUNT, value: 'a' }]);`,
      `create([{ token: COUNT, value: 'a' }]);`,
      `provide([{ token: Service, class: Service }]);`,
      `provide([{ token: COUNT, factory: () => 'a' }]);`,
      `provide([{ token: TAGS, value: 1 }]);`
    );
    expect(errors).toEqual([
      `Type 'string' is not assignable to type 'number'.`,
      `Type 'string' is not assignable to type 'number'.`,
      expect.stringContaining(`Type 'typeof Service' is not assignable to type 'new () => NoInfer<Service>'`),
      expect.stringContaining(`Type 'string' is not assignable to type 'number'`),
      `Type 'number' is not assignable to type 'string | string[]'.`
    ]);
  });

  it('is no provider: one having its value two ways, or one element of an array without multi, is refused', () => {
    expect(errorsOf(`provide([{ token: COUNT, value: 1, factory: () => 1 }]);`, `provide([{ token: NAMES, value: 'a' }]);`)).toEqual([
      expect.stringContaining(`Property '[ONE_WAY_ONLY]' is missing`),
      expect.stringContaining(`Property 'multi' is missing`)
    ]);
  });
});
