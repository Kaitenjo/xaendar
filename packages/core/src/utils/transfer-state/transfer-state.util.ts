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
 * the entry gives it. The entry stays: every component hydrating with it reads it. In a streamed page, whose parts each
 * write a script, an empty entry (`[]`, a value a later part holds) gives way to the value, and a `null` one (a value the
 * server writes no more) wins over both.
 *
 * @param key - The key of the object.
 * @param entry - The key of the entry in the object.
 * @returns The entry, `undefined` when no script holds it.
 */
export function _readPageTransferEntry(key: string, entry: string): unknown {
  let found: unknown;
  const states = readPageStates();
  for (let i = 0; i < states.length; i++) {
    const held = states[i][key] as Readonly<Record<string, readonly unknown[] | null>> | undefined;
    if (held && Object.hasOwn(held, entry)) {
      const value = held[entry];
      if (value === null) {
        return null;
      }

      // The first value, else the empty entry
      if (!(found as readonly unknown[] | undefined)?.length) {
        found = value;
      }
    }
  }

  return found;
}

/**
 * Finds the first transfer state of the page holding a key.
 *
 * @param key - The key of the value.
 * @returns The state, `undefined` when none holds it, or outside a browser.
 */
function pageStateHolding(key: string): Readonly<Record<string, unknown>> | undefined {
  return readPageStates().find(state => Object.hasOwn(state, key));
}

/**
 * Reads the transfer states of the page, in order, each script parsed the first time.
 *
 * @returns The states, none outside a browser.
 */
function readPageStates(): ReadonlyArray<Readonly<Record<string, unknown>>> {
  const states = new Array<Readonly<Record<string, unknown>>>();
  // No server transferred anything to an application it does not render (see `HYDRATION`)
  if (!HYDRATION || typeof document === 'undefined') {
    return states;
  }

  const scripts = document.querySelectorAll(`script[type="application/json"][${_TRANSFER_STATE_ATTRIBUTE}]`);
  for (let i = 0; i < scripts.length; i++) {
    const script = scripts[i];
    let state = pageStates.get(script);
    if (!state) {
      state = _parseState(script.textContent!) as Record<string, unknown>;
      pageStates.set(script, state);
    }

    states.push(state);
  }

  return states;
}
