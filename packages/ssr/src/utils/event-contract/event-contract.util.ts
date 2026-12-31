import { _EVENT_CONTRACT_KEY, _RECORDED_EVENTS, _SUBMIT_ATTRIBUTE } from '@xaendar/core';
import { writeNonceAttribute } from '../escape/escape.util';
import { EVENT_CONTRACT_SCRIPT } from '../inline-scripts/inline-scripts.util';

/**
 * The most events the contract keeps. A page made only of static components never loads the runtime that empties the
 * queue, which would otherwise grow as long as the page stays open: the events kept are the first ones, as the replay
 * needs them in order.
 */
const EVENTS_LIMIT = 256;

/**
 * The script of the page recording what the user does before the runtime is there. The HTML holds its minified text,
 * `EVENT_CONTRACT_SCRIPT`, which a spec writes from this function (see `utils/inline-scripts`) and which nothing else
 * calls: it reads nothing outside of it, what it needs comes from its parameters, and it needs no runtime, which it runs
 * before.
 *
 * - The listeners are in the capture phase, on the root of the page and on every shadow root under it. The root alone
 *   would not do: `change` and `submit` are not `composed`, so inside a shadow root they stop there and never reach it.
 *   A `composed` event, seen by both, is recorded once.
 * - It records the events inside the root whatever their target, leaving them untouched: it cannot know what has a
 *   listener, and it does not need to. Replaying an event on a node without listeners does nothing, and only the
 *   runtime, once it is there, can do something about `interaction`, so the triggers leave no trace in the HTML. The
 *   events outside the root are left out: the listeners of the other scripts of the page, live when the user acted, would
 *   handle them twice once replayed.
 * - `submit` is the one decision that cannot wait for the runtime: the browser would leave the page. It is prevented only
 *   when a node of its path listens to it in a template, marked by the attribute `_SUBMIT_ATTRIBUTE`, so that a plain form
 *   of a static part of the page keeps working. The attribute is read with the method of `Element`, whose name a field of
 *   the form may have: the form would give the field in its place.
 * - More than one root of the page in a document share the contract, the first one creating it.
 * - The parts of a streamed page add their nodes to it, with the events only their components listen to (see `createSwap`).
 *
 * @param root - The element of the root of the page, whose shadow roots the parser has already attached.
 * @param key - The key of the property of `window` holding the contract.
 * @param names - The events to record.
 * @param submitAttribute - The attribute marking what listens to `submit`.
 * @param limit - The most events to keep.
 */
export function eventContract(root: Element, key: typeof _EVENT_CONTRACT_KEY, names: readonly string[], submitAttribute: string, limit: number): void {
  let recorded = names;
  const contract = window[key] ??= {
    events: [],
    stops: [],
    add: (added, nodes) => {
      recorded = [...recorded, ...added];
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (node instanceof Element) {
          listen(node);
          visit(node);
        }
      }
    }
  };
  const record = (event: Event) => {
    const { events } = contract;
    const path = event.composedPath();
    if (events.at(-1)?.event !== event && events.length < limit) {
      events.push({ event, target: path[0], path });
    }

    if (event.type === 'submit' && path.some(node => node instanceof Element && Element.prototype.hasAttribute.call(node, submitAttribute))) {
      event.preventDefault();
    }
  };

  const listen = (target: EventTarget) => {
    const { addEventListener, removeEventListener } = EventTarget.prototype;
    for (let i = 0; i < recorded.length; i++) {
      const name = recorded[i];
      addEventListener.call(target, name, record, true);
      contract.stops.push(() => removeEventListener.call(target, name, record, true));
    }
  };

  const visit = (parent: Element | ShadowRoot) => {
    // A walker reads the tree itself: a `<form>` gives in place of its members, as `children`, its fields of the same names
    const walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT);
    for (let node: Node | null = parent; node; node = walker.nextNode()) {
      const { shadowRoot } = node as Element;
      if (shadowRoot instanceof ShadowRoot) {
        listen(shadowRoot);
        visit(shadowRoot);
      }
    }
  };

  listen(root);
  visit(root);
}

/**
 * Writes the event contract into the HTML of a page, as a script running where the parser reaches it: right after the
 * root of the page, which it finds as the element before it, so that the shadow roots of the root are there, and before
 * the bundles, which are modules, run. A strict `Content-Security-Policy` blocks it as any inline script, unless the
 * script holds the nonce of the response: without it, the page works, losing the events before the hydration.
 *
 * It records the events the content waiting for a trigger needs, whether it has listeners or not, along with the ones the
 * templates of the page listen to.
 *
 * @param names - The events the components of the page listen to.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response, if any.
 * @returns The script.
 */
export function _writeEventContract(names: ReadonlySet<string>, nonce?: string): string {
  const events = new Set(_RECORDED_EVENTS);
  for (const name of names) {
    events.add(name);
  }

  // A symbol has no JSON form: the script gets the key from the registry, by its description
  const key = `Symbol.for(${JSON.stringify(_EVENT_CONTRACT_KEY.description)})`;
  const args = JSON.stringify([Array.from(events), _SUBMIT_ATTRIBUTE, EVENTS_LIMIT]).slice(1, -1).replaceAll('<', '\\u003c');
  return `<script${writeNonceAttribute(nonce)}>(${EVENT_CONTRACT_SCRIPT})(document.currentScript.previousElementSibling,${key},${args})</script>`;
}

/**
 * Finds the event contract in the HTML of a page, the script {@link _writeEventContract} wrote, by its exact text: the
 * start tag, its nonce if any, then the call of `EVENT_CONTRACT_SCRIPT`, whose arguments end at the first `</script>`,
 * since `<` is escaped in them. What the tests of `@xaendar/ssr/testing` remove from the HTML they read.
 *
 * @param html - The HTML of the page.
 * @returns The script, as written, `undefined` when the HTML holds none.
 */
export function _eventContractOf(html: string): string | undefined {
  const call = html.indexOf(`>(${EVENT_CONTRACT_SCRIPT})(document.currentScript.previousElementSibling,`);
  if (call < 0) {
    return undefined;
  }

  const start = html.lastIndexOf('<script', call);
  const end = html.indexOf('</script>', call) + '</script>'.length;
  return html.slice(start, end);
}
