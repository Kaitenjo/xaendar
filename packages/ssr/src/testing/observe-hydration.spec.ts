// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HydrationMismatch } from '../types/hydration-mismatch.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { loadServerHtml, observeHydration } = await import('@xaendar/ssr/testing');

/**
 * Puts a host into the document, with the HTML given in its shadow root.
 */
function host(html: string, light = ''): { host: Element, root: ShadowRoot } {
  const element = loadServerHtml(`<x-host>${light}<template shadowrootmode="open">${html}</template></x-host>`);
  return { host: element, root: element.shadowRoot! };
}

/**
 * Describes the differences of a report in short, so that a failure shows them without the nodes.
 */
const summary = (mismatches: readonly HydrationMismatch[]) => mismatches.map(mismatch => {
  switch (mismatch.kind) {
    case 'warning':
      return mismatch.message;
    case 'text':
      return `text ${mismatch.server} > ${mismatch.browser}`;
    case 'attribute':
      return `attribute ${mismatch.element.localName} ${mismatch.name} ${mismatch.server} > ${mismatch.browser}`;
    default:
      return `${mismatch.kind} ${mismatch.node.nodeName} in ${mismatch.parent.nodeName}`;
  }
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('observeHydration', () => {
  it('leaves out what any hydration does: markers and leading <style>s removed, attributes of the server removed, inline styles moved back, empty texts created', async () => {
    const { host: element, root } = host('<style>a</style><style data-xd-style="">:is([data-xd-style="0"],#a#b#c#d#e){color: red;}</style><!--xd-if:0--><p data-xd-style="0" data-xd-scope="s"><!---->x</p><!--/xd-if--><b></b>');
    element.setAttribute('data-xd-inputs', '{}');
    const report = observeHydration(element);

    root.querySelector('style')!.remove();
    root.querySelector('style')!.remove();
    const paragraph = root.querySelector('p')!;
    paragraph.removeAttribute('data-xd-style');
    paragraph.style.color = 'red';
    paragraph.removeAttribute('data-xd-scope');
    for (const comment of Array.from(root.childNodes).concat(Array.from(paragraph.childNodes)).filter(node => node.nodeType === Node.COMMENT_NODE && (node as Comment).data !== '/xd-if')) {
      comment.remove();
    }
    element.removeAttribute('data-xd-inputs');
    root.querySelector('b')!.append(document.createTextNode(''));

    expect(report()).toEqual({ mismatches: [], errors: [] });
  });

  it('reports the texts and the attributes written, against the values of the server, the ones written back left out', () => {
    const { root } = host('<p title="a" hidden>one<i>two</i></p>');
    const report = observeHydration(root);
    const paragraph = root.querySelector('p')!;
    const one = paragraph.firstChild as Text;
    const two = root.querySelector('i')!.firstChild as Text;

    one.data = 'uno';
    one.data = 'eins';
    two.data = 'zwei';
    two.data = 'two';
    paragraph.setAttribute('title', 'b');
    paragraph.setAttribute('title', 'c');
    paragraph.removeAttribute('hidden');
    paragraph.setAttribute('lang', 'it');
    paragraph.setAttribute('dir', 'rtl');
    paragraph.removeAttribute('dir');

    expect(report().mismatches).toEqual([
      { kind: 'text', node: one, server: 'one', browser: 'eins' },
      { kind: 'attribute', element: paragraph, name: 'title', server: 'a', browser: 'c' },
      { kind: 'attribute', element: paragraph, name: 'hidden', server: '', browser: null },
      { kind: 'attribute', element: paragraph, name: 'lang', server: null, browser: 'it' }
    ]);
  });

  it('compares the inline style the browser writes with the declarations of the rule of the server, the same ones written back left out', () => {
    const { root } = host([
      '<style data-xd-style="">:is([data-xd-style="0"],#a#b#c#d#e){color:red}:is([data-xd-style="1"],#a#b#c#d#e){}</style>',
      '<p data-xd-style="0"></p><i data-xd-style="0"></i><s data-xd-style="0"></s><b data-xd-style="1"></b><u data-xd-style="2"></u>'
    ].join(''));
    const { root: unstyled } = host('<em data-xd-style="0"></em>');
    const report = observeHydration(root, unstyled);
    const [paragraph, italic, struck, bold, underlined] = Array.from(root.querySelectorAll('p, i, s, b, u')) as HTMLElement[];
    const emphasis = unstyled.querySelector('em')!;

    root.querySelector('style')!.remove();
    for (const element of [paragraph, italic, struck, bold, underlined, emphasis]) {
      element.removeAttribute('data-xd-style');
    }

    paragraph.style.cssText = 'color: red;';
    paragraph.style.color = 'blue';
    italic.style.cssText = 'color: red;';
    // Serialized alike
    italic.setAttribute('style', 'color:red');
    struck.style.cssText = 'color: red;';
    struck.removeAttribute('style');
    // An empty rule, or none, is no style
    bold.style.width = '1px';
    underlined.setAttribute('style', '');
    emphasis.style.height = '2px';

    expect(summary(report().mismatches)).toEqual([
      'attribute p style color: red; > color: blue;',
      'attribute s style color: red; > null',
      'attribute b style null > width: 1px;',
      'attribute em style null > height: 2px;'
    ]);
  });

  it('takes the inline style of the root of a page from the <style> of the server right before it, inserted after the start', () => {
    const style = document.createElement('style');
    style.setAttribute('data-xd-style', 'mark');
    style.textContent = 'style[data-xd-style="mark"]+:is([data-xd-style="0"],#a#b#c#d#e){margin: 0 1px;}';
    const [written, kept] = ['x-written', 'x-kept'].map(name => {
      const element = document.createElement(name);
      element.setAttribute('data-xd-style', '0');
      return element;
    });
    const report = observeHydration(written, kept);
    // Another <style> holds no rule of the server
    document.body.append(style, written, document.createElement('style'), kept);

    for (const element of [written, kept]) {
      element.removeAttribute('data-xd-style');
      element.style.cssText = 'margin: 0 1px;';
    }

    expect(summary(report().mismatches)).toEqual(['attribute x-kept style null > margin: 0px 1px;']);
  });

  it('reports the nodes created and the nodes of the server removed, leaving out what is written in a node created, and a node created then removed', () => {
    const { host: element, root } = host('<p>a</p><!--note--><b>b</b>', '<span>light</span>');
    const report = observeHydration(element);
    const paragraph = root.querySelector('p')!;
    const note = root.childNodes[1];
    const bold = root.querySelector('b')!;
    const span = element.querySelector('span')!;

    const created = document.createElement('em');
    root.insertBefore(created, bold);
    created.append('new');
    created.setAttribute('class', 'x');
    (created.firstChild as Text).data = 'newer';
    const text = document.createTextNode('text');
    span.append(text);
    const transient = document.createElement('i');
    root.append(transient);
    transient.remove();
    paragraph.remove();
    note.remove();
    (bold.firstChild as Text).data = 'changed';
    bold.remove();
    span.setAttribute('title', 't');

    const { mismatches } = report();
    // In the order they happened in each tree observed: the light DOM and the shadow root are two trees
    expect(summary(mismatches)).toHaveLength(6);
    expect(mismatches).toEqual(expect.arrayContaining([
      { kind: 'created', node: created, parent: root },
      { kind: 'created', node: text, parent: span },
      { kind: 'removed', node: paragraph, parent: root },
      { kind: 'removed', node: note, parent: root },
      { kind: 'removed', node: bold, parent: root },
      { kind: 'attribute', element: span, name: 'title', server: null, browser: 't' }
    ]));
  });

  it('reports a <style> removed after the start of a shadow root, and one removed from an element', () => {
    const { root } = host('<p><style>p</style></p><style>late</style>');
    const report = observeHydration(root);
    const [inner, late] = Array.from(root.querySelectorAll('style'));

    inner.remove();
    late.remove();

    expect(report().mismatches).toEqual([
      { kind: 'removed', node: inner, parent: root.querySelector('p') },
      { kind: 'removed', node: late, parent: root }
    ]);
  });

  it('collects the warnings of the hydration first, still writing every warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { root } = host('<p></p>');
    const report = observeHydration(root);

    console.warn('Xaendar: the server rendered in <x-host> <p>, which the browser does not render');
    console.warn('Xaendar: something else');
    console.warn({ object: true });
    root.querySelector('p')!.remove();

    expect(report().mismatches).toEqual([
      { kind: 'warning', message: 'Xaendar: the server rendered in <x-host> <p>, which the browser does not render' },
      { kind: 'removed', node: expect.any(HTMLParagraphElement), parent: root }
    ]);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(console.warn).toBe(warn);
  });

  it('collects the errors reported meanwhile, by a microtask or the error event, and throws the ones of a microtask running once it stopped', async () => {
    const thrown = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queue(() => {
      try {
        callback();
      } catch (error) {
        thrown.push(error);
      }
    }));
    const { root } = host('<p></p>');
    const report = observeHydration(root);
    const reported = new Error('reported');
    const dispatched = new Error('dispatched');

    queueMicrotask(() => {
      throw reported;
    });
    await Promise.resolve();
    const event = new ErrorEvent('error', { error: dispatched, cancelable: true });
    window.dispatchEvent(event);
    queueMicrotask(() => {
      throw new Error('late');
    });
    const { errors } = report();
    await Promise.resolve();

    expect(errors).toEqual([reported, dispatched]);
    expect(event.defaultPrevented).toBe(true);
    expect(thrown).toEqual([new Error('late')]);
    expect(report().errors).toBe(errors);
  });

  it('gives the same report at every call, and leaves console.warn and queueMicrotask replaced meanwhile as they are', () => {
    const { host: element } = host('<p></p>');
    const report = observeHydration(element);
    const warn = vi.fn();
    const queue = vi.fn();
    console.warn = warn;
    globalThis.queueMicrotask = queue;

    const first = report();

    expect(report()).toBe(first);
    expect(console.warn).toBe(warn);
    expect(globalThis.queueMicrotask).toBe(queue);
  });
});
