import { compile, parseTemplate, typeCheckTemplateTolerant } from '../../../compile/compile';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import type { ExtensionWarning } from '../../../extension/types/extension-warning.type';
import type { ASTNode } from '../../../parser/types/ast.type';
import { TemplateError } from '../../../models/template-error/template-error.model';
import type { ContextCache } from '../../../types/context-cache.type';
import type { Span } from '../../../types/span.type';
import type { CompileWithDiagnostic } from '../../types/compile-with-diagnostic.type';
import type { CompileWithOptions } from '../../types/compile-with-options.type';
import type { CompileWithResult } from '../../types/compile-with-result.type';

/**
 * The cache of a template importing nothing: the helper compiles a template alone, so any import is an error.
 */
const NO_IMPORTS: ContextCache = {
  getOrInsert: rejectImport,
  getImport: rejectImport,
  set: rejectImport
};

/**
 * Fails the resolution of an import: the cache of the helper has none to give.
 *
 * @throws Always.
 */
async function rejectImport(): Promise<never> {
  throw new Error('compileWith compiles a template alone: it resolves no import');
}

/**
 * Compiles a template with some extensions, to specify them: the code of the browser, the code of the server if a server
 * compiler is given, the text of the type-check, and every problem the stages found, which it reports instead of throwing
 * (a registration the compiler rejects is the one error it throws, as `createRegistry` does). With `extensionOptions` the
 * transforms of the extensions run for the generated code, whose warnings are among the problems.
 *
 * @example
 * const { client, diagnostics } = await compileWith([myExtension], '@mine (a) { b }');
 * expect(diagnostics).toEqual([]);
 *
 * @param extensions - The extensions.
 * @param template - The source of the template, which imports nothing.
 * @param options - What to generate besides the code of the browser, and the options of the extensions.
 * @returns The code, the text of the type-check and the problems.
 * @throws When the extensions are not valid (see `createRegistry`).
 */
export async function compileWith(extensions: readonly CompilerExtension[], template: string, options: CompileWithOptions = {}): Promise<CompileWithResult> {
  const registry = createRegistry(extensions);
  const { signals = [], server, extensionOptions } = options;
  const diagnostics = new Array<CompileWithDiagnostic>();
  const onWarning = (warning: ExtensionWarning): void => {
    diagnostics.push(warning);
  };
  let nodes;
  try {
    nodes = parseTemplate(template, registry);
  } catch (error) {
    return { diagnostics: [toDiagnostic(error)] };
  }

  const typescript = await typeCheck(template, nodes, signals, registry, diagnostics);
  const client = await generate(() => compile(template, { signals, extensions: registry, extensionOptions, onWarning, cache: NO_IMPORTS }), diagnostics);
  const serverCode = server && await generate(() => server(template, { signals, cache: NO_IMPORTS, extensions: registry, extensionOptions }), diagnostics);
  return { client, server: serverCode, typescript, diagnostics };
}

/**
 * Type-checks the nodes of a template, collecting the errors of the nodes failing.
 *
 * @param template - The source of the template.
 * @param nodes - The nodes.
 * @param signals - The signal members of the component.
 * @param registry - The extensions.
 * @param diagnostics - The problems found, which the errors are added to.
 * @returns The text of the type-check.
 */
async function typeCheck(template: string, nodes: ASTNode[], signals: string[], registry: ExtensionRegistry, diagnostics: CompileWithDiagnostic[]): Promise<string | undefined> {
  try {
    const { text, errors } = await typeCheckTemplateTolerant(template, nodes, [], [], [], [], signals, undefined, true, true, registry);
    diagnostics.push(...errors.map(toDiagnostic));
    return text;
  } catch (error) {
    diagnostics.push(toDiagnostic(error));
    return undefined;
  }
}

/**
 * Generates code, collecting the error of a stage failing.
 *
 * @param generateCode - Generates the code.
 * @param diagnostics - The problems found, which the error is added to.
 * @returns The code, `undefined` when the stage failed.
 */
async function generate(generateCode: () => Promise<string>, diagnostics: CompileWithDiagnostic[]): Promise<string | undefined> {
  try {
    return await generateCode();
  } catch (error) {
    diagnostics.push(toDiagnostic(error));
    return undefined;
  }
}

/**
 * Describes what a stage threw: its message and, when it points to one, the part of the template it points to.
 *
 * @param error - What was thrown.
 * @returns The diagnostic.
 */
export function toDiagnostic(error: unknown): CompileWithDiagnostic {
  if (error instanceof TemplateError) {
    return { message: error.message, span: error.span };
  }

  if (error instanceof Error) {
    return { message: error.message, span: isSpan(error.cause) ? error.cause : undefined };
  }

  return { message: String(error) };
}

/**
 * Tells whether a value is a span of the template.
 *
 * @param value - The value.
 * @returns `true` for an object with a `start` and an `end`.
 */
function isSpan(value: unknown): value is Span {
  return typeof value === 'object' && value !== null && 'start' in value && 'end' in value;
}
