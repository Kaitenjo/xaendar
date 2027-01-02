import { type ASTNode, describeCalledSignal, describeExhaustiveSwitch, describeUncalledSignal, describeVariableCall, type ExtensionRegistry, findEventCheck, locateConstraintError, replacesTypeError, resolveTemplateSpan, type Span, TemplateError, toTemplateMessage } from '@xaendar/compiler';
import { dirname } from 'node:path';
import { type Diagnostic, DiagnosticCategory, flattenDiagnosticMessageText } from 'typescript';
import { findUnusedImports } from '../template-imports/template-imports';
import { getTemplateLintWarnings } from '../template-lint-warnings/template-lint-warnings';
import { getExportPartsWarnings } from '../template-part-warnings/template-part-warnings';
import { getTemplateWarnings } from '../template-warnings/template-warnings';
import type { ExtensionErrorReporter } from '../types/extension-error-reporter.type';
import type { TemplateAnalysisResult } from '../types/template-analysis-result.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { TemplateDiagnostic } from '../types/template-diagnostic.type';
import { checkDirectives, getExtensionDiagnostics } from '../utils/extension-editor/extension-editor.utils';
import { getImportConflictDiagnostics } from '../utils/import-conflicts/import-conflicts.utils';
import { getBindingDiagnostics } from '../utils/binding-diagnostics/binding-diagnostics.utils';
import { getShimDiagnostics } from '../utils/shim-diagnostics/shim-diagnostics.utils';
import { getEnclosingElementName, getErrorSpan, toTemplateSpan } from '../utils/template-span/template-span.utils';
import { readCustomElements } from '../utils/xaendar-config/xaendar-config.utils';

/**
 * Collects the problems of a template: the error preventing it from being analyzed, reported on its span, or
 * the errors found while analyzing it (every node failing type-checking, every import that cannot be resolved),
 * reported on their spans, followed by the TypeScript diagnostics of its shim (see `getShimDiagnostics`), mapped back onto the template, by the
 * names of `exportparts` its components do not expose (see `getExportPartsWarnings`), and, in a project rendering on
 * the server, by the warnings about what the server cannot read.
 *
 * A TypeScript diagnostic falls on the narrowest part of the template it comes from: the exact characters of an
 * identifier or of a piece of an expression, the member or the part of the expression it covers, or the whole binding
 * otherwise; its message names the members of the component as the template does, without the `root.` of the shim. A diagnostic of a line of the shim not
 * mapped onto the template falls on the tag name of the element enclosing the closest mapped line before it. The call of
 * a variable of the template whose value is not a function is told as such (see `describeVariableCall`), a signal left
 * uncalled where its value is expected too (see `describeUncalledSignal`), and the name of
 * an event its element does not declare is a warning on the name (see `findEventCheck`), and the values the cases of a
 * `@switch` ending with `@default never;` leave uncovered are named (see `describeExhaustiveSwitch`). The extensions of the
 * compiler add the problems they find in the arguments of the directives they know (see `ExtensionDirective.check`), which
 * may replace the type errors on them, and in a template that compiles (see `ExtensionEditor.diagnostics`).
 *
 * @param result - The analysis of the template.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The problems found.
 */
export function getTemplateDiagnostics({ analysis, error, ast, registry }: TemplateAnalysisResult, report?: ExtensionErrorReporter): TemplateDiagnostic[] {
  if (error) {
    return [toTemplateDiagnostic(error, ast, registry)];
  }

  const { languageService, shimPath, errors, bodyLineOffset } = analysis!;
  const shimDiagnostics = [...languageService.getSyntacticDiagnostics(shimPath), ...getShimDiagnostics(languageService, shimPath)];
  const conflicts = getImportConflictDiagnostics(languageService, shimPath, bodyLineOffset);
  if (conflicts?.length) {
    shimDiagnostics.push(...conflicts);
  }

  const bindings = getBindingDiagnostics(languageService, shimPath, bodyLineOffset, analysis!.typeCheck);
  if (bindings) {
    shimDiagnostics.push(...bindings);
  }

  const checker = languageService.getProgram()!.getTypeChecker();
  // What the extensions say of the arguments of the directives they know, some instead of the type errors on them
  const checks = checkDirectives(analysis!, report);
  const diagnostics: TemplateDiagnostic[] = [
    ...errors.map(templateError => toTemplateDiagnostic(templateError, ast, registry)),
    ...shimDiagnostics
      .map(diagnostic => ({ diagnostic, span: locateDiagnostic(analysis!, locateConstraintError(diagnostic, checker)) }))
      .filter(({ span }) => !replacesTypeError(checks, span))
      .map(({ diagnostic, span }) => {
        const eventCheck = findEventCheck(analysis!.typeCheck, span, diagnostic.code);
        if (eventCheck) {
          return { span: eventCheck.nameSpan, message: eventCheck.message, category: DiagnosticCategory.Warning };
        }

        const message = flattenDiagnosticMessageText(diagnostic.messageText, '\n');
        return {
          span,
          message: describeVariableCall(analysis!.typeCheck, span, diagnostic.code) ?? describeUncalledSignal(diagnostic, checker) ?? describeCalledSignal(diagnostic, checker) ?? describeExhaustiveSwitch(analysis!.typeCheck, span, diagnostic.code, message) ?? toTemplateMessage(message),
          category: diagnostic.category,
          code: diagnostic.code
        };
      })
  ];

  if (checks) {
    for (let i = 0; i < checks.length; i++) {
      const { span, message, severity } = checks[i];
      diagnostics.push({ span, message, category: severity === 'error' ? DiagnosticCategory.Error : DiagnosticCategory.Warning });
    }
  }

  const unused = findUnusedImports(analysis!);
  if (unused) {
    for (let i = 0; i < unused.length; i++) {
      diagnostics.push({ span: unused[i].span, message: `'${unused[i].name}' is declared but never used.`, category: DiagnosticCategory.Suggestion, unnecessary: true });
    }
  }

  const parts = getExportPartsWarnings(analysis!.ast, analysis!.metadatas, undefined, registry);
  for (let i = 0; i < parts.length; i++) {
    diagnostics.push({ ...parts[i], category: DiagnosticCategory.Warning });
  }

  const mistakes = getTemplateLintWarnings(analysis!.ast, analysis!.metadatas, registry, readCustomElements(dirname(analysis!.templatePath)));
  for (let i = 0; i < mistakes.length; i++) {
    diagnostics.push({ ...mistakes[i], category: DiagnosticCategory.Warning });
  }

  const { ssr, shadowingMembers } = analysis!;
  if (ssr) {
    const warnings = getTemplateWarnings(analysis!.ast, shadowingMembers, registry);
    for (let i = 0; i < warnings.length; i++) {
      diagnostics.push({ ...warnings[i], category: DiagnosticCategory.Warning });
    }
  }

  // What the files of the project say about the template, which only the extensions read (the catalogs of the messages)
  diagnostics.push(...getExtensionDiagnostics(analysis!, report));
  return diagnostics;
}

/**
 * Reports an error of the compiler on its span.
 *
 * @param error - The error.
 * @param ast - The top-level nodes of the template, when it could be parsed.
 * @param registry - The compiler extensions the template was analyzed with.
 * @returns The problem.
 */
function toTemplateDiagnostic(error: Error, ast: readonly ASTNode[] | undefined, registry: ExtensionRegistry | undefined): TemplateDiagnostic {
  return {
    span: getErrorSpan(error, ast, registry),
    message: error instanceof TemplateError ? error.detail : error.message,
    category: DiagnosticCategory.Error
  };
}

/**
 * Locates a TypeScript diagnostic of the shim of a template in the template.
 *
 * @param analysis - The analysis of the template.
 * @param diagnostic - The diagnostic.
 * @returns The span of the template the diagnostic is reported on.
 */
function locateDiagnostic({ typeCheck, bodyLineOffset, ast, registry }: TemplateAnalysis, diagnostic: Diagnostic): Span {
  const { file, start = 0, length = 0 } = diagnostic;
  const located = file && toTemplateSpan(typeCheck, file, bodyLineOffset, start, length);
  if (located) {
    return located;
  }

  // The closest mapped line before the one of the diagnostic, the line itself included
  let line = file ? file.getLineAndCharacterOfPosition(start).line - bodyLineOffset : -1;
  let mapped: Span | undefined;
  while (line >= 0 && !mapped) {
    mapped = resolveTemplateSpan(typeCheck.mappingTable, { line, character: 0 });
    line--;
  }

  return (mapped && getEnclosingElementName(ast, mapped.start, registry)) ?? { start: 0, end: 0 };
}
