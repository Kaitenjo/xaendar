// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { collectTabbables, deepActiveElement, isDisabled } = await import('./tabbable.utils');

/**
 * Creates a container in the body holding the HTML given.
 */
function container(html: string): HTMLElement {
  const element = document.body.appendChild(document.createElement('div'));
  element.innerHTML = html;
  return element;
}

/**
 * Gives the ids of elements, or their tag names when they have none.
 */
const names = (elements: Element[]) => elements.map(element => element.id || element.localName);

afterEach(() => {
  document.body.replaceChildren();
});

describe('collectTabbables', () => {
  it('collects the elements the Tab key reaches, in the order of the document', () => {
    const element = container([
      '<a id="link" href="#">a</a><a id="anchor">no href</a>',
      '<button id="button">b</button><button id="disabled" disabled>d</button>',
      '<input id="text" /><input id="hidden-input" type="hidden" />',
      '<select id="select"></select><textarea id="area"></textarea>',
      '<span id="span">not focusable</span><span id="tabindex" tabindex="0">t</span><span id="negative" tabindex="-1">n</span>',
      '<div id="editable" contenteditable="true"></div><div id="not-editable" contenteditable="false"></div>',
      '<p><button id="nested">n</button></p>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['link', 'button', 'text', 'select', 'area', 'tabindex', 'editable', 'nested']);
  });

  it('leaves out the form controls a disabled fieldset disables, but the ones of its first legend and the links', () => {
    const element = container([
      '<button id="a">a</button>',
      '<fieldset disabled><legend><button id="legend">l</button></legend><button id="b">b</button><input id="c" /><a id="link" href="#">x</a>',
      '<fieldset><legend><button id="nested">n</button></legend></fieldset></fieldset>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['a', 'legend', 'link']);
  });

  it('leaves out a hidden or inert element with all its content', () => {
    const element = container('<div hidden><button id="a">a</button></div><div inert><button id="b">b</button></div><button id="c" hidden>c</button><button id="d">d</button>');

    expect(names(collectTabbables(element))).toEqual(['d']);
  });

  it('leaves out an element the browser does not render, or renders with visibility: hidden', () => {
    const element = container('<button id="a">a</button><button id="b">b</button>');
    const visibility = vi.fn((options?: CheckVisibilityOptions) => options?.visibilityProperty !== true || options.checkVisibilityCSS !== true);
    Object.defineProperty(element.lastElementChild!, 'checkVisibility', { value: visibility });
    Object.defineProperty(element.firstElementChild!, 'checkVisibility', { value: () => true });

    expect(names(collectTabbables(element))).toEqual(['a']);
    expect(visibility).toHaveBeenCalledOnce();
  });

  it('goes into the shadow roots of the components and through their slots, to the assigned elements or the fallback content', () => {
    const element = container('<x-card><button id="slotted" slot="actions">s</button></x-card><x-empty></x-empty>');
    const card = element.firstElementChild!.attachShadow({ mode: 'open' });
    card.innerHTML = '<button id="inner">i</button><slot name="actions"><button id="fallback">f</button></slot>';
    const empty = element.lastElementChild!.attachShadow({ mode: 'open' });
    empty.innerHTML = '<slot><button id="default">d</button></slot>';

    expect(names(collectTabbables(element))).toEqual(['inner', 'slotted', 'default']);
  });

  it('reads the shadow root of a container that has one', () => {
    const element = container('<button id="light">l</button>');
    element.attachShadow({ mode: 'open' }).innerHTML = '<button id="shadow">s</button>';

    expect(names(collectTabbables(element))).toEqual(['shadow']);
  });
});

describe('isDisabled', () => {
  it('reads the disabled of a form control, and the input disabled of a component, whose property is a signal', () => {
    const element = container('<button id="a" disabled>a</button><button id="b">b</button><x-field id="c" tabindex="0"></x-field><x-field id="d" tabindex="0"></x-field><x-field id="e" tabindex="0"></x-field>');
    const disabled = new Signal.State(true);
    Object.defineProperty(element.querySelector('#c'), 'disabled', { value: () => disabled.get() });
    Object.defineProperty(element.querySelector('#d'), 'disabled', { value: () => false });

    expect([...element.children].map(isDisabled)).toEqual([true, false, true, false, false]);
    expect(names(collectTabbables(element))).toEqual(['b', 'd', 'e']);
  });

  it('reads the signal untracked', () => {
    const element = container('<x-field></x-field>').firstElementChild!;
    const disabled = new Signal.State(true);
    Object.defineProperty(element, 'disabled', { value: () => disabled.get() });
    const computed = new Signal.Computed(() => isDisabled(element));

    expect(computed.get()).toBe(true);
    expect(Signal.subtle.introspectSources(computed)).toEqual([]);
  });
});

describe('deepActiveElement', () => {
  it('gives the element holding the focus inside the shadow roots of the components holding it', () => {
    const element = container('<x-card></x-card><button id="outer">o</button>');
    const root = element.firstElementChild!.attachShadow({ mode: 'open' });
    root.innerHTML = '<button id="inner">i</button>';

    (element.lastElementChild as HTMLElement).focus();
    expect(deepActiveElement()?.id).toBe('outer');

    (root.firstElementChild as HTMLElement).focus();
    expect(deepActiveElement()?.id).toBe('inner');
    expect(deepActiveElement(root)?.id).toBe('inner');
  });
});
