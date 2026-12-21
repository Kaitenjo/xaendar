import { _eventContractOf } from '../utils/event-contract/event-contract.util';

/**
 * HTML rendered on the server, parsed and adopted by the document of the test, not inserted yet.
 */
export type ServerNodes = {
  /**
   * The element of the root of the page, the first element that is neither a `<style>` nor a `<script>`.
   */
  readonly root: Element;
  /**
   * The nodes to insert, in the order to insert them: the scripts first (the transfer state, which the components read
   * from the document as they hydrate), then the others in the order of the HTML.
   */
  readonly nodes: readonly Node[];
  /**
   * The HTML parsed: the one given, without the script of the event contract.
   */
  readonly html: string;
};

/**
 * The second window of an emulated DOM (happy-dom), whose parser constructs none of the custom elements the window of
 * the test defines: one opened at the first parse, kept.
 */
let parser: Window | undefined;

/**
 * Parses HTML rendered on the server without upgrading its custom elements, so that each one is constructed only once
 * inserted into the document of the test, its attributes and its shadow root already there, as a browser parsing the
 * page constructs it once the bundles define its class: with `Document.parseHTMLUnsafe` where it exists (a browser,
 * which attaches the declarative shadow roots itself), else in a second window of the emulated DOM (`window.open()`),
 * whose declarative shadow roots are attached here: happy-dom constructs the custom elements its window defines as it
 * parses, even in a `<template>` or with `DOMParser`, before their attributes and their shadow root, and builds no
 * declarative shadow root. The scripts it parses never run, even once inserted.
 *
 * @param html - The HTML.
 * @returns The nodes parsed, in the order of the HTML, owned by another document.
 */
function parse(html: string): Node[] {
  const { parseHTMLUnsafe } = Document as unknown as { parseHTMLUnsafe?: (html: string) => Document };
  if (parseHTMLUnsafe) {
    const parsed = parseHTMLUnsafe.call(Document, html);
    // The parser puts what comes before the first element of the body (the `<style>` of the root) into the head
    return [...Array.from(parsed.head.childNodes), ...Array.from(parsed.body.childNodes)];
  }

  parser ??= window.open('', '_blank')!;
  const container = parser.document.createElement('div');
  container.innerHTML = html;
  attachDeclarativeShadowRoots(container);
  return Array.from(container.childNodes);
}

/**
 * Attaches the declarative shadow roots of a tree (`<template shadowrootmode>`) to their hosts, with the options their
 * attributes give, and the ones of their content, as the parser of a browser does.
 *
 * @param root - The root of the tree.
 */
function attachDeclarativeShadowRoots(root: ParentNode): void {
  const templates = root.querySelectorAll('template[shadowrootmode]');
  for (let i = 0; i < templates.length; i++) {
    const template = templates[i] as HTMLTemplateElement;
    const shadowRoot = template.parentElement!.attachShadow({
      mode: template.getAttribute('shadowrootmode') as ShadowRootMode,
      delegatesFocus: template.hasAttribute('shadowrootdelegatesfocus'),
      clonable: template.hasAttribute('shadowrootclonable'),
      serializable: template.hasAttribute('shadowrootserializable')
    });
    shadowRoot.append(template.content);
    template.remove();
    attachDeclarativeShadowRoots(shadowRoot);
  }
}

/**
 * Tells whether a node is a `<script>` or a `<style>`, the elements a page writes around its root.
 *
 * @param node - The node.
 * @param localName - The name of the element.
 * @returns `true` for an element of that name.
 */
function isElement(node: Node, localName: string): boolean {
  return node.nodeType === Node.ELEMENT_NODE && (node as Element).localName === localName;
}

/**
 * Parses HTML rendered on the server without upgrading its custom elements (see {@link parse}), leaves out the script
 * of the event contract, found by its exact text, and adopts the nodes into the document of the test, ready to be
 * inserted.
 *
 * @param html - The HTML, as `renderPage` or `renderToString` writes it.
 * @returns The root, the nodes in the order to insert them and the HTML parsed.
 * @throws When the HTML holds no element other than a `<style>` or a `<script>`.
 */
export function prepareServerHtml(html: string): ServerNodes {
  const contract = _eventContractOf(html);
  const parsed = contract === undefined ? html : html.replace(contract, () => '');
  const nodes = parse(parsed).map(node => document.adoptNode(node));
  const root = nodes.find(node => node.nodeType === Node.ELEMENT_NODE && !isElement(node, 'style') && !isElement(node, 'script')) as Element | undefined;
  if (!root) {
    throw new Error('The HTML holds no element to hydrate: give the HTML renderPage or renderToString wrote');
  }

  return { root, nodes: [...nodes.filter(node => isElement(node, 'script')), ...nodes.filter(node => !isElement(node, 'script'))], html: parsed };
}

/**
 * Puts HTML rendered on the server into the document of a test as a browser loading the page does: its declarative
 * shadow roots attached to their hosts (happy-dom does not build them), its custom elements constructed only once
 * inserted, their attributes and their shadow root already there, so that the components defined hydrate at once, and
 * the others once their class is defined. The scripts of the transfer state are inserted first, which the components
 * read as they hydrate; the script of the event contract is left out: no event is recorded before the hydration.
 *
 * Remove what it inserted once the test is over: `hydrateHtml` does it for you.
 *
 * @example
 * ```ts
 * const root = loadServerHtml(html);
 * const report = observeHydration(root);
 * customElements.define('x-page', PageComponent);
 * expect(report().mismatches).toEqual([]);
 * ```
 *
 * @param html - The HTML, as `renderPage` or `renderToString` writes it.
 * @param target - The node to append the HTML to, `document.body` by default.
 * @returns The element of the root of the page.
 * @throws When the HTML holds no element other than a `<style>` or a `<script>`.
 */
export function loadServerHtml(html: string, target: ParentNode = document.body): Element {
  const { root, nodes } = prepareServerHtml(html);
  target.append(...nodes);
  return root;
}
