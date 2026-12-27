import type { Diagnostic, LanguageService } from 'typescript';

/**
 * Codes of the errors of TypeScript on a type imported without `type` under `verbatimModuleSyntax`: the type itself, and
 * a name its module exports as a type alone.
 */
const TYPE_ONLY_IMPORT_CODES: ReadonlySet<number> = new Set([1484, 1485]);

/**
 * Collects the type errors TypeScript finds in the shim of a template, without the ones only the code generated to check
 * it has, which the template cannot solve:
 * - what is unused or unreachable (`noUnusedLocals`, `allowUnreachableCode`…): the shim declares more than the template
 *   reads. The imports the template never uses are found apart (see `findUnusedImports`);
 * - a type imported as a value (`verbatimModuleSyntax`): an `@import` names types and values alike.
 *
 * @param languageService - The language service the shim belongs to.
 * @param shimPath - The path of the shim.
 * @returns The diagnostics found.
 */
export function getShimDiagnostics(languageService: LanguageService, shimPath: string): Diagnostic[] {
  return languageService.getSemanticDiagnostics(shimPath).filter(({ code, reportsUnnecessary }) => !reportsUnnecessary && !TYPE_ONLY_IMPORT_CODES.has(code));
}
