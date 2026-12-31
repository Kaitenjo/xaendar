import { membersOf } from '@xaendar/internals/dom';
import type { _ResourceEntry } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { _RESOURCE_STATE_KEY, _SERVER_STYLE_ATTRIBUTE, _STREAM_EVENT, _STREAM_PART_ATTRIBUTE } from '../../costants';
import type { StreamPart } from '../../types/stream-part.type';
import type { _StreamSwap } from '../../types/stream-swap.type';
import { blockAnchor, blockParent } from '../context/context.util';
import { adoptServerStyles } from '../server-styles/server-styles.util';
import { _readPageTransferEntries } from '../transfer-state/transfer-state.util';

/**
 * The part each `@await` hydrated while the server still loads it waits for, by the node telling where the block renders
 * (its anchor, or its parent). The entry goes once the block shows anything but its `@loading`.
 */
const awaitedParts = /* @__PURE__ */ new WeakMap<Node, string>();

/**
 * The entries of the transfer state the resources hydrated wait for: empty but while a streamed page is read.
 */
let waits: Array<{ readonly key: string, readonly settle: (entry: _ResourceEntry | undefined) => void }> = [];

/**
 * Waits for the value of a resource the server still loads, which a later part of the page holds (see `renderToStream` of
 * `@xaendar/ssr`): told once the part arrives, or without a value once the server tells it writes none, or the page ends
 * without it (the response interrupted, a server sending only the first part of the page).
 *
 * @param key - The key of the resource.
 * @param settle - Receives the entry, `undefined` for none: the resource then loads by itself.
 * @returns Whether the value may arrive: `false` once the page is read, when nothing is waited for.
 */
export function waitForEntry(key: string, settle: (entry: _ResourceEntry | undefined) => void): boolean {
  if (document.readyState !== 'loading') {
    return false;
  }

  if (!waits.length) {
    document.addEventListener(_STREAM_EVENT, deliver);
    // Dispatched once the page is read, whatever arrived
    document.addEventListener('DOMContentLoaded', deliver, { once: true });
  }

  waits.push({ key, settle });
  return true;
}

/**
 * Gives the resources waiting the entries that arrived (see {@link waitForEntry}).
 */
function deliver(): void {
  const ended = document.readyState !== 'loading';
  const waiting = waits;
  waits = [];
  const entries = _readPageTransferEntries(_RESOURCE_STATE_KEY);
  for (let i = 0; i < waiting.length; i++) {
    const wait = waiting[i];
    const entry = entries.get(wait.key) as _ResourceEntry | null | undefined;
    if (entry?.length) {
      wait.settle(entry);
    } else if (ended || entry === null) {
      wait.settle(undefined);
    } else {
      waits.push(wait);
    }
  }

  if (!waits.length) {
    document.removeEventListener(_STREAM_EVENT, deliver);
  }
}

/**
 * Listens to the parts swapped into the document while a streamed page is read.
 *
 * @param listener - Receives what each part changed (see `_StreamSwap`).
 * @returns Stops listening; `undefined` once the page is read, when no part can arrive.
 */
export function onStreamSwap(listener: (swap: _StreamSwap) => void): NoArgsVoidFunction | undefined {
  if (document.readyState !== 'loading') {
    return undefined;
  }

  const handle = (event: Event) => {
    const { detail } = event as CustomEvent<_StreamSwap | undefined>;
    detail && listener(detail);
  };
  document.addEventListener(_STREAM_EVENT, handle);
  return () => document.removeEventListener(_STREAM_EVENT, handle);
}

/**
 * Keeps the part an `@await` waits for, as its component hydrates with its `@loading`.
 *
 * @param position - The node telling where the block renders.
 * @param id - The part.
 */
export function awaitPart(position: Node, id: string): void {
  awaitedParts.set(position, id);
}

/**
 * Inserts in an `@await` the part of the page the server rendered for the branch it selects, for the block to adopt it
 * (see {@link awaitPart}). The inline styles of its elements move into them, as in a hydration.
 *
 * @param position - The node telling where the block renders.
 * @param selected - The index of the branch selected, `null` for none.
 * @returns The nodes inserted, `undefined` when the page holds no such part: the block renders the branch by itself.
 */
export function insertPart(position: Node, selected: number | null): StreamPart | undefined {
  const id = awaitedParts.get(position);
  if (id === undefined) {
    return undefined;
  }

  // The first branch shown after the @loading: the next ones are never the ones of the server
  awaitedParts.delete(position);
  const template = document.querySelector<HTMLTemplateElement>(`template[${_STREAM_PART_ATTRIBUTE}="${id}:${selected ?? ''}"]`);
  if (!template) {
    return undefined;
  }

  const { content } = template;
  const parent = blockParent(position);
  const anchor = blockAnchor(position);
  const style = content.firstElementChild;
  const nodes = Array.from(content.childNodes);
  membersOf(parent).insertBefore(content, anchor);
  if (style?.localName === 'style' && style.hasAttribute(_SERVER_STYLE_ATTRIBUTE)) {
    // In the document, where the browser gives it a stylesheet
    adoptServerStyles(membersOf(parent).getRootNode() as ShadowRoot, style as HTMLStyleElement);
    membersOf(parent).removeChild(nodes.shift()!);
  }

  template.remove();
  return { parent, anchor, nodes };
}
