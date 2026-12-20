import { _CLIENT_ATTRIBUTE, _HYDRATE_ATTRIBUTE, _SCOPE_ATTRIBUTE, _SERVER_INPUTS_ATTRIBUTE, _SERVER_STYLE_ATTRIBUTE } from '@xaendar/core';
import type { HydrationMismatch } from '../types/hydration-mismatch.type';
import type { HydrationReport } from '../types/hydration-report.type';
import { isMarker } from './render-fixture';

/**
 * The start of the warnings of the hydration of `@xaendar/core`, written when the browser renders other nodes than the
 * server (`ClaimNodes`).
 */
const WARNING_PREFIX = 'Xaendar: the server rendered';

/**
 * The attributes the server writes for the browser, which removes them as it hydrates.
 */
const SERVER_ATTRIBUTES: ReadonlySet<string> = new Set([_SERVER_INPUTS_ATTRIBUTE, _SERVER_STYLE_ATTRIBUTE, _HYDRATE_ATTRIBUTE, _CLIENT_ATTRIBUTE, _SCOPE_ATTRIBUTE]);

/**
 * What a tree is observed for: every node inserted or removed, attribute and text written, with the values before.
 */
const OBSERVED: MutationObserverInit = { childList: true, subtree: true, attributes: true, characterData: true, characterDataOldValue: true };

/**
 * Observes trees of HTML rendered on the server while their components hydrate, until the function it returns is
 * called, which stops observing and gives what the hydration did other than adopting the HTML (see `HydrationReport`):
 *
 * - the warnings of the hydration written with `console.warn` (`Xaendar: the server rendered …`), still written;
 * - the texts and the attributes the browser wrote, since their values differ, which no warning tells;
 * - the nodes it created or removed;
 * - the errors reported meanwhile (`reportError`, an error thrown in a microtask or the `error` event of `window`), which
 *   no longer reach the console nor the test runner.
 *
 * The comments marking the dynamic parts, the `<style>` elements of the server at the start of the shadow roots and the
 * attributes `data-xd-*` the browser removes, and the empty texts it creates (an interpolation the server rendered
 * empty), are left out: they are what any hydration does. The inline style the server moved into a rule of its
 * `<style data-xd-style>` is compared as any attribute, its value on the server being the declarations of the rule:
 * only the browser writing them back in the element is left out. Each tree is observed with the shadow roots it holds,
 * at any depth, attached when it starts: insert the HTML with `loadServerHtml` first.
 *
 * @example
 * ```ts
 * const root = loadServerHtml(html);
 * const report = observeHydration(root);
 * customElements.define('x-page', PageComponent);
 * await whenStable();
 * expect(report()).toEqual({ mismatches: [], errors: [] });
 * ```
 *
 * @param roots - The roots of the trees: the elements of the components, or their shadow roots.
 * @returns Stops observing, the first time it is called, and gives the report, the same one at every call.
 */
export function observeHydration(...roots: Node[]): () => HydrationReport {
  const records = new Array<MutationRecord>();
  const observer = new MutationObserver(taken => records.push(...taken));
  const attributes = new Map<Element, Map<string, string>>();
  const styled = new Map<Element, HTMLStyleElement | null>();
  for (let i = 0; i < roots.length; i++) {
    observeTree(observer, roots[i], attributes, styled);
  }

  const warnings = new Array<string>();
  const warn = console.warn;
  const capturingWarn = function (this: Console, ...args: unknown[]): void {
    if (typeof args[0] === 'string' && args[0].startsWith(WARNING_PREFIX)) {
      warnings.push(args[0]);
    }

    warn.apply(this, args);
  };
  console.warn = capturingWarn;

  const errors = new Array<unknown>();
  let stopped = false;
  const queue = globalThis.queueMicrotask;
  // An error a microtask queued meanwhile throws once the observation stopped is thrown, as it would have been
  const capturingQueue = (callback: VoidFunction) => queue(() => {
    try {
      callback();
    } catch (error) {
      if (stopped) {
        throw error;
      }

      errors.push(error);
    }
  });
  globalThis.queueMicrotask = capturingQueue;
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener('error', onError);

  let report: HydrationReport | undefined;
  return () => {
    if (!report) {
      stopped = true;
      records.push(...observer.takeRecords());
      observer.disconnect();
      // Replaced meanwhile (a spy of the test), the function is left as it is
      if (console.warn === capturingWarn) {
        console.warn = warn;
      }

      if (globalThis.queueMicrotask === capturingQueue) {
        globalThis.queueMicrotask = queue;
      }

      window.removeEventListener('error', onError);
      readServerStyles(attributes, styled);
      report = { mismatches: [...warnings.map(message => ({ kind: 'warning', message }) as const), ...findMismatches(records, attributes)], errors };
    }

    return report;
  };
}

/**
 * Observes a tree, and the shadow roots attached to its elements, at any depth, keeping the attributes of its elements:
 * the values of the server, which the records do not always hold (happy-dom gives `null` as the old value of an empty
 * attribute removed). The elements whose inline style the server moved into a rule (`data-xd-style`) are kept with
 * the `<style>` holding it, which the hydration removes from a shadow root.
 *
 * @param observer - The observer.
 * @param root - The root of the tree.
 * @param attributes - Receives the attributes of each element, by name.
 * @param styled - Receives the elements whose inline style the server moved, with the `<style>` holding their rule,
 *   `null` when it is not found yet.
 */
function observeTree(observer: MutationObserver, root: Node, attributes: Map<Element, Map<string, string>>, styled: Map<Element, HTMLStyleElement | null>): void {
  observer.observe(root, OBSERVED);
  const elements = root.nodeType === Node.ELEMENT_NODE ? [root as Element, ...Array.from((root as Element).querySelectorAll('*'))] : Array.from((root as ParentNode).querySelectorAll('*'));
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    attributes.set(element, new Map(Array.from(element.attributes, ({ name, value }) => [name, value])));
    // The `<style>` holds the attribute too
    if (element.hasAttribute(_SERVER_STYLE_ATTRIBUTE) && element.localName !== 'style') {
      styled.set(element, findServerStyle(element));
    }

    if (element.shadowRoot) {
      observeTree(observer, element.shadowRoot, attributes, styled);
    }
  }
}

/**
 * Finds the `<style>` of the server holding the rule of an element, as the hydration does (`adoptServerStyles` of
 * `@xaendar/core`): among the first children of its shadow root, or the element right before it, for the root of a page.
 *
 * @param element - The element.
 * @returns The `<style>`, `null` when there is none.
 */
function findServerStyle(element: Element): HTMLStyleElement | null {
  const root = element.getRootNode();
  const inShadowRoot = root instanceof ShadowRoot;
  let node = inShadowRoot ? root.firstElementChild : element.previousElementSibling;
  while (node?.localName === 'style') {
    if (node.hasAttribute(_SERVER_STYLE_ATTRIBUTE)) {
      return node as HTMLStyleElement;
    }

    node = inShadowRoot ? node.nextElementSibling : null;
  }

  return null;
}

/**
 * Gives the elements whose inline style the server moved into a rule the value of the server of their `style`: the
 * declarations of the rule, the ones the hydration writes back into the element. The text of each `<style>` is parsed
 * into a stylesheet of its own: one removed from the document has no `sheet`.
 *
 * @param attributes - The attributes of the server of each element observed, by name, receiving the `style`.
 * @param styled - The elements whose inline style the server moved, with the `<style>` holding their rule.
 */
function readServerStyles(attributes: ReadonlyMap<Element, Map<string, string>>, styled: ReadonlyMap<Element, HTMLStyleElement | null>): void {
  const sheets = new Map<HTMLStyleElement, CSSStyleSheet>();
  for (const [element, found] of styled) {
    // The root of a page, observed before it is inserted after its `<style>`
    const style = found ?? findServerStyle(element);
    if (!style) {
      continue;
    }

    let sheet = sheets.get(style);
    if (!sheet) {
      sheets.set(style, sheet = new CSSStyleSheet());
      sheet.replaceSync(style.textContent!);
    }

    const server = attributes.get(element)!;
    const rule = sheet.cssRules[Number(server.get(_SERVER_STYLE_ATTRIBUTE))] as CSSStyleRule | undefined;
    if (rule?.style.length) {
      server.set('style', rule.style.cssText);
    }
  }
}

/**
 * Tells whether two inline styles hold the same declarations, as the browser serializes them: an empty one and none
 * are the same.
 *
 * @param first - The first style, `null` when there is none.
 * @param second - The second style, `null` when there is none.
 * @param scratch - An element whose inline style serializes them.
 * @returns `true` when they hold the same declarations.
 */
function isSameStyle(first: string | null, second: string | null, scratch: HTMLElement): boolean {
  scratch.style.cssText = first ?? '';
  const declarations = scratch.style.cssText;
  scratch.style.cssText = second ?? '';
  return scratch.style.cssText === declarations;
}

/**
 * Tells whether a node is one the browser inserted, or inside one: what is written there is part of its creation.
 *
 * @param node - The node.
 * @param added - The nodes the browser inserted.
 * @returns `true` when the node or one of its parents was inserted.
 */
function isInAdded(node: Node, added: ReadonlySet<Node>): boolean {
  for (let current: Node | null = node; current; current = current.parentNode) {
    if (added.has(current)) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether a node the browser removed is one any hydration removes: a comment marking a dynamic part, or a
 * `<style>` of the server at the start of a shadow root.
 *
 * @param node - The node removed.
 * @param record - The record of its removal.
 * @returns `true` for a node any hydration removes.
 */
function isServerNode(node: Node, record: MutationRecord): boolean {
  if (node.nodeType === Node.COMMENT_NODE) {
    return isMarker((node as Comment).data);
  }

  return (node as Element).localName === 'style' && record.target.nodeType === Node.DOCUMENT_FRAGMENT_NODE && record.previousSibling === null;
}

/**
 * Lists the differences the mutations of a hydration tell (see {@link observeHydration}): the nodes inserted and
 * removed in the order they were (in each tree observed: happy-dom gives the records tree by tree), then the texts and the attributes whose value differs from the one of the server
 * once the hydration is over, in the order they were first written.
 *
 * @param records - The mutations.
 * @param server - The attributes of the server of each element observed, by name.
 * @returns The differences.
 */
function findMismatches(records: readonly MutationRecord[], server: ReadonlyMap<Element, ReadonlyMap<string, string>>): HydrationMismatch[] {
  const added = new Set<Node>();
  for (let i = 0; i < records.length; i++) {
    const { type, addedNodes } = records[i];
    if (type === 'childList') {
      addedNodes.forEach(node => added.add(node));
    }
  }

  const nodes = new Array<HydrationMismatch>();
  // The value of the server of each text written, the first old value recorded, and the names of the attributes written
  const texts = new Map<CharacterData, string>();
  const attributes = new Map<Element, Set<string>>();
  for (let i = 0; i < records.length; i++) {
    const record = records[i];
    const { type, target, oldValue } = record;
    if (isInAdded(target, added)) {
      continue;
    }

    if (type === 'characterData') {
      if (!texts.has(target as CharacterData)) {
        texts.set(target as CharacterData, oldValue!);
      }
    } else if (type === 'attributes') {
      const name = record.attributeName!;
      if (SERVER_ATTRIBUTES.has(name)) {
        continue;
      }

      let written = attributes.get(target as Element);
      if (!written) {
        attributes.set(target as Element, written = new Set());
      }

      written.add(name);
    } else {
      record.addedNodes.forEach(node => {
        // An interpolation the server rendered empty has no node in the HTML; one created and removed since changes nothing
        if (node.isConnected && (node.nodeType !== Node.TEXT_NODE || (node as Text).data !== '')) {
          nodes.push({ kind: 'created', node, parent: target });
        }
      });
      record.removedNodes.forEach(node => {
        if (!added.has(node) && !isServerNode(node, record)) {
          nodes.push({ kind: 'removed', node, parent: target });
        }
      });
    }
  }

  // A node removed since is told by its removal
  for (const [node, server] of texts) {
    if (node.isConnected && node.data !== server) {
      nodes.push({ kind: 'text', node, server, browser: node.data });
    }
  }

  // The inline style the hydration writes back from the rule of the server is serialized by the browser
  const scratch = document.createElement('div');
  for (const [element, written] of attributes) {
    for (const name of written) {
      const value = server.get(element)!.get(name) ?? null;
      const browser = element.getAttribute(name);
      if (element.isConnected && (name === 'style' ? !isSameStyle(value, browser, scratch) : browser !== value)) {
        nodes.push({ kind: 'attribute', element, name, server: value, browser });
      }
    }
  }

  return nodes;
}
