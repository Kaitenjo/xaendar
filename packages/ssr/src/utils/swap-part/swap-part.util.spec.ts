// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const { createSwap, writeSwapScript } = await import('./swap-part.util');

/**
 * Creates a part after the content of the page, and the script following it.
 */
function part(html: string): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html;
  const script = document.createElement('i');
  document.body.append(template, script);
  return script;
}

afterEach(() => {
  document.body.innerHTML = '';
  delete window[core._EVENT_CONTRACT_KEY];
  Reflect.deleteProperty(window, Symbol.for('xaendar.swapPart'));
});

describe('createSwap()', () => {
  let swap: ReturnType<typeof createSwap>;

  beforeEach(() => {
    swap = createSwap('xd-a', core._STREAM_EVENT, 'data-xd-style', core._EVENT_CONTRACT_KEY);
  });

  it('replaces the nodes up to the end of the block, the blocks inside it aside, in the shadow root holding it', () => {
    const add = vi.fn();
    window[core._EVENT_CONTRACT_KEY] = { events: [], stops: [], add };
    const swapped = vi.fn();
    document.addEventListener(core._STREAM_EVENT, event => swapped((event as CustomEvent).detail), { once: true });
    const other = document.createElement('div');
    other.attachShadow({ mode: 'open' }).innerHTML = '<!--xd-a:1:2--><p></p>';
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = '<style></style><p><!--xd-a:1:1--><i></i><!--xd-a:0--><b></b><!--/xd-a--><!--xd-a--><!--/xd-a--><!--/xd-a--><u></u></p>';
    document.body.append(other, host);

    swap(part('<style data-xd-style="1"></style><em></em>'), '1', '0', ['x']);
    expect(host.shadowRoot!.innerHTML).toBe('<style data-xd-style="1"></style><style></style><p><!--xd-a:0--><em></em><!--/xd-a--><u></u></p>');
    expect(other.shadowRoot!.innerHTML).toBe('<!--xd-a:1:2--><p></p>');
    expect(add).toHaveBeenCalledWith(['x'], [host.shadowRoot!.querySelector('em')]);
    const [{ marker, removed, added }] = swapped.mock.calls[0];
    expect([marker.data, removed.length, added.length]).toEqual(['xd-a:0', 6, 1]);
  });

  it('finds the block in a page holding a form whose fields are named shadowRoot', () => {
    const form = document.createElement('form');
    // What a browser answers for two of them, and happy-dom does not
    Object.defineProperty(form, 'shadowRoot', { value: form.getElementsByTagName('input') });
    const holder = document.createElement('p');
    holder.innerHTML = '<!--xd-a:1:1--><i></i><!--/xd-a-->';
    document.body.append(form, holder);

    swap(part('<em></em>'), '1', '0', []);
    expect(holder.innerHTML).toBe('<!--xd-a:0--><em></em><!--/xd-a-->');
  });

  it('leaves the part in the document, until the runtime had the time to adopt it, for a block hydrated already', () => {
    vi.useFakeTimers();
    const swapped = vi.fn();
    document.addEventListener(core._STREAM_EVENT, event => swapped((event as CustomEvent).detail), { once: true });
    const script = part('<b></b>');
    swap(script, '7', '0', []);
    expect([script.isConnected, document.querySelector('template') !== null]).toEqual([false, true]);
    expect(swapped.mock.calls[0][0] ?? undefined).toBeUndefined();
    vi.runAllTimers();
    expect(document.querySelector('template')).toBeNull();
    vi.useRealTimers();
  });

  it('replaces the nodes of a block holding and inside forms, whatever the names of their fields', () => {
    document.body.innerHTML = '<form><!--xd-a:1:4--><i></i><!--/xd-a--><u></u></form>';
    const outer = document.querySelector('form')!;
    const inner = document.body.appendChild(document.createElement('form'));
    outer.insertBefore(inner, outer.querySelector('i'));
    // happy-dom keeps the members of the form, and its walker reads `nextSibling` of it
    for (const form of [outer, inner]) {
      for (const name of ['remove', 'removeChild', 'getRootNode']) {
        Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
      }
    }

    swap(part('<b></b>'), '4', '0', []);
    expect(outer.innerHTML).toBe('<!--xd-a:0--><b></b><!--/xd-a--><u></u>');
  });

  it('empties a block whose resources select no branch, up to the end of its parent, its style left out when the part has none', () => {
    document.body.innerHTML = '<p><!--xd-a:1:3--><i></i>text</p>';
    swap(part('<style></style>'), '3', '', []);
    expect(document.querySelector('p')!.innerHTML).toBe('<!--xd-a--><style></style>');
  });
});

describe('createSwap(), for the parts of a page', () => {
  it('reads the page once, then the content of each part, its shadow roots included, whose blocks the next ones fill', () => {
    const swap = createSwap('xd-a', core._STREAM_EVENT, 'data-xd-style', core._EVENT_CONTRACT_KEY);
    document.body.innerHTML = '<p><!--xd-a:1:1--><i></i></p><p><!--xd-a:1:2--><i></i></p>';
    const walk = vi.spyOn(document, 'createTreeWalker');
    const script = part('<b></b><!--xd-a:1:4--><i></i>');
    const { content } = script.previousElementSibling as HTMLTemplateElement;
    content.querySelector('b')!.attachShadow({ mode: 'open' }).innerHTML = '<!--xd-a:1:3--><i></i>';

    // Holding only values, a part has no marker to find
    swap(part(''), '', '', []);
    expect(walk).not.toHaveBeenCalled();
    for (const [id, element] of [['1', script], ['2', part('two')], ['3', part('three')], ['4', part('four')]] as const) {
      swap(element, id, '0', []);
    }

    expect(walk.mock.calls.filter(([root]) => root === document.body)).toHaveLength(1);
    const [first, second] = document.querySelectorAll('p');
    expect(first.innerHTML).toBe('<!--xd-a:0--><b></b><!--xd-a:0-->four');
    expect(second.innerHTML).toBe('<!--xd-a:0-->two');
    expect(first.querySelector('b')!.shadowRoot!.innerHTML).toBe('<!--xd-a:0-->three');
  });

  it('leaves the block of a component hydrated since the page was read, its marker removed or written again', () => {
    const swap = createSwap('xd-a', core._STREAM_EVENT, 'data-xd-style', core._EVENT_CONTRACT_KEY);
    document.body.innerHTML = '<p><!--xd-a:1:1--></p><p><!--xd-a:1:2--><i></i></p><p><!--xd-a:1:3--><i></i></p>';
    const [, second, third] = document.querySelectorAll('p');
    swap(part('one'), '1', '0', []);
    second.firstChild!.remove();
    (third.firstChild as Comment).data = 'xd-a:0';

    swap(part('two'), '2', '0', []);
    swap(part('three'), '3', '0', []);

    expect([second.innerHTML, third.innerHTML]).toEqual(['<i></i>', '<!--xd-a:0--><i></i>']);
  });
});

describe('writeSwapScript()', () => {
  it('brings the function with the first part, which the next ones call, its arguments never ending the script', () => {
    document.body.innerHTML = '<p><!--xd-a:1:3--><i></i></p><p><!--xd-a:1:4--><i></i></p>';
    const run = (id: string, first: boolean) => {
      const [, code] = /^<script nonce="n">(.*)<\/script>$/s.exec(writeSwapScript(id, '0', ['</script>'], first, 'n'))!;
      expect(code).toContain('"\\u003c/script>"');
      new Function('document', code)(Object.create(document, {
        currentScript: { value: part('<b></b>') },
        body: { value: document.body },
        createTreeWalker: { value: document.createTreeWalker.bind(document) },
        dispatchEvent: { value: document.dispatchEvent.bind(document) }
      }));
    };
    run('3', true);
    run('4', false);
    expect(Array.from(document.querySelectorAll('p')).map(paragraph => paragraph.innerHTML)).toEqual(['<!--xd-a:0--><b></b>', '<!--xd-a:0--><b></b>']);
    expect(writeSwapScript('', '', [], false, undefined)).toBe('<script>window[Symbol.for("xaendar.swapPart")](document.currentScript,"","",[])</script>');
  });
});
