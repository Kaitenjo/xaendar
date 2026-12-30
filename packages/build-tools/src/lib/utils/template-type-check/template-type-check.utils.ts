import { checkDirectiveArguments, createExtensionProject, replacesTypeError } from '@xaendar/compiler';
import { getBindingDiagnostics, getImportConflictDiagnostics, getShimDiagnostics } from '@xaendar/language-core';
import type { VoidFunction } from '@xaendar/types';
import * as typescript from 'typescript';
import type { LanguageService } from 'typescript';
import { describeDiagnostic, describeEventCheckDiagnostic, describeTemplateWarning, locateDiagnostic } from '../../plugin/plugin-utils/plugin.utils';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';

/**
 * Reports the diagnostics of the type-check of a template (see `getShimDiagnostics`): the events the elements do not declare are warnings, which
 * the binding hears when they bubble up to the element, and so is a listener doing nothing (see `getBindingDiagnostics`);
 * every other diagnostic is an error, logged, a signal left uncalled among them, and so is a symbol
 * the template imports under the name of a member of the component, which makes the expressions reading it ambiguous.
 *
 * The compiler extensions then check the arguments of the directives they know (see `checkDirectiveArguments`), on the same
 * program: what they report is a warning or an error as they say, and may stand for the type errors on the argument. A check
 * that throws is an error of the template, naming the extension.
 *
 * @param warn - Gives a warning, e.g. to the plugin context.
 * @param state - The plugin state, whose logger reports the errors, and the compiler extensions the template was compiled with.
 * @param languageService - The language service holding the shim of the type-check.
 * @param check - The type-check of the template.
 * @returns The messages of the errors logged, `undefined` when the template has none.
 */
export function reportTemplateDiagnostics(warn: VoidFunction<[message: string]>, state: Pick<XaendarPluginState, 'logError' | 'extensions'>, languageService: LanguageService, check: TemplateTypeCheck): string[] | undefined {
  const { templatePath, templateSource, shimPath, bodyLineOffset, typeCheck } = check;
  const diagnostics = getShimDiagnostics(languageService, shimPath);
  const conflicts = getImportConflictDiagnostics(languageService, shimPath, bodyLineOffset);
  if (conflicts?.length) {
    diagnostics.push(...conflicts);
  }

  const bindings = getBindingDiagnostics(languageService, shimPath, bodyLineOffset, typeCheck);
  if (bindings) {
    diagnostics.push(...bindings);
  }

  let errors: string[] | undefined;
  const fail = (description: string): void => {
    const error = `[TypeChecker] Failed to compile template - ${templatePath}\n${description}`;
    state.logError('', error);
    errors ? errors.push(error) : errors = [error];
  };

  // ! are safe assertions: an argument is recorded only with extensions, and the program holds the shim
  const checks = typeCheck.directiveArguments && checkDirectiveArguments(typeCheck, { path: shimPath, bodyLineOffset }, {
    templatePath,
    source: templateSource,
    registry: state.extensions!.registry,
    project: createExtensionProject(typescript, () => languageService.getProgram()!)
  }, (error, extension) => fail(`The compiler extension "${extension}" failed while checking the arguments of a directive: ${error instanceof Error ? error.message : String(error)}`));

  for (let i = 0; i < diagnostics.length; i++) {
    const diagnostic = diagnostics[i];
    if (checks && replacesTypeError(checks, locateDiagnostic(diagnostic, bodyLineOffset, typeCheck.mappingTable))) {
      continue;
    }

    const warning = describeEventCheckDiagnostic(templateSource, diagnostic, bodyLineOffset, typeCheck);
    if (warning) {
      warn(`${templatePath}\n${warning}`);
      continue;
    }

    const description = describeDiagnostic(templateSource, diagnostic, bodyLineOffset, typeCheck, languageService.getProgram()!.getTypeChecker());
    if (diagnostic.category === typescript.DiagnosticCategory.Warning) {
      warn(`${templatePath}\n${description}`);
    } else {
      fail(description);
    }
  }

  for (let i = 0; i < (checks?.length ?? 0); i++) {
    const description = describeTemplateWarning(templateSource, checks![i]);
    if (checks![i].severity === 'warning') {
      warn(`${templatePath}\n${description}`);
    } else {
      fail(description);
    }
  }

  return errors;
}
