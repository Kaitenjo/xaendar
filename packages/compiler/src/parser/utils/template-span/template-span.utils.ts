import type { Node, SourceFile } from 'typescript';
import type { Span } from '../../../types/span.type';

/**
 * The property of the source file of an expression holding the offset to add to a position in it to get its offset in the
 * template, for the expressions validated together with their offset (see `validateExpression`).
 *
 * N.B. A registered symbol on the node, not a `WeakMap` of this module: the compiler of the language server and the one an
 * extension of the project imports are two copies, and the extension asks its own for the spans of the nodes of the other.
 */
const TEMPLATE_OFFSET = Symbol.for('xaendar.templateOffset');

/**
 * The source file of an expression, with its offset in the template when it is known.
 */
type ExpressionFile = SourceFile & { [TEMPLATE_OFFSET]?: number };

/**
 * Records where the source file of an expression is in its template, for {@link getTemplateSpan}.
 *
 * @param sourceFile - The source file of the expression.
 * @param offset - The offset to add to a position in it to get its offset in the template.
 */
export function setTemplateOffset(sourceFile: ExpressionFile, offset: number): void {
  sourceFile[TEMPLATE_OFFSET] = offset;
}

/**
 * Returns the span in the template of a node of an expression validated together with its offset (see `validateExpression`).
 *
 * N.B. This module imports only the types of TypeScript: `@xaendar/compiler/extension/define` exports it, which loads none.
 *
 * @param node - A node of the expression: the expression itself, or any of its descendants.
 * @returns The span of the node in the template, or `undefined` if the offset of the expression is not known.
 */
export function getTemplateSpan(node: Node): Span | undefined {
  const sourceFile = node.getSourceFile();
  return toTemplateSpan(sourceFile, node.getStart(sourceFile), node.getEnd());
}

/**
 * Converts a range of the source file of an expression into a span of the template.
 *
 * @param sourceFile - The source file of the expression.
 * @param start - The start of the range in the source file.
 * @param end - The end of the range in the source file.
 * @returns The span in the template, or `undefined` if the offset of the expression is not known.
 */
export function toTemplateSpan({ [TEMPLATE_OFFSET]: offset }: ExpressionFile, start: number, end: number): Span | undefined {
  return offset === undefined ? undefined : { start: offset + start, end: offset + end };
}
