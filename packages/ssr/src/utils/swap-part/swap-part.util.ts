import { _EVENT_CONTRACT_KEY, _SERVER_STYLE_ATTRIBUTE, _SSR_MARKERS, _STREAM_EVENT, type _StreamSwap } from '@xaendar/core';
import { writeNonceAttribute } from '../escape/escape.util';
import { CREATE_SWAP_SCRIPT } from '../inline-scripts/inline-scripts.util';

/**
 * The key of the property of `window` holding the function the script of each part of a streamed page calls (see
 * {@link createSwap}): a symbol of the global registry, which no other property can clash with.
 */
const SWAP_KEY = 'xaendar.swapPart';

/**
 * Creates the function the script of each part of a streamed page calls, once the parser read the part. The HTML holds,
 * with the first part, its minified text, `CREATE_SWAP_SCRIPT`, which a spec writes from this function (see
 * `utils/inline-scripts`): it reads nothing outside of it, and it needs no runtime, which may not be there yet.
 *
 * It looks for the marker of the `@await` the part belongs to among the ones it collected, reading every shadow root of
 * the page once, at its first part, then the content of each part: the document read again at each part would block the
 * page for a time growing with the square of the parts. The marker still in the page as the server wrote it, the
 * component holding it is not hydrated: the nodes of the `@loading` give their place to the ones of the part, the marker
 * tells the branch shown, the `<style>` of the part goes first in the shadow root, where the hydration reads it, and the
 * event contract, if it still records, records the events of the part too. Otherwise the component is hydrated already,
 * or gone: the part waits in the document for the runtime, which adopts it as the value of the resources arrives (see
 * `insertPart` of core). The event it dispatches tells the runtime both.
 *
 * @param kind - The marker of an `@await`.
 * @param eventName - The event to dispatch.
 * @param styleAttribute - The attribute of the `<style>` of the inline styles.
 * @param contractKey - The key of the property of `window` holding the event contract.
 * @returns The function.
 */
export function createSwap(kind: string, eventName: string, styleAttribute: string, contractKey: typeof _EVENT_CONTRACT_KEY): (script: Element, id: string, selected: string, names: string[]) => void {
  let markers: Map<string, Comment> | undefined;
  const collect = (root: Node) => {
    // The elements and the comments
    const walker = document.createTreeWalker(root, 129);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 8) {
        const { data } = node as Comment;
        if (data.startsWith(`${kind}:1:`)) {
          markers!.set(data, node as Comment);
        }
      } else {
        // The one of the browser: a form gives its fields named "shadowRoot" in its place
        const shadowRoot = Reflect.get(Element.prototype, 'shadowRoot', node) as ShadowRoot | null;
        if (shadowRoot) {
          collect(shadowRoot);
        }
      }
    }
  };

  return (script, id, selected, names) => {
    const template = script.previousElementSibling as HTMLTemplateElement;
    const data = `${kind}:1:${id}`;
    let marker: Comment | undefined;
    if (id) {
      if (!markers) {
        markers = new Map();
        collect(document.body);
      }

      // Before the nodes leave the template: the runtime may put them where they are not found again
      collect(template.content);
      marker = markers.get(data);
      markers.delete(data);
    }

    let detail: _StreamSwap | undefined;
    if (marker?.isConnected && marker.data === data) {
      const removed = new Array<ChildNode>();
      let depth = 0;
      const root = marker.getRootNode() as ShadowRoot;
      // A walker reads the tree itself: a `<form>` gives in place of its members its fields of the same names
      const walker = document.createTreeWalker(root);
      walker.currentNode = marker;
      for (let node = walker.nextSibling() as ChildNode | null; node; node = walker.nextSibling() as ChildNode | null) {
        const text = node.nodeType === 8 ? (node as Comment).data : '';
        if (text === `/${kind}`) {
          if (!depth) {
            break;
          }

          depth--;
        } else if (text === kind || text.startsWith(`${kind}:`)) {
          depth++;
        }

        removed.push(node);
      }

      const { content } = template;
      const style = content.firstElementChild;
      if (style?.localName === 'style' && style.hasAttribute(styleAttribute)) {
        root.prepend(style);
      }

      const added = Array.from(content.childNodes);
      for (let i = 0; i < removed.length; i++) {
        Node.prototype.removeChild.call(marker.parentNode!, removed[i]);
      }

      marker.data = selected ? `${kind}:${selected}` : kind;
      marker.after(content);
      window[contractKey]?.add(names, added);
      detail = { marker, removed, added };
    }

    document.dispatchEvent(new CustomEvent(eventName, { detail }));
    script.remove();
    // The runtime adopts the part, if ever, in the microtasks following the event
    id && setTimeout(() => template.remove());
  };
}

/**
 * Writes the script of a part of a streamed page (see {@link createSwap}), following its `<template>`, if any.
 *
 * @param id - The number of the part, an empty string for one holding only values.
 * @param selected - The index of the branch it holds, an empty string for none.
 * @param events - The events the components of the part listen to that the event contract does not record yet.
 * @param first - Whether it is the first part of the page, which brings the function the others call.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response, if any.
 * @returns The script.
 */
export function writeSwapScript(id: string, selected: string, events: readonly string[], first: boolean, nonce: string | undefined): string {
  const key = `window[Symbol.for(${JSON.stringify(SWAP_KEY)})]`;
  const swap = first
    ? `(${key}=(${CREATE_SWAP_SCRIPT})(${JSON.stringify([_SSR_MARKERS.await, _STREAM_EVENT, _SERVER_STYLE_ATTRIBUTE]).slice(1, -1)},Symbol.for(${JSON.stringify(_EVENT_CONTRACT_KEY.description)})))`
    : key;
  const args = JSON.stringify([id, selected, events]).slice(1, -1).replaceAll('<', '\\u003c');
  return `<script${writeNonceAttribute(nonce)}>${swap}(document.currentScript,${args})</script>`;
}
