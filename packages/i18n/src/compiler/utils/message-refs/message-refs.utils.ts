import { ASTNodeType, collectReads, getTemplateSpan, IDENTIFIER, walkTemplate, type ASTNode, type ExtensionRegistry, type Span } from '@xaendar/compiler/extension';
import type { MessageSite } from '../../types/message-site.type';

/**
 * The name the handler of an event is called on (`field` of `field.focus`).
 */
const HANDLER_HEAD = new RegExp(`^\\s*(${IDENTIFIER})`, 'u');

/**
 * Finds what reads the element refs the elements of the messages declare, and gives the function that checks them once the
 * messages are the nodes of a build holding every locale: there each element is a row of a `@for`, whose ref only the element
 * and what it holds can read, while in the template the ref is visible in the whole scope of the message.
 *
 * @param ast - The nodes of the template, the messages as they are written.
 * @param sites - The messages.
 * @param registry - The extensions the template was parsed with.
 * @returns The function checking the template once the messages are rewritten: it throws for a ref read out of its element,
 *   on what reads it.
 */
export function trackMessageRefs(ast: readonly ASTNode[], sites: readonly MessageSite[], registry: ExtensionRegistry): VoidFunction {
  const names = new Set<string>();
  for (let i = 0; i < sites.length; i++) {
    for (const node of sites[i].nodes.values()) {
      if (node.type === ASTNodeType.Element && node.ref) {
        names.add(node.ref.name);
      }
    }
  }

  // Nearly every template
  if (!names.size) {
    return () => undefined;
  }

  const declared = new Set<object>();
  visitRefReads(ast, names, registry, (read, _name, _span, isDeclared) => {
    if (isDeclared) {
      declared.add(read);
    }
  });
  return () => visitRefReads(ast, names, registry, (read, name, span, isDeclared) => {
    if (!isDeclared && declared.has(read)) {
      throw new Error(`The element ref #${name} is declared by an element of a message, which a build holding every locale renders again when the language needs it: only the element and what it holds can read ${name}. Write the element out of the message to read it elsewhere`, { cause: span });
    }
  });
}

/**
 * Visits what reads some names in a template.
 *
 * @param ast - The nodes of the template.
 * @param names - The names.
 * @param registry - The extensions the template was parsed with.
 * @param visit - Called with what reads a name (the identifier, the event whose handler is called on it), the name, where it
 *   is and whether a scope of the template declares the name there.
 */
function visitRefReads(ast: readonly ASTNode[], names: ReadonlySet<string>, registry: ExtensionRegistry, visit: (read: object, name: string, span: Span | undefined, isDeclared: boolean) => void): void {
  walkTemplate(ast, [], {
    expression: (expression, variables) => {
      const reads = collectReads(expression);
      for (let i = 0; i < reads.length; i++) {
        const { text } = reads[i];
        if (names.has(text)) {
          visit(reads[i], text, getTemplateSpan(reads[i]), variables.has(text));
        }
      }
    },
    event: (event, _owner, variables) => {
      const name = HANDLER_HEAD.exec(event.handler)?.[1];
      if (name !== undefined && names.has(name)) {
        visit(event, name, event.handlerSpan, variables.has(name));
      }
    }
  }, false, registry);
}
