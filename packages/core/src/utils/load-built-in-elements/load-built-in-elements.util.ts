import { membersOf } from '@xaendar/internals/dom';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { discard } from '../discard/discard.util';
import { isFrameworkRemoval } from '../node-removal/node-removal.util';
import { reportError } from '../report-error/report-error.util';

/**
 * A method of the DOM changing the tree.
 */
type TreeMethod = (this: Node, ...args: unknown[]) => unknown;

/**
 * An observer the polyfill created as it loaded, with what it runs.
 */
type PolyfillObserver = {
  /**
   * The observer.
   */
  readonly observer: MutationObserver;
  /**
   * What the polyfill runs with the records of the observer (see {@link throughShadowRoots}).
   */
  readonly callback: MutationCallback;
};

/**
 * The methods of the DOM inserting, moving or removing nodes, on whichever prototypes hold them.
 */
const TREE_METHODS: readonly string[] = [
  'insertBefore', 'appendChild', 'removeChild', 'replaceChild', 'append', 'prepend', 'replaceChildren', 'moveBefore', 'before', 'after', 'replaceWith', 'remove'
];

/**
 * Loads a polyfill of the customized built-in elements (`extends` of `@WebComponent`) where the browser lacks them, as
 * Safari does, and makes it do what the components need and it does not do alone:
 *
 * - it reads the shadow roots a page rendered on the server holds, of which it knows nothing since no `attachShadow`
 *   created them, so that the elements inside them hydrate, the ones of a streamed page included;
 * - it follows the elements inside the shadow root of another customized built-in element as that one is inserted, moved
 *   or removed;
 * - it tells the elements of an insertion or a removal before the method of the DOM returns, as a browser does, instead
 *   of in a microtask: only so a component removed by the framework is destroyed, and one moved by it left alone.
 *
 * To be awaited before the modules of the components are loaded, and before `@xaendar/core` is, whose classes extend the
 * ones of the native elements the polyfill replaces. In a browser supporting them nothing is loaded.
 *
 * @example
 * ```ts
 * import { loadBuiltInElements } from '@xaendar/core/polyfills';
 * import { loadSignals } from '@xaendar/signals';
 *
 * loadSignals();
 * await loadBuiltInElements(() => import('@ungap/custom-elements'));
 * await import('./bootstrap');
 * ```
 *
 * @param load - Loads the polyfill, one following the elements with `MutationObserver` as `@ungap/custom-elements` does.
 * @returns A promise resolved once the polyfill is ready, rejected with the error of `load`.
 */
export async function loadBuiltInElements(load: () => Promise<unknown>): Promise<void> {
  // Only a browser supporting them serializes the `is` an element was created with
  if (document.createElement('br', { is: 'xd-br' }).outerHTML.includes('is=')) {
    return;
  }

  const observers = new Array<PolyfillObserver>();
  const giveRoot = createRootGiver();
  const NativeObserver = globalThis.MutationObserver;
  globalThis.MutationObserver = class extends NativeObserver {
    /**
     * Creates an observer, kept with what it runs while the polyfill loads: it creates others later, of attributes.
     *
     * @param callback - What the observer runs.
     */
    constructor(callback: MutationCallback) {
      const loading = globalThis.MutationObserver !== NativeObserver;
      const run = loading ? throughShadowRoots(callback, giveRoot) : callback;
      super(run);
      if (loading) {
        observers.push({ observer: this, callback: run });
      }
    }
  };

  try {
    await load();
  } finally {
    globalThis.MutationObserver = NativeObserver;
  }

  runReactionsInPlace(observers);
  // Every node of the page told as inserted: the polyfill, which handles each element once, knows the ones it missed
  const follow = () => observers.forEach(({ observer, callback }) => callback([createRecord([document.documentElement], true)], observer));
  follow();
  followDefinitions(follow);
  if (document.readyState === 'loading') {
    // The shadow roots the parser is still reading, which no record tells
    document.addEventListener('DOMContentLoaded', follow, { once: true });
  }
}

/**
 * Creates the function giving the polyfill a shadow root it does not know, called before it loads: it wraps
 * `attachShadow` to observe the roots created, so the ones there already pass through the same wrapper, below which they
 * are returned as they are instead of emptied.
 *
 * @returns The function, which does nothing for a root the polyfill knows.
 */
function createRootGiver(): (host: Element, root: ShadowRoot) => void {
  const { attachShadow } = Element.prototype;
  const known = new WeakSet<Element>();
  let existing: ShadowRoot | null = null;
  Element.prototype.attachShadow = function (init) {
    known.add(this);
    return existing ?? attachShadow.call(this, init);
  };

  return (host, root) => {
    if (!known.has(host)) {
      existing = root;
      try {
        host.attachShadow(root);
      } finally {
        existing = null;
      }
    }
  };
}

/**
 * Makes what the polyfill runs with the records of an observer reach the shadow roots of the elements inserted and
 * removed, at any depth: it looks for its elements only among the descendants of the nodes of a record. An error of a
 * component is reported as an uncaught one, as a browser does, instead of stopping the method of the DOM running it.
 *
 * @param callback - What the polyfill runs.
 * @param giveRoot - Gives the polyfill a shadow root it does not know (see {@link createRootGiver}).
 * @returns What the observer runs.
 */
function throughShadowRoots(callback: MutationCallback, giveRoot: (host: Element, root: ShadowRoot) => void): MutationCallback {
  const give = (nodes: Iterable<Node>, inserted: boolean, observer: MutationObserver) => {
    // One out of the document is left out: the browser records also what is put into a node taken out of it, until the
    // end of the task, and a component may remove another, or itself, as it is told. Taken for connected, its insertion
    // into the document would be ignored
    const told = inserted ? [...nodes].filter(node => membersOf(node).isConnected) : [...nodes];
    if (told.length) {
      try {
        callback.call(observer, [createRecord(told, inserted)], observer);
      } catch (error) {
        reportError(error);
      }
    }
  };
  const run: MutationCallback = (records, observer) => {
    records.forEach(({ removedNodes, addedNodes }) => {
      give(removedNodes, false, observer);
      give(addedNodes, true, observer);
    });

    const tell = (nodes: NodeList, inserted: boolean) => nodes.forEach(node => {
      const elements = node instanceof Element ? [node, ...membersOf(node).querySelectorAll('*')] : [];
      elements.forEach(element => {
        const { shadowRoot } = membersOf(element);
        if (shadowRoot) {
          inserted && giveRoot(element, shadowRoot);
          run([createRecord([...shadowRoot.childNodes], inserted)], observer);
        }
      });
    });
    records.forEach(({ removedNodes, addedNodes }) => {
      tell(removedNodes, false);
      tell(addedNodes, true);
    });
  };
  return run;
}

/**
 * Creates the record of an observer telling some nodes as inserted or as removed.
 *
 * @param nodes - The nodes.
 * @param inserted - Whether they are inserted.
 * @returns The record, with what a polyfill reads of it.
 */
function createRecord(nodes: readonly Node[], inserted: boolean): MutationRecord {
  return { type: 'childList', addedNodes: inserted ? nodes : [], removedNodes: inserted ? [] : nodes } as unknown as MutationRecord;
}

/**
 * Makes the methods of the DOM tell the polyfill what they inserted and removed before they return, as a browser runs
 * the reactions of the custom elements. The nodes the parser or `innerHTML` insert are told in a microtask still.
 *
 * A component suspended, inserted again and removed by the framework before the polyfill was told of its insertion (the
 * block holding it cleared by an effect of its component resuming) is still out of the document for the polyfill, which
 * tells it nothing: it is destroyed here (see `discard`).
 *
 * @param observers - The observers of the polyfill.
 */
function runReactionsInPlace(observers: readonly PolyfillObserver[]): void {
  const flush = () => observers.forEach(({ observer, callback }) => {
    const records = observer.takeRecords();
    if (records.length) {
      callback(records, observer);
      if (isFrameworkRemoval()) {
        records.forEach(({ removedNodes }) => removedNodes.forEach(node => node instanceof Element && !membersOf(node).isConnected && discard(node)));
      }
    }
  });
  const prototypes = [Node, Element, CharacterData, Document, DocumentFragment].map(klass => klass.prototype as unknown as Record<string, TreeMethod>);
  prototypes.forEach(prototype => TREE_METHODS.filter(name => Object.hasOwn(prototype, name)).forEach(name => {
    const method = prototype[name];
    prototype[name] = function (...args) {
      const result = method.apply(this, args);
      flush();
      return result;
    };
  }));
}

/**
 * Follows the page again at each definition of a customized built-in element, whose elements in the shadow roots wait
 * for it.
 *
 * @param follow - Tells the polyfill every node of the page.
 */
function followDefinitions(follow: NoArgsVoidFunction): void {
  const { define } = customElements;
  customElements.define = function (name, constructor, options) {
    define.call(this, name, constructor, options);
    if (options?.extends) {
      follow();
    }
  };
}
