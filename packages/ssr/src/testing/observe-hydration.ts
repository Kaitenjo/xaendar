import { _CLIENT_ATTRIBUTE, _CREATED_ATTRIBUTE, _HYDRATE_ATTRIBUTE, _SCOPE_ATTRIBUTE, _SERVER_INPUTS_ATTRIBUTE, _SERVER_STYLE_ATTRIBUTE, _SSR_MARKERS } from '@xaendar/core';
import { membersOf } from '@xaendar/internals/dom';
import type { HydrationMismatch } from '../types/hydration-mismatch.type';
import type { HydrationReport } from '../types/hydration-report.type';
import { collectMicrotaskErrors, collectWarnings } from './global-collectors';
import { isMarker } from './render-fixture';

/**
 * The start of the warnings of the hydration of `@xaendar/core`, written when the browser renders other nodes than the
 * server (`ClaimNodes`).
 */
const WARNING_PREFIX = 'Xaendar: the server rendered';

/**
 * The attributes the server writes for the browser, which removes them as it hydrates.
 */
const SERVER_ATTRIBUTES: ReadonlySet<string> = new Set([_SERVER_INPUTS_ATTRIBUTE, _SERVER_STYLE_ATTRIBUTE, _HYDRATE_ATTRIBUTE, _CLIENT_ATTRIBUTE, _CREATED_ATTRIBUTE, _SCOPE_ATTRIBUTE]);

/**
 * The markers of the blocks replacing by design the `@placeholder` the server rendered with what only the browser
 * renders: `@client` as it hydrates, `@defer` once a trigger fires.
 */
const SWAPPING_BLOCKS: readonly string[] = [_SSR_MARKERS.client, _SSR_MARKERS.defer];

/**
 * The blocks of the server replacing their `@placeholder` (see {@link SWAPPING_BLOCKS}), found in the trees observed
 * at the start: the nodes the server rendered in them, and each block by the marker opening it, with the node holding
 * it, the marker closing it, before which the browser inserts its parts, `null` for the last block of its parent,
 * which has none and appends them, and the nodes of its `@placeholder`, which the block removes when it swaps it: the
 * ones the server rendered between its markers, the markers left out, but for the marker closing each block it holds
 * replacing its own `@placeholder`, whose nodes are left to that block, unless that block is the last of the parent:
 * without a closing marker, its nodes stay in the outer `@placeholder`. A nested `@client` removes its `@placeholder`
 * as it hydrates, while the `@placeholder` holding it stays until its own block swaps it, removing that marker.
 */
interface SwappingBlocks {
  readonly nodes: Set<Node>;
  readonly blocks: Map<Comment, { readonly parent: Node, readonly end: Node | null, readonly placeholder: readonly Node[] }>;
}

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
 * empty), are left out: they are what any hydration does. So is the `@placeholder` of a `@client`, or of a `@defer`
 * whose trigger fires, replaced by the nodes the block inserts before the marker closing it, or at the end of its
 * parent for the last one: what is written in an adopted `@placeholder` before it goes is still compared, as what the
 * browser writes and creates in one still there once the hydration is over (a trigger that did not fire), and the
 * warnings tell the one the browser renders other than the server. The inline style the server moved into a rule of its
 * `<style data-xd-style>` is compared as any attribute, its value on the server being the declarations of the rule:
 * only the browser writing them back in the element is left out. Each tree is observed with the shadow roots it holds,
 * at any depth, attached when it starts: insert the HTML with `loadServerHtml` first.
 *
 * Observations overlapping (fixtures hydrated with `Promise.all`) each collect every warning and error written while
 * they observe, the ones of the others too, nothing telling which hydration wrote it: an error thrown in a microtask
 * goes to the observations running when the microtask was queued, the ones still running when it is thrown, and is
 * thrown, as it would have been, once none of them is.
 * `console.warn` and `queueMicrotask` are put back once the last one stops, whatever the order they stop in, unless the
 * test replaced them meanwhile (a spy), which is left as it is.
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
  const blocks: SwappingBlocks = { nodes: new Set(), blocks: new Map() };
  for (let i = 0; i < roots.length; i++) {
    observeTree(observer, roots[i], attributes, styled, blocks);
  }

  const warnings = new Array<string>();
  const stopWarnings = collectWarnings(args => {
    if (typeof args[0] === 'string' && args[0].startsWith(WARNING_PREFIX)) {
      warnings.push(args[0]);
    }
  });
  const errors = new Array<unknown>();
  const stopErrors = collectMicrotaskErrors(error => errors.push(error));
  const onError = (event: ErrorEvent) => {
    errors.push(event.error);
    event.preventDefault();
  };
  window.addEventListener('error', onError);

  let report: HydrationReport | undefined;
  return () => {
    if (!report) {
      records.push(...observer.takeRecords());
      observer.disconnect();
      stopWarnings();
      stopErrors();
      window.removeEventListener('error', onError);
      readServerStyles(attributes, styled);
      report = { mismatches: [...warnings.map(message => ({ kind: 'warning', message }) as const), ...findMismatches(records, attributes, blocks)], errors };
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
 * @param blocks - Receives the blocks replacing their `@placeholder`.
 */
function observeTree(observer: MutationObserver, root: Node, attributes: Map<Element, Map<string, string>>, styled: Map<Element, HTMLStyleElement | null>, blocks: SwappingBlocks): void {
  observer.observe(root, OBSERVED);
  findSwappingBlocks(root, blocks);
  const elements = Array.from(membersOf(root as Node & ParentNode).querySelectorAll('*'));
  if (root instanceof Element) {
    elements.unshift(root);
  }

  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    const members = membersOf(element);
    attributes.set(element, new Map(Array.from(members.attributes, ({ name, value }) => [name, value])));
    // The `<style>` holds the attribute too
    if (members.hasAttribute(_SERVER_STYLE_ATTRIBUTE) && members.localName !== 'style') {
      styled.set(element, findServerStyle(element));
    }

    if (members.shadowRoot) {
      observeTree(observer, members.shadowRoot, attributes, styled, blocks);
    }
  }
}

/**
 * Finds the blocks of a tree replacing their `@placeholder` (see {@link SWAPPING_BLOCKS}), the shadow roots it holds
 * left out: each one from the marker opening it to the one closing it, skipping the blocks of the same kind it holds,
 * as the hydration does (`ClaimNodes` of `@xaendar/core`), or to the end of its parent for the last one.
 *
 * @param root - The root of the tree.
 * @param blocks - Receives the blocks.
 */
function findSwappingBlocks(root: Node, blocks: SwappingBlocks): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  for (let open = walker.nextNode(); open; open = walker.nextNode()) {
    const kind = (open as Comment).data;
    if (!SWAPPING_BLOCKS.includes(kind)) {
      continue;
    }

    let end: Node | null = null;
    // The blocks of the same kind it holds, which its closing marker ends, and the swapping ones, of either kind
    let depth = 0;
    let nested = 0;
    const placeholder = new Array<Node>();
    // The nodes of the swapping blocks it holds, its own if the last of them, which has no closing marker, never closes
    let unclosed = new Array<Node>();
    for (let node = open.nextSibling; node; node = membersOf(node).nextSibling) {
      const data = node.nodeType === Node.COMMENT_NODE ? (node as Comment).data : null;
      if (data === `/${kind}` && !depth--) {
        end = node;
        break;
      }

      if (data === kind) {
        depth++;
      }

      blocks.nodes.add(node);
      if (data !== null && SWAPPING_BLOCKS.includes(data)) {
        nested++;
      } else if (data !== null && data[0] === '/' && SWAPPING_BLOCKS.includes(data.slice(1))) {
        // Stays until the scope of this block is cleared, whatever the nested block swapped
        if (!--nested) {
          placeholder.push(node);
          unclosed = [];
        }
      } else if (data === null || !isMarker(data)) {
        (nested ? unclosed : placeholder).push(node);
      }
    }

    if (nested) {
      // The last block it holds has no closing marker: its nodes tell that the placeholder is still there
      placeholder.push(...unclosed);
    }

    blocks.blocks.set(open as Comment, { parent: open.parentNode!, end, placeholder });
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
  const members = membersOf(element);
  const root = members.getRootNode();
  const inShadowRoot = root instanceof ShadowRoot;
  let node = inShadowRoot ? root.firstElementChild : members.previousElementSibling;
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
 * Tells whether what is written in a node, or the node itself, is still rendered once the hydration is over: a node
 * connected, or inside a node the server rendered in a block replacing its `@placeholder`, which the browser adopted
 * and removed then, through the shadow roots.
 *
 * @param node - The node.
 * @param blockNodes - The nodes the server rendered in the blocks replacing their `@placeholder`.
 * @returns `true` when the node is connected, or inside a node of such a block.
 */
function isRendered(node: Node, blockNodes: ReadonlySet<Node>): boolean {
  if (membersOf(node).isConnected) {
    return true;
  }

  for (let current: Node | null = node; current; current = membersOf(current).parentNode ?? (current instanceof ShadowRoot ? current.host : null)) {
    if (blockNodes.has(current)) {
      return true;
    }
  }

  return false;
}

/**
 * Finds the nodes the blocks replacing their `@placeholder` inserted in its place once the hydration is over: the ones
 * right before the marker closing a block, or at the end of the parent of the last one, inserted after the record
 * removing the last node of its `@placeholder` (the marker opening it for a `@placeholder` the server rendered with
 * none). A block is swapped only once its `@placeholder` is gone: the hydration removed the marker opening it and every
 * node of its `@placeholder`, none back in its parent at the stop. One still there (a `@defer` whose trigger did not
 * fire) has no parts, so that a node the browser created in it, inserted after the marker went, is still reported. The
 * records tell neither where a node was inserted (happy-dom gives no siblings) nor by what: a node inserted earlier
 * there (a text the server rendered empty) is told apart by the order of the records, which is the one of the
 * mutations in a tree.
 *
 * @param records - The mutations.
 * @param blocks - The blocks replacing their `@placeholder`.
 * @returns The nodes the blocks inserted, the ones of their parts and of the blocks these hold.
 */
function findBlockParts(records: readonly MutationRecord[], blocks: SwappingBlocks): Set<Node> {
  // The index of the last record inserting each node, and of the last one removing it
  const inserted = new Map<Node, number>();
  const removed = new Map<Node, number>();
  for (let i = 0; i < records.length; i++) {
    const { type, addedNodes, removedNodes } = records[i];
    if (type === 'childList') {
      addedNodes.forEach(node => inserted.set(node, i));
      removedNodes.forEach(node => removed.set(node, i));
    }
  }

  const parts = new Set<Node>();
  for (const [open, { parent, end, placeholder }] of blocks.blocks) {
    let removal = removed.get(open);
    // Not adopted, or its end removed: the warnings tell it
    if (removal === undefined || end && end.parentNode !== parent) {
      continue;
    }

    // Its `@placeholder` still there: what was inserted is compared. A node no longer in its parent was recorded removed
    if (placeholder.some(node => membersOf(node).parentNode === parent)) {
      continue;
    }

    for (let i = 0; i < placeholder.length; i++) {
      removal = Math.max(removal, removed.get(placeholder[i])!);
    }

    for (let node = end ? end.previousSibling : membersOf(parent).lastChild; node && (inserted.get(node) ?? -1) > removal; node = membersOf(node).previousSibling) {
      parts.add(node);
    }
  }

  return parts;
}

/**
 * Tells whether a node is one the browser inserted, or inside one: what is written there is part of its creation.
 *
 * @param node - The node.
 * @param added - The nodes the browser inserted.
 * @returns `true` when the node or one of its parents was inserted.
 */
function isInAdded(node: Node, added: ReadonlySet<Node>): boolean {
  for (let current: Node | null = node; current; current = membersOf(current).parentNode) {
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
 * removed in the order they were (in each tree observed: happy-dom gives the records tree by tree), then the texts and
 * the attributes whose value differs from the one of the server once the hydration is over, in the order they were
 * first written. The nodes a block replacing its `@placeholder` removes and inserts in its place are left out.
 *
 * @param records - The mutations.
 * @param server - The attributes of the server of each element observed, by name.
 * @param blocks - The blocks replacing their `@placeholder`.
 * @returns The differences.
 */
function findMismatches(records: readonly MutationRecord[], server: ReadonlyMap<Element, ReadonlyMap<string, string>>, blocks: SwappingBlocks): HydrationMismatch[] {
  const added = new Set<Node>();
  for (let i = 0; i < records.length; i++) {
    const { type, addedNodes } = records[i];
    if (type === 'childList') {
      addedNodes.forEach(node => added.add(node));
    }
  }

  const swapped = findBlockParts(records, blocks);

  const blockNodes = blocks.nodes;

  const nodes = new Array<HydrationMismatch>();
  // The value of the server of each text written, the first old value recorded, and the names of the attributes written
  const texts = new Map<CharacterData, string>();
  const attributes = new Map<Element, Set<string>>();
  // happy-dom records what is written in a `<form>` on another object than the one it gives to the page: they share their attributes
  const elements = new Map(Array.from(server.keys(), element => [membersOf(element).attributes, element]));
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
      const element = elements.get(membersOf(target as Element).attributes);
      // Not one of the server: a `<form>` the browser created, its insertion recorded with the other object
      if (!element || SERVER_ATTRIBUTES.has(name)) {
        continue;
      }

      let written = attributes.get(element);
      if (!written) {
        attributes.set(element, written = new Set());
      }

      written.add(name);
    } else {
      record.addedNodes.forEach(node => {
        // An interpolation the server rendered empty has no node in the HTML; one created and removed since changes nothing
        if (!swapped.has(node) && isRendered(node, blockNodes) && (node.nodeType !== Node.TEXT_NODE || (node as Text).data !== '')) {
          nodes.push({ kind: 'created', node, parent: target });
        }
      });
      record.removedNodes.forEach(node => {
        if (!added.has(node) && !blockNodes.has(node) && !isServerNode(node, record)) {
          nodes.push({ kind: 'removed', node, parent: target });
        }
      });
    }
  }

  // A node removed since is told by its removal, but a node of an adopted `@placeholder`
  for (const [node, server] of texts) {
    if (isRendered(node, blockNodes) && node.data !== server) {
      nodes.push({ kind: 'text', node, server, browser: node.data });
    }
  }

  // The inline style the hydration writes back from the rule of the server is serialized by the browser
  const scratch = document.createElement('div');
  for (const [element, written] of attributes) {
    for (const name of written) {
      const value = server.get(element)!.get(name) ?? null;
      const browser = membersOf(element).getAttribute(name);
      if (isRendered(element, blockNodes) && (name === 'style' ? !isSameStyle(value, browser, scratch) : browser !== value)) {
        nodes.push({ kind: 'attribute', element, name, server: value, browser });
      }
    }
  }

  return nodes;
}
