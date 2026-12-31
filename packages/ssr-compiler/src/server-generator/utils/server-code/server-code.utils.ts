import { indent } from '@xaendar/common';
import { ASTNodeType, GeneratorContext, isStructuralElement, toStringLiteral, type ASTNode, type ResolveExpressionOptions } from '@xaendar/compiler';
import type { GenerateChildren } from '../../types/generate-children.type';
import type { ServerCodePiece } from '../../types/server-code-piece.type';
import type { ServerFunctionToProcess } from '../../types/server-function-to-process.type';
import type { ServerParent } from '../../types/server-parent.type';

/**
 * The options the expressions of the code rendering on the server are resolved with: the globals of the browser are
 * read through `globalThis`, where they are `undefined` instead of throwing a `ReferenceError`.
 */
export const SERVER_RESOLVE_OPTIONS: Readonly<ResolveExpressionOptions> = { browserGlobals: 'globalThis' };

/**
 * Joins the pieces of the code of a function into its lines: the HTML and the expressions computing HTML following each
 * other are pushed into the output with a single `out.push(…)`, the adjacent HTML merged into one string literal, and
 * each statement is written on its own lines.
 *
 * @param pieces - The pieces, in order.
 * @returns The lines of code.
 */
export function toStatements(pieces: readonly ServerCodePiece[]): string[] {
  const lines = new Array<string>();
  const parts = new Array<string>();
  let html = '';

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if ('html' in piece) {
      html = `${html}${piece.html}`;
    } else if ('value' in piece) {
      pushHtml(parts, html);
      html = '';
      parts.push(piece.value);
    } else {
      pushHtml(parts, html);
      html = '';
      pushOutput(lines, parts);
      lines.push(...piece.statement.split('\n'));
    }
  }

  pushHtml(parts, html);
  pushOutput(lines, parts);
  return lines;
}

/**
 * Writes an array literal of lines of code: `[]` when there are none, the indented lines between brackets otherwise.
 *
 * @param lines - The lines of the items, each one ending with its comma.
 * @returns The lines of the array literal.
 */
export function toArrayLiteral(lines: string[]): string[] {
  return lines.length ? ['[', ...indent(lines), ']'] : ['[]'];
}

/**
 * Writes the code rendering a branch of an `@if` or of a `@switch`: its marker, then its content, in place when it
 * declares no name, else through a function of its own, a scope of the runtime (see {@link toBlockFunction}). The nodes
 * have the same names in both.
 *
 * @param marker - The comment opening the branch.
 * @param node - The node of the branch.
 * @param key - The name of the branch, the one of its function.
 * @param parent - Where the control flow is rendered.
 * @param generatorContext - The generator context of the control flow.
 * @param generateChildren - Generates the code of the content rendered in place.
 * @param functionsToProcess - Collects the functions the code calls.
 * @param last - Whether the control flow is the last node of its parent: its content ends where the parent does.
 * @returns The lines of code.
 */
export function writeBranch(marker: string, node: Extract<ASTNode, { children: ASTNode[] }>, key: string, parent: ServerParent, generatorContext: GeneratorContext, generateChildren: GenerateChildren, functionsToProcess: Map<string, ServerFunctionToProcess>, last: boolean): string[] {
  if (declaresNames(node.children)) {
    functionsToProcess.set(key, toBlockFunction(node, key, parent, generatorContext, last));
    return [`out.push(${toStringLiteral(marker)});`, `${key}.call(this, out, context);`];
  }

  const content = generateChildren(node.children, { id: key, tag: parent.tag, end: last }, new GeneratorContext(generatorContext, undefined, 'declarations'));
  if (content.functionsToProcess) {
    for (const [name, fn] of content.functionsToProcess) {
      functionsToProcess.set(name, fn);
    }
  }

  return toStatements([{ html: marker }, ...content.pieces]);
}

/**
 * Describes the function rendering a block of a control flow: a scope of its own, whose nodes are rendered where the
 * control flow is.
 *
 * @param node - The node of the block.
 * @param key - The name of the function.
 * @param parent - Where the control flow is rendered.
 * @param generatorContext - The generator context of the control flow.
 * @param last - Whether the control flow is the last node of its parent: its content ends where the parent does.
 * @returns The function, taking the output and the runtime context of the control flow.
 */
export function toBlockFunction(node: Extract<ASTNode, { children: ASTNode[] }>, key: string, parent: ServerParent, generatorContext: GeneratorContext, last: boolean): ServerFunctionToProcess {
  return {
    fn: { node, context: new GeneratorContext(generatorContext), parent: { id: key, tag: parent.tag, end: last } },
    args: ['out', 'parentContext']
  };
}

/**
 * Tells whether nodes declare a name in the scope they are rendered in, which must be one of the runtime: a `@let`, a
 * template, an element ref, the ones of the elements they hold included, or a node of an extension, which may declare one.
 *
 * @param nodes - The nodes.
 * @returns `true` when one of them does.
 */
function declaresNames(nodes: readonly ASTNode[]): boolean {
  return nodes.some(node => {
    switch (node.type) {
      case ASTNodeType.Let:
      case ASTNodeType.Template:
      case ASTNodeType.Extension:
        return true;

      case ASTNodeType.Element:
        // The content of an element a structural directive is applied to is a scope of its own
        return !!node.ref || (!isStructuralElement(node) && declaresNames(node.children));

      default:
        return false;
    }
  });
}

/**
 * Adds the HTML following the last part pushed into the output to the parts, as a string literal.
 *
 * @param parts - The parts of the next `out.push(…)`.
 * @param html - The HTML, empty for none.
 */
function pushHtml(parts: string[], html: string): void {
  if (html) {
    parts.push(toStringLiteral(html));
  }
}

/**
 * Writes the parts collected into a single `out.push(…)`, then forgets them.
 *
 * @param lines - The lines of code.
 * @param parts - The parts, emptied.
 */
function pushOutput(lines: string[], parts: string[]): void {
  if (parts.length) {
    lines.push(`out.push(${parts.join(' + ')});`);
    parts.length = 0;
  }
}
