import { checkDirectiveArguments, createExtensionProject, type ElementNode, type ExtensionCheckDiagnostic, type ExtensionDirectiveArgument, type ExtensionDirectiveEditor, type ExtensionDirectivePositionContext, type ExtensionEditor, type ExtensionElementContext, type ExtensionNode, type ExtensionNodeContext, walkTemplate } from '@xaendar/compiler';
import * as typescript from 'typescript';
import { DiagnosticCategory } from 'typescript';
import type { ExtensionElementAtOffset } from '../../types/extension-element-at-offset.type';
import type { ExtensionErrorReporter } from '../../types/extension-error-reporter.type';
import type { ExtensionNodeAtOffset } from '../../types/extension-node-at-offset.type';
import type { TemplateAnalysis } from '../../types/template-analysis.type';
import type { TemplateDiagnostic } from '../../types/template-diagnostic.type';

/**
 * What the questions about the arguments of the directives read of the analysis of a template.
 */
type DirectiveAnalysis = Pick<TemplateAnalysis, 'templatePath' | 'source' | 'registry' | 'typeCheck' | 'languageService'>;

/**
 * Finds the nodes of the extensions holding an offset of a template, the innermost first: the ones the extensions are asked
 * about where the cursor rests.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The nodes, none for a project without extensions.
 */
export function findExtensionNodes({ ast, metadatas, registry, templatePath, source }: Pick<TemplateAnalysis, 'ast' | 'metadatas' | 'registry' | 'templatePath' | 'source'>, offset: number): ExtensionNodeAtOffset[] {
  const found = new Array<ExtensionNodeAtOffset>();
  if (!registry || registry.isEmpty) {
    return found;
  }

  walkTemplate(ast, metadatas, {
    extensionNode: node => {
      if (node.span.start <= offset && offset <= node.span.end) {
        const branch = node.branches.find(({ span }) => span.start <= offset && offset <= span.end);
        const context: ExtensionNodeContext = { templatePath, source, offset, registry, branch };
        found.push({ node, context });
      }
    }
  }, false, registry);

  // The walk visits a node before the ones it holds
  return found.reverse();
}

/**
 * Finds the elements holding data of the extensions (see `ElementNode.extensions`) that hold an offset of a template, the
 * innermost first: the ones the extensions are asked about where the cursor rests.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The elements, none for a project without extensions.
 */
export function findExtensionElements({ ast, metadatas, registry, templatePath, source }: Pick<TemplateAnalysis, 'ast' | 'metadatas' | 'registry' | 'templatePath' | 'source'>, offset: number): ExtensionElementAtOffset[] {
  const found = new Array<ExtensionElementAtOffset>();
  if (!registry || registry.isEmpty) {
    return found;
  }

  walkTemplate(ast, metadatas, {
    element: element => {
      if (element.extensions && element.span.start <= offset && offset <= element.span.end) {
        const context: ExtensionElementContext = { templatePath, source, offset, registry };
        found.push({ element, context });
      }
    }
  }, false, registry);

  // The walk visits an element before the ones it holds
  return found.reverse();
}

/**
 * Asks the extensions about the offset of a template, the innermost node first, until one answers. A function of an
 * extension that throws is reported and skipped: the others are asked, and the editor answers as it does without it.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param hook - The name of the function asked, for the report.
 * @param ask - Asks the editor of an extension about one of its nodes, `undefined` when it has no answer.
 * @param report - Told of the errors the extensions throw.
 * @returns The first answer, `undefined` when no extension has one.
 */
export function askExtensions<T>(analysis: Pick<TemplateAnalysis, 'ast' | 'metadatas' | 'registry' | 'templatePath' | 'source'>, offset: number, hook: string, ask: (editor: ExtensionEditor, node: ExtensionNode, context: ExtensionNodeContext) => T | undefined, report?: ExtensionErrorReporter): T | undefined {
  const nodes = findExtensionNodes(analysis, offset);
  for (let i = 0; i < nodes.length; i++) {
    const { node, context } = nodes[i];
    const editor = analysis.registry!.getEditor(node.extension);
    if (editor) {
      const answer = callExtension(node.extension, hook, () => ask(editor, node, context), report);
      if (answer !== undefined) {
        return answer;
      }
    }
  }

  return undefined;
}

/**
 * Asks the extensions about the argument of a directive they know that holds an offset of a template, until one answers (see
 * `ExtensionDirective.editor`). The type-check of the template recorded the arguments: nothing is looked for without one. A
 * function of an extension that throws is reported and skipped.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param hook - The name of the function asked, for the report.
 * @param ask - Asks an extension about the argument, `undefined` when it has no answer.
 * @param report - Told of the errors the extensions throw.
 * @returns The first answer, `undefined` when no extension has one.
 */
export function askDirectives<T>(analysis: DirectiveAnalysis, offset: number, hook: string, ask: (editor: ExtensionDirectiveEditor, argument: ExtensionDirectiveArgument, context: ExtensionDirectivePositionContext) => T | undefined, report?: ExtensionErrorReporter): T | undefined {
  const check = analysis.typeCheck.directiveArguments?.find(({ argument: { span } }) => span.start <= offset && offset <= span.end);
  if (!check) {
    return undefined;
  }

  const { argument, entries } = check;
  const context: ExtensionDirectivePositionContext = { ...toDirectiveContext(analysis), offset };
  for (let i = 0; i < entries.length; i++) {
    const { extension, directive: { editor } } = entries[i];
    const answer = editor && callExtension(extension, hook, () => ask(editor, argument, context), report);
    if (answer !== undefined) {
      return answer;
    }
  }

  return undefined;
}

/**
 * Gives an extension the template and the project of the arguments it is asked about.
 *
 * @param analysis - The analysis of the template, made with extensions.
 * @returns What every function about an argument gets.
 */
export function toDirectiveContext({ templatePath, source, registry, languageService }: DirectiveAnalysis): Omit<ExtensionDirectivePositionContext, 'offset'> {
  // ! are safe assertions: an argument is recorded only with extensions, and a language service always has a program here
  return { templatePath, source, registry: registry!, project: createExtensionProject(typescript, () => languageService.getProgram()!) };
}

/**
 * Asks the extensions to check the arguments of the directives they know (see `checkDirectiveArguments`), as the build does.
 * A check that throws is reported and skipped.
 *
 * @param analysis - The analysis of the template.
 * @param report - Told of the errors the extensions throw.
 * @returns The problems, `undefined` when the template has no argument to check.
 */
export function checkDirectives(analysis: DirectiveAnalysis & Pick<TemplateAnalysis, 'shimPath' | 'bodyLineOffset'>, report?: ExtensionErrorReporter): ExtensionCheckDiagnostic[] | undefined {
  const { typeCheck, shimPath, bodyLineOffset } = analysis;
  return checkDirectiveArguments(typeCheck, { path: shimPath, bodyLineOffset }, toDirectiveContext(analysis), (error, extension, hook) => report?.(error, extension, hook));
}

/**
 * Calls a function of an extension, reporting what it throws.
 *
 * @param extension - The name of the extension.
 * @param hook - The name of the function, for the report.
 * @param call - The call.
 * @param report - Told of the error the call throws.
 * @returns What the call returns, `undefined` when it throws.
 */
export function callExtension<T>(extension: string, hook: string, call: () => T, report?: ExtensionErrorReporter): T | undefined {
  try {
    return call();
  } catch (error) {
    report?.(error, extension, hook);
    return undefined;
  }
}

/**
 * Asks the extensions about the elements holding an offset of a template, the innermost first, until one answers: each
 * element is asked of the extensions that took data from it. A function of an extension that throws is reported and
 * skipped.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @param hook - The name of the function asked, for the report.
 * @param ask - Asks the editor of an extension about one of its elements, `undefined` when it has no answer.
 * @param report - Told of the errors the extensions throw.
 * @returns The first answer, `undefined` when no extension has one.
 */
export function askExtensionElements<T>(analysis: Pick<TemplateAnalysis, 'ast' | 'metadatas' | 'registry' | 'templatePath' | 'source'>, offset: number, hook: string, ask: (editor: ExtensionEditor, element: ElementNode, context: ExtensionElementContext) => T | undefined, report?: ExtensionErrorReporter): T | undefined {
  const elements = findExtensionElements(analysis, offset);
  for (let i = 0; i < elements.length; i++) {
    const { element, context } = elements[i];
    for (const extension of Object.keys(element.extensions!)) {
      const editor = analysis.registry!.getEditor(extension);
      const answer = editor && callExtension(extension, hook, () => ask(editor, element, context), report);
      if (answer !== undefined) {
        return answer;
      }
    }
  }

  return undefined;
}

/**
 * Collects the problems the extensions find in a template that compiles (see `ExtensionEditor.diagnostics`), in the order of
 * the extensions. A function that throws is reported and skipped.
 *
 * @param analysis - The analysis of the template.
 * @param report - Told of the errors the extensions throw.
 * @returns The problems, none for a project without extensions.
 */
export function getExtensionDiagnostics({ ast, registry, templatePath, source }: Pick<TemplateAnalysis, 'ast' | 'registry' | 'templatePath' | 'source'>, report?: ExtensionErrorReporter): TemplateDiagnostic[] {
  const diagnostics = new Array<TemplateDiagnostic>();
  const extensions = registry?.extensions ?? [];
  for (let i = 0; i < extensions.length; i++) {
    const { name, editor } = extensions[i];
    const diagnose = editor?.diagnostics;
    const found = diagnose && callExtension(name, 'editor.diagnostics', () => diagnose({ templatePath, source, ast, registry: registry! }), report);
    for (let j = 0; j < (found?.length ?? 0); j++) {
      const { span, message, severity } = found![j];
      diagnostics.push({ span, message, category: severity === 'error' ? DiagnosticCategory.Error : DiagnosticCategory.Warning });
    }
  }

  return diagnostics;
}
