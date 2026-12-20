import { _TRANSFER_STATE_ATTRIBUTE } from '../../costants';
import { _getComponentRuntime } from '../component-runtime/component-runtime.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { _parseState } from '../state-serialization/state-serialization.util';

/**
 * The transfer state each `<script>` of the page holds, read the first time a value is looked up in it.
 */
const pageStates = new WeakMap<Element, Readonly<Record<string, unknown>>>();

/**
 * Returns a value of the transfer state of a page rendered on the server, which the server gives the browser so that it
 * starts from the same data without fetching them again. On the server it is the value of the key in the `state`
 * `renderToString` renders the page with; in the browser, the one the server wrote into the page. The same code reads
 * it on both sides, e.g. in `onInit`.
 *
 * The value is `undefined` when the page was not rendered on the server, or the server did not give the key: the code
 * reading it then loads the data as it would without the server. The values stay in the page until it is reloaded, and
 * every read of a key returns the same value.
 *
 * @example
 * ```ts
 * public onInit(): void {
 *   const product = getTransferState<Product>(`product:${this.productId()}`);
 *   product ? this.product.set(product) : this.load(this.productId());
 * }
 * ```
 *
 * @param key - The key of the value.
 * @returns The value, `undefined` when there is none.
 */
export function getTransferState<Value>(key: string): Value | undefined {
  return _getComponentRuntime().getTransferState(key) as Value | undefined;
}

/**
 * Reads a value of the transfer state the server wrote into the page, in the `<script type="application/json">`
 * elements carrying `data-xd-state`, one per component the server rendered: the first one holding the key gives its
 * value. Outside a browser, where there is no page, there is no value.
 *
 * @param key - The key of the value.
 * @returns The value, `undefined` when there is none.
 */
export function _readPageTransferState(key: string): unknown {
  return pageStateHolding(key)?.[key];
}

/**
 * Reads an entry of a value of the transfer state the server wrote into the page (see {@link _readPageTransferState}),
 * an object every root writes under the same key (the values of its resources): the first script whose object holds
 * the entry gives it. The entry stays: every component hydrating with it reads it.
 *
 * @param key - The key of the object.
 * @param entry - The key of the entry in the object.
 * @returns The entry, `undefined` when no script holds it.
 */
export function _readPageTransferEntry(key: string, entry: string): unknown {
  return (pageStateHolding(key, entry)?.[key] as Readonly<Record<string, unknown>> | undefined)?.[entry];
}

/**
 * Finds the first transfer state of the page holding a key, and, when given, an entry in the object it holds there.
 *
 * @param key - The key of the value.
 * @param entry - The key of an entry in the value.
 * @returns The state, `undefined` when none holds them, or outside a browser.
 */
function pageStateHolding(key: string, entry?: string): Readonly<Record<string, unknown>> | undefined {
  // No server transferred anything to an application it does not render (see `HYDRATION`)
  if (!HYDRATION || typeof document === 'undefined') {
    return undefined;
  }

  const scripts = document.querySelectorAll(`script[type="application/json"][${_TRANSFER_STATE_ATTRIBUTE}]`);
  for (let i = 0; i < scripts.length; i++) {
    const script = scripts[i];
    let state = pageStates.get(script);
    if (!state) {
      state = _parseState(script.textContent!) as Record<string, unknown>;
      pageStates.set(script, state);
    }

    if (Object.hasOwn(state, key) && (entry === undefined || Object.hasOwn(state[key] as object, entry))) {
      return state;
    }
  }

  return undefined;
}
