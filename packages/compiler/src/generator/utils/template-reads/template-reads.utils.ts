import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ASTNode } from '../../../parser/types/ast.type';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import { walkTemplate } from '../../../utils/template-walker/template-walker.utils';
import { readUnicodeEscapes } from '../../../utils/unicode-escapes/unicode-escapes.utils';

/**
 * The names a text of the template holding code can read, e.g. the condition of a `@case` or the handler of an event:
 * the identifiers of JavaScript, non-ASCII letters included (`$event.détail`, `élément`).
 */
const IDENTIFIER_RE = /[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*/gu;

/**
 * Lists the names the content of a block reads, so that the block creates only the variables its content reads: the
 * ones of a `@for` (see `getReadForVariables`), the error of a `@catch` or of an `@error` (see {@link readsName}). A
 * name counts as read when it is read anywhere in the content: in the expressions of the interpolations, the bindings,
 * the events, the directives, the blocks, the `@let`, the `@render`, the templates declared in it and the nested
 * `@for` blocks, their track expressions included, and in the texts the generated code resolves or writes as is: the
 * handlers of the events (`item.set`), the templates the `@render` blocks call and the conditions of the `@case`.
 *
 * The analysis is wider than needed, never narrower: a name the content declares again (a nested `@for`, a `@let`, the
 * parameter of a template) counts as read too, since creating a variable the content does not read only wastes memory,
 * while missing one breaks the content.
 *
 * @param nodes - The content of the block.
 * @param registry - The extensions, which tell what the nodes of an extension read.
 * @returns The names read.
 */
export function collectReadNames(nodes: readonly ASTNode[], registry?: ExtensionRegistry): Set<string> {
  const names = new Set<string>();
  walkTemplate(nodes, [], {
    expression: expression => {
      const reads = collectReads(expression);
      for (let i = 0; i < reads.length; i++) {
        names.add(reads[i].text);
      }
    },
    event: ({ handler }) => addWrittenNames(handler, names),
    render: ({ callee }) => names.add(callee),
    switchCase: ({ condition }) => {
      if (condition?.length) {
        for (let i = 0; i < condition.length; i++) {
          addWrittenNames(condition[i], names);
        }
      }
    }
  }, false, registry);

  return names;
}

/**
 * Tells whether the content of a block reads the name the block gives a value: the error of a `@catch (error)` or of
 * an `@error (error)`, which both generators declare, and write into the scope of the block, only then.
 *
 * N.B. Deliberate, to save memory: an error the content does not read is not kept by the scope of the block for as long
 * as the block is shown. An `Error` holds the stack of the call that threw, which keeps alive what was running, the
 * effect of the binding that failed and the nodes it rendered: more than a kilobyte for each block showing its `@catch`,
 * against the few bytes of the block itself. Do not declare the name of an error its content does not read.
 *
 * @example
 * // @try { <x-chart /> } @catch (error) { <p>Unavailable</p> }
 * readsName(node.catch.children, 'error'); // false
 *
 * @param nodes - The content of the block.
 * @param name - The name the block gives the value, `undefined` when it gives none.
 * @param registry - The extensions, which tell what the nodes of an extension read.
 * @returns `true` when the content reads the name.
 */
export function readsName(nodes: readonly ASTNode[], name: string | undefined, registry?: ExtensionRegistry): name is string {
  return name !== undefined && collectReadNames(nodes, registry).has(name);
}

/**
 * Adds the names a text of the template holding code can read: every identifier written in it, the members and the
 * words of its literals too, since a wider set only creates a variable the content does not read. A name written with
 * a Unicode escape (`\u0069tem.select`) is the name the code reads (`item`).
 *
 * @param text - The text, e.g. the handler of an event or the condition of a `@case`.
 * @param names - The names read, filled with the ones of the text.
 */
function addWrittenNames(text: string, names: Set<string>): void {
  for (const [name] of readUnicodeEscapes(text).matchAll(IDENTIFIER_RE)) {
    names.add(name);
  }
}
