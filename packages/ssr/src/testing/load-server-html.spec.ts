// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _writeEventContract } = await import('../utils/event-contract/event-contract.util');
const { loadServerHtml } = await import('@xaendar/ssr/testing');

/**
 * A custom element recording what its constructor finds: its attribute and its shadow root, as the hydration reads
 * them.
 */
class Seen extends HTMLElement {
  public static readonly constructed = new Array<{ readonly label: string | null, readonly shadowRoot: boolean, readonly connected: boolean }>();

  constructor() {
    super();
    Seen.constructed.push({ label: this.getAttribute('label'), shadowRoot: this.shadowRoot !== null, connected: this.isConnected });
  }
}
customElements.define('x-seen', Seen);

afterEach(() => {
  Seen.constructed.length = 0;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('loadServerHtml', () => {
  it('attaches the declarative shadow roots, nested ones included, and constructs the custom elements once inserted, with their attributes and their shadow root', () => {
    const html = '<x-page><template shadowrootmode="open" shadowrootdelegatesfocus><p>page</p><x-seen label="a"><template shadowrootmode="open"><b>seen</b></template></x-seen></template></x-page>';

    const root = loadServerHtml(html);

    expect(root.localName).toBe('x-page');
    expect(root.parentNode).toBe(document.body);
    expect(root.querySelector('template')).toBeNull();
    expect(root.shadowRoot!.querySelector('p')!.textContent).toBe('page');
    const seen = root.shadowRoot!.querySelector('x-seen')!;
    expect(seen).toBeInstanceOf(Seen);
    expect(seen.shadowRoot!.innerHTML).toBe('<b>seen</b>');
    expect(Seen.constructed).toEqual([{ label: 'a', shadowRoot: true, connected: true }]);
  });

  it('inserts the scripts of the transfer state first, leaves out the event contract, and keeps the <style> right before the root', () => {
    const target = document.body.appendChild(document.createElement('section'));
    const html = `<style data-xd-style="m">x</style><x-page></x-page>${_writeEventContract(new Set(['click']))}<script type="application/json" data-xd-state>{"a":1}</script>`;

    const root = loadServerHtml(html, target);

    expect(Array.from(target.children).map(element => element.localName)).toEqual(['script', 'style', 'x-page']);
    expect(root.previousElementSibling!.localName).toBe('style');
    expect(target.innerHTML).not.toContain('xaendar.eventContract');
  });

  it('refuses HTML holding no element to hydrate', () => {
    expect(() => loadServerHtml('<style></style>text<script></script>')).toThrow('The HTML holds no element to hydrate: give the HTML renderPage or renderToString wrote');
  });

  it('parses with Document.parseHTMLUnsafe where the browser has it, taking the head then the body', () => {
    const parseHTMLUnsafe = vi.fn((html: string) => {
      const parsed = document.implementation.createHTMLDocument();
      const [head, body] = html.split('|');
      parsed.head.innerHTML = head;
      parsed.body.innerHTML = body;
      return parsed;
    });
    Object.defineProperty(Document, 'parseHTMLUnsafe', { value: parseHTMLUnsafe, configurable: true });
    try {
      const root = loadServerHtml('<style>s</style>|<x-page></x-page>');

      expect(parseHTMLUnsafe).toHaveBeenCalledWith('<style>s</style>|<x-page></x-page>');
      expect(root.localName).toBe('x-page');
      expect(document.body.innerHTML).toBe('<style>s</style><x-page></x-page>');
    } finally {
      delete (Document as unknown as Record<string, unknown>).parseHTMLUnsafe;
    }
  });
});
