import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { isNotBlank } from '../../../lexer/utils/chars/chars.utils';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { getTemplateSpan } from '../../../parser/utils/template-span/template-span.utils';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import { getChildrenNamespace, getElementNamespace } from '../../../utils/element-namespace/element-namespace.utils';
import type { NestingAncestor } from '../../types/nesting-ancestor.type';
import { getNestedNodes } from '../visit-nodes/visit-nodes.utils';

/**
 * The parts of a table, each one with the elements it stays right inside of: the first one is the one to write it in.
 */
const TABLE_PLACES: ReadonlyMap<string, readonly string[]> = new Map([
  ['caption', ['table']],
  ['colgroup', ['table']],
  ['thead', ['table']],
  ['tbody', ['table']],
  ['tfoot', ['table']],
  ['col', ['colgroup']],
  ['tr', ['tbody', 'thead', 'tfoot']],
  ['td', ['tr']],
  ['th', ['tr']]
]);

/**
 * The elements that hold only the parts of a table, each one with where to write what the browser moves out of it.
 */
const TABLE_PARENTS: ReadonlyMap<string, string> = new Map([
  ['table', 'inside a <td>, or before the <table>'],
  ['thead', 'inside a <th> of a <tr>'],
  ['tbody', 'inside a <td> of a <tr>'],
  ['tfoot', 'inside a <td> of a <tr>'],
  ['tr', 'inside a <td>'],
  ['colgroup', 'outside the <table>: a <colgroup> holds only <col>']
]);

/**
 * The elements that end what the parser looks for among the ancestors of an element, whatever it looks for.
 */
const SCOPE_ENDS: ReadonlySet<string> = new Set(['table', 'caption', 'td', 'th', 'object', 'marquee', 'applet', 'select']);

/**
 * The element the {@link PARAGRAPH_CLOSERS} close.
 */
const PARAGRAPH: ReadonlySet<string> = new Set(['p']);

/**
 * The elements an open `<p>` is not closed through.
 */
const PARAGRAPH_ENDS: ReadonlySet<string> = new Set(['button', ...SCOPE_ENDS]);

/**
 * The elements an open `<li>`, `<dd>` or `<dt>` is not closed through: the blocks of HTML but `<address>`, `<div>`, `<p>`
 * and the ones Firefox alone stops at, `<dialog>` and `<search>`.
 */
const ITEM_ENDS: ReadonlySet<string> = new Set([
  'article', 'aside', 'blockquote', 'button', 'center', 'dd', 'details', 'dir', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'li', 'listing', 'main', 'menu', 'nav', 'ol', 'pre', 'section', 'summary', 'ul',
  ...SCOPE_ENDS
]);

/**
 * The elements whose start tag closes an open `<p>`. `<table>` does in a page with its `<!doctype html>`, as the ones
 * the server writes.
 */
const PARAGRAPH_CLOSERS: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'center', 'dd', 'details', 'dialog', 'dir', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'li', 'listing', 'main', 'menu', 'nav', 'ol', 'p', 'plaintext', 'pre', 'search', 'section',
  'summary', 'table', 'ul', 'xmp'
]);

/**
 * The elements whose start tag closes another one open at any depth: the ones it closes, the ones it is not looked for
 * through, and what to write.
 */
const CLOSERS: ReadonlyMap<string, { closes: ReadonlySet<string>, ends: ReadonlySet<string>, fix: string }> = new Map([
  ...['a', 'button', 'nobr', 'select'].map(tag => [tag, { closes: new Set([tag]), ends: SCOPE_ENDS, fix: 'Write one after the other' }] as const),
  ['input', { closes: new Set(['select']), ends: SCOPE_ENDS, fix: 'Write it beside the <select>' }],
  ['li', { closes: new Set(['li']), ends: ITEM_ENDS, fix: 'Write it inside a <ul> or an <ol> of its own' }],
  ...['dd', 'dt'].map(tag => [tag, { closes: new Set(['dd', 'dt']), ends: ITEM_ENDS, fix: 'Write it inside a <dl> of its own' }] as const)
]);

/**
 * The parts of a `<select>` and of a `<ruby>`, each one with the element it is a part of: anywhere in it, their start tag
 * closes the one of {@link IMPLIED_ENDS} it is right inside of, but an `<option>` in an `<optgroup>`.
 */
const PARTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ...['option', 'optgroup', 'hr'].map(tag => [tag, new Set(['select'])] as const),
  ...['rt', 'rp'].map(tag => [tag, new Set(['ruby'])] as const)
]);

/**
 * The elements whose end tag HTML lets leave out, which the {@link PARTS} close.
 */
const IMPLIED_ENDS: ReadonlySet<string> = new Set(['dd', 'dt', 'li', 'optgroup', 'option', 'p', 'rp', 'rt']);

/**
 * The name of a heading.
 */
const HEADING = /^h[1-6]$/;

/**
 * Checks that the browser keeps the elements of a template where they are written. What the server renders is HTML the
 * parser of the browser reads, and the parser moves or closes what HTML does not allow (a `<tr>` right inside a `<table>`
 * gets a `<tbody>`, a `<div>` closes the `<p>` it is in): the component would hydrate against other nodes, and render
 * that part again, losing what the user typed there. An application rendered only in the browser creates its nodes one
 * by one, where nothing is moved: it is not checked.
 *
 * It is a check of the whole template, not of the state of the nodes: only here the ancestors of an element are known
 * through the blocks and the components. The content given to a component is checked as the one of any element, since the
 * server writes it between its tags, also when only the browser renders the component. Not checked: what the server does
 * not write (the content of a `@client` and of a `@defer`) and where a `<template>`, a `@render`, an SVG or a MathML
 * element place their content.
 *
 * The tables above are what the parsers of Chromium, Firefox and WebKit do, and what one of them does (a `<form>` right
 * inside a table, moved by Firefox). Left out: a part of a table after other elements
 * at the top of a template. Of the elements nested in one another that close the same one, only the outermost is
 * reported: the browser has closed by then what the others would close.
 *
 * @example
 * checkNesting(parseTemplate('<table><tr></tr></table>'));          // [Error: <tr> cannot be written right inside <table>…]
 * checkNesting(parseTemplate('<p>@if (a) { <div></div> }</p>'));    // [Error: <div> cannot be written inside <p>…]
 * checkNesting(parseTemplate('<p>@client { <div></div> }</p>'));    // []
 *
 * @param nodes - The nodes of the template.
 * @param registry - The extensions, which tell what the nodes of an extension hold.
 * @returns The errors, each one carrying the span of the name of the element, of the text or of the expression as its cause.
 */
export function checkNesting(nodes: readonly ASTNode[], registry?: ExtensionRegistry): Error[] {
  const errors = new Array<Error>();

  /**
   * Checks some nodes and the ones they hold.
   *
   * @param children - The nodes.
   * @param parent - The element they are in, `undefined` when their place is not known.
   * @param namespace - The namespace the elements are created in.
   */
  const check = (children: readonly ASTNode[], parent: NestingAncestor | undefined, namespace: ElementNamespace): void => {
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      switch (node.type) {
        case ASTNodeType.Element: {
          const message = namespace === 'html' ? describeMisplacedElement(node, parent) : undefined;
          if (message) {
            errors.push(new Error(message, { cause: node.nameSpan }));
          }

          // What the browser closed is no longer open in the element it moved, nor is what encloses an SVG in its HTML
          const enclosing = message || namespace !== 'html' ? undefined : parent;
          check(node.children, node.tagName === 'template' ? undefined : { tagName: node.tagName, parent: enclosing }, getChildrenNamespace(node.tagName, getElementNamespace(node.tagName, namespace), node.attributes));
          break;
        }

        case ASTNodeType.Text:
        case ASTNodeType.Interpolation: {
          const place = parent && TABLE_PARENTS.get(parent.tagName);
          if (place && (node.type === ASTNodeType.Interpolation || isNotBlank(node.value))) {
            errors.push(new Error(`A text cannot be written right inside <${parent.tagName}>: the browser moves it out of the table. Write it ${place}`, { cause: node.type === ASTNodeType.Text ? node.span : getTemplateSpan(node.expression) }));
          }
          break;
        }

        case ASTNodeType.Template:
          check(node.children, undefined, namespace);
          break;

        case ASTNodeType.Client:
        case ASTNodeType.Defer:
          if (node.placeholder) {
            check(node.placeholder.children, parent, namespace);
          }
          break;

        default: {
          const nested = getNestedNodes(node, registry);
          for (let j = 0; nested && j < nested.length; j++) {
            check(nested[j], parent, namespace);
          }
        }
      }
    }
  };
  check(nodes, undefined, 'html');

  return errors;
}

/**
 * Describes why the browser does not keep an HTML element where it is written, and where to write it.
 *
 * @param element - The element.
 * @param parent - The element it is in, `undefined` when its place is not known.
 * @returns The message, `undefined` when the browser keeps it there.
 */
function describeMisplacedElement(element: ElementNode, parent: NestingAncestor | undefined): string | undefined {
  if (!parent) {
    return undefined;
  }

  const { tagName } = element;
  const holder = parent.tagName;
  const places = TABLE_PLACES.get(tagName);
  if (places) {
    return places.includes(holder) ? undefined : `<${tagName}> cannot be written right inside <${holder}>: the browser ${TABLE_PARENTS.has(holder) ? 'moves it' : 'does not keep it there'}. Write it inside a <${places[0]}>`;
  }

  const place = TABLE_PARENTS.get(holder);
  if (place) {
    return staysInTable(element, holder) ? undefined : `<${tagName}> cannot be written right inside <${holder}>: the browser moves it out of the table. Write it ${place}`;
  }

  if (PARAGRAPH_CLOSERS.has(tagName) && findOpen(parent, PARAGRAPH, PARAGRAPH_ENDS)) {
    return describeClosed(tagName, 'p', 'Write a <div> in place of the <p>');
  }

  const closer = CLOSERS.get(tagName);
  const closed = closer && findOpen(parent, closer.closes, closer.ends);
  if (closed) {
    return describeClosed(tagName, closed, closer.fix);
  }

  const whole = PARTS.get(tagName);
  const closesHolder = (HEADING.test(tagName) && HEADING.test(holder))
    // An <option> is closed out of a <select> too, as in a <datalist>
    || (holder === 'option' && (tagName === 'option' || tagName === 'optgroup'))
    || (whole && IMPLIED_ENDS.has(holder) && !(tagName === 'option' && holder === 'optgroup') && findOpen(parent, whole, SCOPE_ENDS));
  return closesHolder ? describeClosed(tagName, holder, 'Write one after the other') : undefined;
}

/**
 * Tells whether the browser keeps in a part of a table an element that is no part of one: a `<template>`, and but in a
 * `<colgroup>` a hidden `<input>`. It keeps `<script>` and `<style>` too, which the parser of the templates refuses.
 *
 * @param element - The element.
 * @param holder - The part of the table it is right inside of.
 * @returns `true` when it stays there.
 */
function staysInTable({ tagName, attributes }: ElementNode, holder: string): boolean {
  return tagName === 'template' || (tagName === 'input' && holder !== 'colgroup' && attributes.some(({ name, value }) => name === 'type' && typeof value === 'string' && value.toLowerCase() === 'hidden'));
}

/**
 * Finds the nearest element, among some, open where an element is written.
 *
 * @param parent - The element it is in.
 * @param names - The names of the elements looked for.
 * @param ends - The names of the elements the search does not go through.
 * @returns The name of the element found, `undefined` when none is open.
 */
function findOpen(parent: NestingAncestor, names: ReadonlySet<string>, ends: ReadonlySet<string>): string | undefined {
  for (let ancestor: NestingAncestor | undefined = parent; ancestor; ancestor = ancestor.parent) {
    if (names.has(ancestor.tagName)) {
      return ancestor.tagName;
    }

    if (ends.has(ancestor.tagName)) {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Describes an element whose start tag closes an element it is written in.
 *
 * @param tagName - The name of the element.
 * @param closed - The name of the one it closes.
 * @param fix - What to write.
 * @returns The message.
 */
function describeClosed(tagName: string, closed: string, fix: string): string {
  return `<${tagName}> cannot be written inside <${closed}>: the browser closes the <${closed}> before it. ${fix}`;
}
