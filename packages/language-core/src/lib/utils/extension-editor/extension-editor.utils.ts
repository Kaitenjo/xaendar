import { type ExtensionEditor, type ExtensionNode, type ExtensionNodeContext, walkTemplate } from '@xaendar/compiler';
import type { ExtensionErrorReporter } from '../../types/extension-error-reporter.type';
import type { ExtensionNodeAtOffset } from '../../types/extension-node-at-offset.type';
import type { TemplateAnalysis } from '../../types/template-analysis.type';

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
        const context: ExtensionNodeContext = { templatePath, source, offset, branch };
        found.push({ node, context });
      }
    }
  }, false, registry);

  // The walk visits a node before the ones it holds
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
