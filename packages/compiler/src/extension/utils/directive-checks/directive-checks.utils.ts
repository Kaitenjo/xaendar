import { type Expression, forEachChild, isParenthesizedExpression, isSatisfiesExpression, type Node, type SatisfiesExpression, type SourceFile } from 'typescript';
import type { TypeCheckResult } from '../../../type-checker/types/type-checker-result.type';
import type { Span } from '../../../types/span.type';
import type { ExtensionCheckDiagnostic } from '../../types/extension-check-diagnostic.type';
import type { ExtensionDirectiveCheckContext } from '../../types/extension-directive-check-context.type';
import type { ExtensionErrorHandler } from '../../types/extension-error-handler.type';

/**
 * Where the check of the arguments of the directives reads the type-check code of a template.
 */
export type TypeCheckShim = {
  /**
   * The path of the file of the program holding the code.
   */
  readonly path: string;
  /**
   * The line of the file the code starts at.
   */
  readonly bodyLineOffset: number;
};

/**
 * Asks the extensions about the arguments of the directives they know (`ExtensionDirective.check`), once the type-check code
 * of the template is in the program: the build, the dev server and the editor call it where they read the type errors. A
 * template with none costs the test of a field.
 *
 * @param typeCheck - The type-check code of the template, holding the arguments.
 * @param shim - Where the program holds it.
 * @param context - The template, the extensions and the project.
 * @param onError - Told what a check throws, which is skipped.
 * @returns The problems, in the order of the arguments, `undefined` when the template has no argument to check.
 */
export function checkDirectiveArguments(typeCheck: Pick<TypeCheckResult, 'directiveArguments' | 'mappingTable'>, shim: TypeCheckShim, context: Omit<ExtensionDirectiveCheckContext, 'getValueNode' | 'report'>, onError: ExtensionErrorHandler): ExtensionCheckDiagnostic[] | undefined {
  const { directiveArguments, mappingTable } = typeCheck;
  if (!directiveArguments) {
    return undefined;
  }

  const diagnostics = new Array<ExtensionCheckDiagnostic>();
  for (let i = 0; i < directiveArguments.length; i++) {
    const { argument, entries } = directiveArguments[i];
    const getValueNode = (): Expression | undefined => findValueNode(context.project.program.getSourceFile(shim.path), shim.bodyLineOffset, mappingTable, argument.span);
    for (let j = 0; j < entries.length; j++) {
      const { extension, directive } = entries[j];
      try {
        directive.check?.(argument, {
          ...context,
          getValueNode,
          report: ({ message, severity, span = argument.valueSpan ?? argument.span, replacesTypeErrors }) => {
            diagnostics.push({ extension, message, severity, span, replaces: replacesTypeErrors ? argument.span : undefined });
          }
        });
      } catch (error) {
        onError(error, extension, 'directives.check');
      }
    }
  }

  return diagnostics;
}

/**
 * Tells whether a problem an extension reported replaces a type error (see `ExtensionDirectiveDiagnostic.replacesTypeErrors`).
 *
 * @param diagnostics - The problems of the extensions, `undefined` when the template has none.
 * @param span - The span of the template the type error is reported on, `undefined` when it is on none.
 * @returns `true` if the error lies on an argument whose type errors one of them replaces.
 */
export function replacesTypeError(diagnostics: readonly ExtensionCheckDiagnostic[] | undefined, span: Span | undefined): boolean {
  return !!span && !!diagnostics?.some(({ replaces }) => replaces && replaces.start <= span.start && span.end <= replaces.end);
}

/**
 * Finds the value of an argument in the type-check code: the one of the `satisfies` checking it, which is mapped onto the
 * span of the argument (see `typeCheckComponentAttributes`).
 *
 * @param file - The file of the program holding the code.
 * @param bodyLineOffset - The line of the file the code starts at.
 * @param table - The mapping table of the code.
 * @param span - The span of the argument.
 * @returns The value, `undefined` when nothing checks it.
 */
function findValueNode(file: SourceFile | undefined, bodyLineOffset: number, table: TypeCheckResult['mappingTable'], span: Span): Expression | undefined {
  if (!file) {
    return undefined;
  }

  const lineStarts = file.getLineStarts();
  for (const [line, mappings] of table) {
    for (let i = 0; i < mappings.length; i++) {
      const { original, columnStart } = mappings[i];
      if (original.start === span.start && original.end === span.end) {
        const found = findSatisfies(file, lineStarts[line + bodyLineOffset] + columnStart);
        if (found) {
          // The code writes an expression between parentheses
          let { expression } = found;
          while (isParenthesizedExpression(expression)) {
            expression = expression.expression;
          }

          return expression;
        }
      }
    }
  }

  return undefined;
}

/**
 * Finds the innermost `satisfies` expression holding a position.
 *
 * @param node - The node to look into.
 * @param position - The position in the file.
 * @returns The expression, `undefined` when none holds it.
 */
function findSatisfies(node: Node, position: number): SatisfiesExpression | undefined {
  if (position < node.pos || position >= node.end) {
    return undefined;
  }

  return forEachChild(node, child => findSatisfies(child, position)) ?? (isSatisfiesExpression(node) ? node : undefined);
}
