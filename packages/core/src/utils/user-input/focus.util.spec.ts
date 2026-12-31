// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomElement as CustomElementType } from '../../models/custom-element/custom-element';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { ShadowRootOptions } from '../../types/web-component/shadow-root-options.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { CustomElement } = await import('../../models/custom-element/custom-element');
const { EMPTY_LAYOUT, _scope } = await import('../context/context.util');
const { _defineRender } = await import('../render-registry/render-registry.util');
const { activeElement, blur, focus } = await import('./focus.util');

/**
 * Creates a container in the body holding the HTML given.
 */
function container(html: string): HTMLElement {
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = html;
  return element;
}

/**
 * Gives the element of an id.
 */
const byId = (id: string) => document.getElementById(id)!;

/**
 * The number of the components defined, for their tags.
 */
let components = 0;

/**
 * Defines a component rendering the HTML given into its shadow root, its declaration holding the shadow root options
 * given, as `@WebComponent` writes them.
 */
function defineComponent(html: string, shadowRoot?: ShadowRootOptions | null): string {
  const name = `x-focus-${components++}`;
  class Component extends CustomElement {}
  Object.defineProperty(Component, Symbol.for('Symbol.metadata'), { value: shadowRoot === null ? undefined : { shadowRoot } });
  _defineRender(Component, function (this: CustomElementType, nodeStrategy: NodeStrategy) {
    this.shadowRoot!.innerHTML = html;
    return _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
  });
  customElements.define(name, Component);
  return name;
}

afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('activeElement', () => {
  it('gives the element holding the focus inside the shadow roots, the body when none holds it', () => {
    const host = container('<x-host></x-host>').firstElementChild!;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<input id="inner">';
    expect(activeElement()).toBe(document.body);

    root.querySelector('input')!.focus();
    expect(document.activeElement).toBe(host);
    expect(activeElement()).toBe(root.querySelector('input'));
    expect(activeElement(root)).toBe(root.querySelector('input'));
  });

  it('gives a component holding the focus itself inside the shadow root of another one', () => {
    const outer = container('<x-host></x-host>').firstElementChild!.attachShadow({ mode: 'open' });
    outer.innerHTML = '<x-button tabindex="0"></x-button>';
    const button = outer.firstElementChild!;
    button.attachShadow({ mode: 'open' }).innerHTML = '<span>label</span>';

    expect(focus(button)).toBe(true);
    expect(activeElement()).toBe(button);
    expect(activeElement(button.shadowRoot!)).toBeNull();
  });
});

describe('focus', () => {
  it('focuses the elements the browser focuses, by their nature or a tabindex', () => {
    container('<button id="button">b</button><a id="link" href="#">l</a><input id="input"><div id="div" tabindex="-1">d</div>');

    for (const id of ['button', 'link', 'input', 'div']) {
      expect(focus(byId(id))).toBe(true);
      expect(activeElement()).toBe(byId(id));
    }
    // Holding it already, it keeps it
    expect(focus(byId('div'))).toBe(true);
  });

  it('focuses a form with a tabindex and a field named focus, which the browser gives in place of the method', () => {
    container('<form id="form" tabindex="-1"><input id="field"></form>');
    Object.defineProperty(byId('form'), 'focus', { configurable: true, value: byId('field') });
    expect(focus(byId('form'))).toBe(true);
    expect(activeElement()).toBe(byId('form'));
  });

  it('refuses what the browser refuses, which happy-dom focuses', () => {
    container([
      '<style>.none { display: none }</style>',
      '<div id="div">no tabindex</div><a id="anchor">no href</a><button id="disabled" disabled>d</button>',
      '<button id="hidden" hidden>h</button><div hidden><button id="in-hidden">h</button></div>',
      '<div inert><button id="in-inert">i</button></div><button id="none" class="none">n</button>',
      '<fieldset disabled><input id="in-fieldset"></fieldset>'
    ].join(''));

    for (const id of ['div', 'anchor', 'disabled', 'hidden', 'in-hidden', 'in-inert', 'none', 'in-fieldset']) {
      expect(focus(byId(id)), id).toBe(false);
    }
    expect(activeElement()).toBe(document.body);
    expect(focus(document.createElement('button'))).toBe(false);
    expect(focus(container('<x-other tabindex="0"></x-other>').appendChild(document.createElementNS('urn:other', 'other')))).toBe(false);
  });

  it('refuses the elements of a shadow root whose host is hidden, inert or not rendered, of a slot inside one, and the children assigned to no slot', () => {
    const element = container('<x-a hidden></x-a><x-b inert></x-b><x-c style="display: none"></x-c><x-d><button id="slotted">s</button></x-d><x-e><button id="unassigned" slot="none">u</button></x-e>');
    for (const host of Array.from(element.children)) {
      host.attachShadow({ mode: 'open' }).innerHTML = host.localName === 'x-d' ? '<div hidden><slot></slot></div>' : '<button>b</button><slot></slot>';
    }

    for (const host of Array.from(element.children).slice(0, 3)) {
      expect(focus(host.shadowRoot!.querySelector('button')!), host.localName).toBe(false);
    }
    expect(focus(byId('slotted'))).toBe(false);
    expect(focus(byId('unassigned'))).toBe(false);
    expect(focus(element.querySelector('x-e')!.shadowRoot!.querySelector('button')!)).toBe(true);
  });

  it('refuses the children assigned to a slot not rendered, which happy-dom tells shown, and reads a host or a slot with display: contents through its parent', () => {
    const element = container([
      '<x-boxed><button id="in-hidden-box">b</button></x-boxed>',
      '<x-slot><button id="in-hidden-slot">s</button></x-slot>',
      '<x-contents style="display: contents"></x-contents>',
      '<div style="display: none"><x-hidden-contents style="display: contents"></x-hidden-contents></div>'
    ].join(''));
    const [boxed, slot, contents, hidden] = [...Array.from(element.children).slice(0, 3), element.querySelector('x-hidden-contents')!];
    boxed.attachShadow({ mode: 'open' }).innerHTML = '<div style="display: none"><slot></slot></div>';
    slot.attachShadow({ mode: 'open' }).innerHTML = '<slot style="display: none"></slot>';
    contents.attachShadow({ mode: 'open' }).innerHTML = '<button>c</button>';
    hidden.attachShadow({ mode: 'open' }).innerHTML = '<button>h</button>';

    expect(focus(byId('in-hidden-box'))).toBe(false);
    expect(focus(byId('in-hidden-slot'))).toBe(false);
    expect(focus(hidden.shadowRoot!.querySelector('button')!)).toBe(false);
    expect(focus(contents.shadowRoot!.querySelector('button')!)).toBe(true);
  });

  it('focuses the elements of a shadow root and the elements assigned to its slots', () => {
    const element = container('<x-host><button id="slotted">s</button></x-host>');
    const root = element.firstElementChild!.attachShadow({ mode: 'open' });
    root.innerHTML = '<div><slot></slot></div><button>b</button>';

    expect(focus(root.querySelector('button')!)).toBe(true);
    expect(activeElement()).toBe(root.querySelector('button'));
    expect(focus(byId('slotted'))).toBe(true);
  });

  it('gives the focus a component delegates to its first element with autofocus, else the first one the Tab key reaches', () => {
    const first = defineComponent('<span>t</span><input id="first"><input id="second">', { delegatesFocus: true });
    const autofocus = defineComponent('<input><button autofocus tabindex="-1">a</button>', { delegatesFocus: true });
    const element = container(`<${first}></${first}><${autofocus}></${autofocus}>`);
    const [firstHost, autofocusHost] = Array.from(element.children);

    expect(focus(firstHost)).toBe(true);
    expect(activeElement()).toBe(firstHost.shadowRoot!.querySelector('#first'));
    // An element of its shadow root holding the focus keeps it
    (firstHost.shadowRoot!.querySelector('#second') as HTMLElement).focus();
    expect(focus(firstHost)).toBe(true);
    expect(activeElement()).toBe(firstHost.shadowRoot!.querySelector('#second'));

    expect(focus(autofocusHost)).toBe(true);
    expect(activeElement()).toBe(autofocusHost.shadowRoot!.querySelector('button'));
  });

  it('refuses a component delegating the focus to nothing, or hidden', () => {
    const empty = defineComponent('<span>nothing</span>', { delegatesFocus: true });
    const element = container(`<${empty}></${empty}><${empty} hidden></${empty}>`);

    expect(focus(element.children[0])).toBe(false);
    expect(focus(element.children[1])).toBe(false);
  });

  it('reads the delegation from the shadow root, and not from a component declaring other options or none', () => {
    const delegating = container('<x-native></x-native>').firstElementChild!;
    const root = delegating.attachShadow({ mode: 'open' });
    root.innerHTML = '<input>';
    vi.spyOn(root, 'delegatesFocus', 'get').mockReturnValue(true);
    expect(focus(delegating)).toBe(true);
    expect(activeElement()).toBe(root.querySelector('input'));

    const options = defineComponent('<input>', { slotAssignment: 'named' });
    const none = defineComponent('<input>', null);
    const element = container(`<${options} tabindex="0"></${options}><${none}></${none}>`);
    expect(focus(element.children[0])).toBe(true);
    expect(activeElement()).toBe(element.children[0]);
    expect(focus(element.children[1])).toBe(false);
  });

  it('tells whether the element holds the focus once the listeners of the focus ran', () => {
    container('<button id="a">a</button><button id="b">b</button>');
    byId('a').addEventListener('focus', () => byId('b').focus());

    expect(focus(byId('a'))).toBe(false);
    expect(activeElement()).toBe(byId('b'));
  });

  it('does not warn for a document taking the focus with the element, as the frame a spec file runs in', () => {
    container('<button id="a">a</button>');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let held = false;
    vi.spyOn(document, 'hasFocus').mockImplementation(() => held);
    byId('a').addEventListener('focus', () => held = true);

    expect(focus(byId('a'))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns once when the document does not hold the focus', () => {
    container('<button id="a">a</button><button id="b">b</button>');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const hasFocus = vi.spyOn(document, 'hasFocus');

    focus(byId('a'));
    expect(warn).not.toHaveBeenCalled();

    hasFocus.mockReturnValue(false);
    focus(byId('b'));
    focus(byId('a'));
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toContain('document.hasFocus() is false');
  });
});

describe('blur', () => {
  it('takes the focus away from the element holding it, dispatching blur and focusout', () => {
    container('<input id="input">');
    const events = new Array<string>();
    byId('input').addEventListener('blur', () => events.push('blur'));
    byId('input').addEventListener('focusout', () => events.push('focusout'));
    focus(byId('input'));

    blur();
    expect(events).toEqual(['blur', 'focusout']);
    expect(activeElement()).toBe(document.body);
    // Nothing holds it any longer
    blur();
    expect(events).toEqual(['blur', 'focusout']);
  });

  it('takes away only the focus the element given holds, its own or the one of its shadow root', () => {
    const element = container('<input id="input"><button id="other">o</button><x-host></x-host>');
    const root = element.querySelector('x-host')!.attachShadow({ mode: 'open' });
    root.innerHTML = '<input>';
    focus(byId('input'));

    blur(byId('other'));
    expect(activeElement()).toBe(byId('input'));
    blur(document.createElement('input'));
    expect(activeElement()).toBe(byId('input'));
    blur(byId('input'));
    expect(activeElement()).toBe(document.body);

    focus(root.querySelector('input')!);
    blur(element.querySelector('x-host')!);
    expect(activeElement()).toBe(document.body);
  });

  it('does nothing when the document has no active element', () => {
    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);

    expect(() => blur()).not.toThrow();
  });
});
