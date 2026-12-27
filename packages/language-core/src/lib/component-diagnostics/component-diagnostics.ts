import { checkModuleWithExtensions, describeSelectorConflict, type ExtensionRegistry, findHostDirectiveErrors, findWebComponentErrors, findWebComponentWarnings, getWebComponentDeclarations, type WebComponentError } from '@xaendar/compiler';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import * as typescript from 'typescript';
import { createSourceFile, ScriptTarget, type SourceFile, type StringLiteral } from 'typescript';
import { resolveDeclarations } from '../template-analysis/template-analysis';
import type { ComponentDiagnostic } from '../types/component-diagnostic.type';
import type { DeclarationSummary } from '../types/declaration-summary.type';
import type { ExtensionErrorReporter } from '../types/extension-error-reporter.type';
import { readProjectConfig } from '../utils/compiler-options/compiler-options.utils';
import { findStringOptions } from '../utils/component-options/component-options.utils';
import { startDiskReads } from '../utils/disk-reads/disk-reads.utils';
import { normalizeFileName, resolvePosixPath } from '../utils/path/path.utils';
import { readSsr } from '../utils/xaendar-config/xaendar-config.utils';

/**
 * Collects the problems of the `@WebComponent` decorators of a component file, the ones the build reports, on their
 * position: the options it cannot read (see `findWebComponentErrors`), the `ssr` option in a project whose nearest
 * `xaendar.json` declares no `ssr` (nothing without the file), a `templateUrl` or a `styleUrl` leading to a
 * missing file, the host directives the runtime would reject (see `findHostDirectiveErrors`), and a selector declared
 * by another component of the TypeScript project of the file, which the build
 * finds only among the components it reaches. The inputs named like an attribute every element reflects and the base
 * classes the compiler cannot read are warnings, as the build reports them (see `findWebComponentWarnings`). The
 * extensions of the compiler add what they find in the module (see `CompilerExtension.checkModule`), reading the file
 * parsed here.
 *
 * @param fileName - The path of the component file.
 * @param text - The current text of the component file, unsaved changes included.
 * @param registry - The compiler extensions of the project.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The problems found.
 */
export async function getComponentDiagnostics(fileName: string, text: string, registry?: ExtensionRegistry, report?: ExtensionErrorReporter): Promise<ComponentDiagnostic[]> {
  const sourceFile = createSourceFile(fileName, text, ScriptTarget.Latest, true);
  const diagnostics: ComponentDiagnostic[] = findMissingFiles(sourceFile);

  // The options of the project resolve the base classes and the host directives
  startDiskReads();
  const { options } = readProjectConfig(dirname(fileName));
  const errors = findWebComponentErrors(sourceFile, true, readSsr(dirname(fileName)), options);
  if (errors.length) {
    diagnostics.push(...errors);
  }

  // The host directives are checked, the inherited ones included
  const hostDirectiveErrors = getWebComponentDeclarations(sourceFile).length ? findHostDirectiveErrors(sourceFile, options) : undefined;
  if (hostDirectiveErrors?.length) {
    for (let i = 0; i < hostDirectiveErrors.length; i++) {
      diagnostics.push(hostDirectiveErrors[i]);
    }
  }

  const warnings = findWebComponentWarnings(sourceFile, options);
  for (let i = 0; i < warnings.length; i++) {
    diagnostics.push({ message: warnings[i].message, span: warnings[i].span, warning: true });
  }

  // The project is read only for a file declaring a component
  const conflicts = getWebComponentDeclarations(sourceFile).length ? await findSelectorConflicts(sourceFile) : undefined;
  if (conflicts?.length) {
    diagnostics.push(...conflicts);
  }

  const checks = registry && checkModuleWithExtensions({ code: text, fileName }, registry, typescript, (error, extension, hook) => report?.(error, extension, hook), sourceFile);
  if (checks) {
    for (let i = 0; i < checks.length; i++) {
      const { message, span, severity } = checks[i];
      diagnostics.push(severity === 'warning' ? { message, span, warning: true } : { message, span });
    }
  }

  return diagnostics;
}

/**
 * Finds the `templateUrl` and `styleUrl` of the components of a file leading to a missing file.
 *
 * @param sourceFile - The component file.
 * @returns A problem on the value of each option.
 */
function findMissingFiles(sourceFile: SourceFile): WebComponentError[] {
  const diagnostics = new Array<WebComponentError>();
  const componentDir = dirname(sourceFile.fileName);
  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const options = findStringOptions(declarations[i].decorator, ['templateUrl', 'styleUrl']);
    for (let j = 0; j < options.length; j++) {
      const { name, literal } = options[j];
      const path = resolvePosixPath(componentDir, literal.text);
      if (!existsSync(path)) {
        diagnostics.push({ message: `Could not find ${name === 'templateUrl' ? 'template' : 'style'} at ${path}`, span: toSpan(literal) });
      }
    }
  }

  return diagnostics;
}

/**
 * Finds the selectors of the components of a file that another component of its TypeScript project declares too.
 *
 * @param sourceFile - The component file.
 * @returns A problem on the selector of each component, `undefined` if the project declares no component.
 */
async function findSelectorConflicts(sourceFile: SourceFile): Promise<WebComponentError[] | undefined> {
  const declarations = await resolveDeclarations(sourceFile.fileName);
  if (!declarations?.size) {
    return undefined;
  }

  const components = new Array<DeclarationSummary>();
  for (const metadatas of declarations.values()) {
    for (const metadata of metadatas.values()) {
      if (metadata.type === 'component') {
        components.push(metadata);
      }
    }
  }

  const key = normalizeFileName(sourceFile.fileName);
  const own = components.filter(({ modulePath }) => normalizeFileName(modulePath) === key);
  const classes = getWebComponentDeclarations(sourceFile);
  const conflicts = new Array<WebComponentError>();
  for (let i = 0; i < classes.length; i++) {
    const { klass, decorator } = classes[i];
    const component = own.find(({ className }) => className === klass.name.text);
    const other = component && components.find(({ selector }, index) => selector === component.selector && components[index] !== component);
    // The project may still hold another text of the file, where the selector is written differently
    const selector = other && findStringOptions(decorator, ['selector'])[0];
    if (other && selector) {
      conflicts.push({ message: describeSelectorConflict(component, { className: other.className, ownerFile: other.modulePath }), span: toSpan(selector.literal) });
    }
  }

  return conflicts;
}

/**
 * Returns the span of a string literal, quotes included.
 *
 * @param literal - The string literal.
 * @returns The span.
 */
function toSpan(literal: StringLiteral): WebComponentError['span'] {
  return { start: literal.getStart(), end: literal.getEnd() };
}
