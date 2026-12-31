// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { collectTabbables, deepActiveElement, isDisabled, isDisabledByFieldset, isFocusable, isHiddenOrInert, isRendered, readActiveElement } = await import('./tabbable.util');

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

  it('leaves out what a host or a slot not rendered shows, which happy-dom tells shown past a shadow root or a slot', () => {
    const element = container([
      '<x-hidden style="display: none"></x-hidden>',
      '<x-boxed><button id="in-hidden-box">b</button></x-boxed>',
      '<x-slot><button id="in-hidden-slot">s</button></x-slot>',
      '<x-contents style="display: contents"></x-contents>'
    ].join(''));
    const [hidden, boxed, slot, contents] = Array.from(element.children);
    hidden.attachShadow({ mode: 'open' }).innerHTML = '<button id="in-hidden-host">h</button>';
    boxed.attachShadow({ mode: 'open' }).innerHTML = '<div style="display: none"><slot></slot></div>';
    slot.attachShadow({ mode: 'open' }).innerHTML = '<slot style="display: none"></slot>';
    contents.attachShadow({ mode: 'open' }).innerHTML = '<button id="in-contents-host">c</button>';

    expect(names(collectTabbables(element))).toEqual(['in-contents-host']);
    expect(collectTabbables(hidden)).toEqual([]);
  });

  it('goes through a slot forwarded into the slot of another component, leaving out what it shows when hidden, inert or not rendered', () => {
    const element = container([
      '<button id="a">a</button>',
      '<x-outer id="shown"><button id="forwarded">f</button></x-outer>',
      '<x-outer id="none"><button id="in-display-none">n</button></x-outer>',
      '<x-outer id="hidden"><button id="in-hidden">h</button></x-outer>',
      '<x-outer id="inert"><button id="in-inert">i</button></x-outer>',
      '<x-outer id="empty"></x-outer>',
      '<button id="z">z</button>'
    ].join(''));
    const forwards: Record<string, string> = {
      shown: '<button id="before">b</button><slot></slot>',
      none: '<slot style="display: none"></slot>',
      hidden: '<slot hidden></slot>',
      inert: '<slot inert></slot>',
      empty: '<slot><button id="fallback">f</button></slot>'
    };
    for (const outer of Array.from(element.querySelectorAll('x-outer'))) {
      const root = outer.attachShadow({ mode: 'open' });
      root.innerHTML = `<x-inner>${forwards[outer.id]}</x-inner>`;
      root.firstElementChild!.attachShadow({ mode: 'open' }).innerHTML = '<button id="inner-first">1</button><slot></slot><button id="inner-last">2</button>';
    }

    expect(names(collectTabbables(element))).toEqual([
      'a',
      'inner-first', 'before', 'forwarded', 'inner-last',
      'inner-first', 'inner-last',
      'inner-first', 'inner-last',
      'inner-first', 'inner-last',
      'inner-first', 'fallback', 'inner-last',
      'z'
    ]);
  });

  it('lists the element given where the tree holds it, tabbable or not', () => {
    const element = container('<button id="a">a</button><h2 id="title" tabindex="-1">t</h2><span id="plain">p</span><button id="b">b</button>');
    const outside = document.body.appendChild(document.createElement('button'));

    expect(names(collectTabbables(element, { including: element.querySelector('#title') }))).toEqual(['a', 'title', 'b']);
    expect(names(collectTabbables(element, { including: element.querySelector('#plain') }))).toEqual(['a', 'plain', 'b']);
    expect(names(collectTabbables(element, { including: outside }))).toEqual(['a', 'b']);
    expect(names(collectTabbables(element, { including: null }))).toEqual(['a', 'b']);
  });

  it('lists the elements with autofocus the browser can focus when asked to, the ones the Tab key does not reach too', () => {
    const element = container([
      '<button id="a">a</button><h2 id="title" tabindex="-1" autofocus>t</h2><h2 id="other" tabindex="-1">o</h2>',
      '<p id="text" autofocus>p</p><button id="off" autofocus disabled>d</button><div hidden><h2 id="hidden" tabindex="-1" autofocus>h</h2></div>',
      '<input id="b" autofocus />'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['a', 'b']);
    expect(names(collectTabbables(element, { autofocus: false }))).toEqual(['a', 'b']);
    expect(names(collectTabbables(element, { autofocus: true }))).toEqual(['a', 'title', 'b']);
  });

  it('lists the elements of SVG the Tab key reaches: its links and the ones with a tabindex, whatever hidden or inert they have', () => {
    const element = container([
      '<button id="a">a</button>',
      '<svg><a id="link" href="#x"><text>l</text></a><a id="xlink" xlink:href="#y"></a><a id="anchor"></a><g id="group" tabindex="0"></g>',
      '<g id="skipped" tabindex="-1" autofocus></g><g id="plain"></g><g hidden><a id="shown" href="#z"></a></g><a id="active" href="#z" inert></a></svg>',
      '<button id="b">b</button>'
    ].join(''));
    // An element of another namespace has no focus method: a tabindex does not make it one the Tab key reaches
    element.appendChild(document.createElementNS('http://example.com/ns', 'other')).setAttribute('tabindex', '0');

    expect(names(collectTabbables(element))).toEqual(['a', 'link', 'xlink', 'group', 'shown', 'active', 'b']);
    expect(names(collectTabbables(element, { autofocus: true }))).toEqual(['a', 'link', 'xlink', 'group', 'skipped', 'shown', 'active', 'b']);
    expect(names(collectTabbables(element, { including: element.querySelector('#plain') }))).toEqual(['a', 'link', 'xlink', 'group', 'plain', 'shown', 'active', 'b']);
  });

  it('leaves out the elements SVG never renders, with what they hold: a <defs>, a <symbol>, a <clipPath>, a <mask>, a <pattern>, a <marker>, a gradient, a <filter>', () => {
    const element = container([
      '<svg>',
      '<defs id="defs" tabindex="0"><a id="in-defs" href="#x"><circle r="5"></circle></a><g><g id="deep" tabindex="0"></g></g></defs>',
      '<symbol id="symbol" tabindex="0"><g id="in-symbol" tabindex="0"></g></symbol>',
      '<clipPath id="clip" tabindex="0"><rect id="in-clip" tabindex="0"></rect></clipPath>',
      '<mask id="mask" tabindex="0"><a id="in-mask" xlink:href="#x"></a></mask>',
      '<pattern id="pattern" tabindex="0"><rect id="in-pattern" tabindex="0"></rect></pattern>',
      '<marker id="marker" tabindex="0"><rect id="in-marker" tabindex="0"></rect></marker>',
      '<linearGradient id="linear" tabindex="0"></linearGradient><radialGradient id="radial" tabindex="0"></radialGradient>',
      '<filter id="filter" tabindex="0"><feBlend id="in-filter" tabindex="0"></feBlend></filter>',
      '<use href="#in-defs"></use><g id="shown" tabindex="0"></g>',
      '</svg>',
      '<button id="ok">OK</button>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['shown', 'ok']);
    expect(names(collectTabbables(element, { autofocus: true }))).toEqual(['shown', 'ok']);
    // The element holding the focus is listed where it is, whatever it is
    expect(names(collectTabbables(element, { including: element.querySelector('#deep') }))).toEqual(['deep', 'shown', 'ok']);
  });

  it('lists an element of MathML with a tabindex, never its <a>, which takes no focus', () => {
    const element = container('<button id="ok">OK</button>');
    // happy-dom has no MathMLElement: the elements get the focus method and the tabIndex the browser gives them
    const math = (name: string, id: string, attributes: Record<string, string>, parent: Element = element): Element => {
      const node = Object.assign(document.createElementNS('http://www.w3.org/1998/Math/MathML', name), { focus: () => undefined, tabIndex: Number(attributes.tabindex ?? -1) });
      node.id = id;
      Object.entries(attributes).forEach(([attribute, value]) => node.setAttribute(attribute, value));
      return parent.appendChild(node);
    };

    math('a', 'link', { href: '#x' });
    math('mi', 'tab', { tabindex: '0' });
    math('a', 'both', { href: '#x', tabindex: '0' });
    // An element named like one SVG never renders, in another namespace, hides nothing
    math('mi', 'in-math-defs', { tabindex: '0' }, math('defs', 'math-defs', {}));

    expect(names(collectTabbables(element))).toEqual(['ok', 'tab', 'both', 'in-math-defs']);
  });

  it('lists the radio of each group the Tab key reaches: the one focused, else the one checked, else the first one, or the last one backward', () => {
    const element = container([
      '<input type="radio" name="size" id="s1" /><input type="radio" name="size" id="s2" checked /><input type="radio" name="size" id="s3" />',
      '<input type="radio" name="color" id="c1" /><input type="radio" name="color" id="c2" />',
      '<input type="radio" id="lone1" /><input type="radio" id="lone2" />',
      '<form><input type="radio" name="size" id="form-size" /><input type="radio" name="size" id="form-size2" /></form>',
      '<div id="host"></div><button id="last">l</button>'
    ].join(''));
    element.querySelector('#host')!.attachShadow({ mode: 'open' }).innerHTML = '<input type="radio" name="size" id="shadow-size" />';

    expect(names(collectTabbables(element))).toEqual(['s2', 'c1', 'lone1', 'lone2', 'form-size', 'shadow-size', 'last']);
    expect(names(collectTabbables(element, { backward: true }))).toEqual(['s2', 'c2', 'lone1', 'lone2', 'form-size2', 'shadow-size', 'last']);
    expect(names(collectTabbables(element, { including: element.querySelector('#s3') }))).toEqual(['s3', 'c1', 'lone1', 'lone2', 'form-size', 'shadow-size', 'last']);
  });

  it('goes through a form with a field named children, which the browser gives in place of its children', () => {
    const element = container('<form><input id="adults" name="adults" /><p><input id="children" name="children" /></p><button id="search">s</button></form>');
    // happy-dom keeps the children of the form
    Object.defineProperty(element.firstElementChild!, 'children', { value: element.querySelector('#children') });

    expect(names(collectTabbables(element))).toEqual(['adults', 'children', 'search']);
  });

  it('goes through a form with fields named like the members leading to its content, and read of an element', () => {
    const element = container('<form><input id="adults" /><fieldset><input id="guests" /></fieldset></form><button id="search">s</button>');
    const form = element.firstElementChild!;
    for (const name of ['firstElementChild', 'nextElementSibling', 'shadowRoot', 'matches', 'closest', 'tabIndex', 'checkVisibility', 'scrollWidth']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    expect(names(collectTabbables(element))).toEqual(['adults', 'guests', 'search']);
    expect(isDisabledByFieldset(element.querySelector('#guests')!)).toBe(false);
  });

  it('tells whether an element is hidden through a form with fields named like the members leading out of it', () => {
    const element = container('<section hidden><form><input id="guests" /></form></section>');
    const field = element.querySelector('#guests')!;
    const form = element.querySelector('form')!;
    for (const name of ['parentElement', 'shadowRoot', 'hasAttribute']) {
      Object.defineProperty(form, name, { configurable: true, value: field });
    }

    expect(isHiddenOrInert(field)).toBe(true);
    expect(isHiddenOrInert(field, form)).toBe(false);
  });

  it('leaves out a host delegating its focus, whose shadow root holds the elements reached', () => {
    const element = container('<x-button id="host" tabindex="0"></x-button>');
    const root = element.firstElementChild!.attachShadow({ mode: 'open', delegatesFocus: true });
    root.innerHTML = '<button id="inner">b</button>';
    // happy-dom drops the option
    Object.defineProperty(root, 'delegatesFocus', { value: true });

    expect(names(collectTabbables(element))).toEqual(['inner']);
  });

  it('leaves out what a host or a slot with a negative tabindex shows, unless the element given is in it', () => {
    const element = container([
      '<x-a id="minus" tabindex="-1"><button id="slotted">s</button></x-a>',
      '<x-a id="invalid" tabindex="none"><button id="valid">v</button></x-a>',
      '<div tabindex="-1"><button id="plain">p</button></div>'
    ].join(''));
    const [minus, invalid] = element.children;
    minus.attachShadow({ mode: 'open' }).innerHTML = '<button id="a">a</button><input id="auto" autofocus /><slot></slot>';
    invalid.attachShadow({ mode: 'open' }).innerHTML = '<slot tabindex="-1" name="none"><button id="fallback">f</button></slot><slot></slot>';

    expect(names(collectTabbables(element))).toEqual(['valid', 'plain']);
    expect(names(collectTabbables(element, { including: minus.querySelector('#slotted') }))).toEqual(['a', 'auto', 'slotted', 'valid', 'plain']);
    expect(names(collectTabbables(element, { including: minus }))).toEqual(['minus', 'a', 'auto', 'slotted', 'valid', 'plain']);
    expect(names(collectTabbables(element, { autofocus: true }))).toEqual(['auto', 'valid', 'plain']);
  });

  it('lists an element that scrolls and holds nothing to reach, which the browser scrolls with the keys', () => {
    const element = container([
      '<div id="vertical" style="overflow-y: auto"><h2 tabindex="-1">t</h2></div><div id="horizontal" style="overflow-x: scroll">t</div>',
      '<div id="holding" style="overflow: auto"><button id="button">b</button></div>',
      '<div id="clipped" style="overflow: hidden">t</div><div id="across" style="overflow-x: auto; overflow-y: hidden">t</div>',
      '<div id="short" style="overflow: auto">t</div><div id="negative" style="overflow: auto" tabindex="-1">t</div>'
    ].join(''));
    for (const id of ['vertical', 'holding', 'clipped', 'across', 'negative']) {
      Object.defineProperty(element.querySelector(`#${id}`)!, 'scrollHeight', { value: 100 });
    }
    Object.defineProperty(element.querySelector('#horizontal')!, 'scrollWidth', { value: 100 });

    expect(names(collectTabbables(element))).toEqual(['vertical', 'horizontal', 'button']);
    expect(['vertical', 'holding'].map(id => isFocusable(element.querySelector<HTMLElement>(`#${id}`)!))).toEqual([true, false]);
    // Listed for the focus it holds, or for its `autofocus`, a heading the Tab key does not reach leaves the element listed
    const heading = element.querySelector('h2')!;
    heading.id = 'heading';
    heading.setAttribute('autofocus', '');
    expect(names(collectTabbables(element, { including: heading }))).toEqual(['vertical', 'heading', 'horizontal', 'button']);
    expect(names(collectTabbables(element, { autofocus: true }))).toEqual(['vertical', 'heading', 'horizontal', 'button']);
    expect(names(collectTabbables(element, { including: element.querySelector('#vertical') }))).toEqual(['vertical', 'horizontal', 'button']);
  });

  it('lists the innermost of the elements that scroll nested in one another, each one looked at once', () => {
    const element = container(`${'<pre style="overflow-y: auto">'.repeat(12)}t${'</pre>'.repeat(12)}`);
    const scrollers = [...element.querySelectorAll('pre')];
    const read = vi.fn(() => 100);
    scrollers.forEach(scroller => Object.defineProperty(scroller, 'scrollHeight', { get: read }));
    scrollers[11].id = 'innermost';

    expect(names(collectTabbables(element))).toEqual(['innermost']);
    expect(read.mock.calls.length).toBeLessThanOrEqual(12);
  });

  it('lists an <embed>, and an <object> showing a document or having a tabindex', () => {
    const element = container('<object id="image"></object><object id="document"></object><object id="tabindex" tabindex="0"></object><embed id="embed" />');
    Object.defineProperty(element.querySelector('#image')!, 'contentWindow', { value: null });
    Object.defineProperty(element.querySelector('#document')!, 'contentWindow', { value: window });

    expect(names(collectTabbables(element))).toEqual(['document', 'tabindex', 'embed']);
  });

  it('leaves out the links of an editable text, of HTML and SVG, which take no focus there', () => {
    const element = container([
      '<div id="text" contenteditable="true"><a id="edited" href="#">e</a><svg><a id="svg" href="#"></a></svg><button id="button">b</button><a id="tabindex" href="#" tabindex="0">t</a>',
      '<span contenteditable="false"><a id="island" href="#">i</a></span></div>',
      '<a id="outside" href="#">o</a>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['text', 'button', 'tabindex', 'island', 'outside']);
  });

  it('keeps the controls and the links of an editable text that are not edited with it', () => {
    const element = container([
      '<div id="text" contenteditable="true"><button id="locked" contenteditable="false">b</button><input id="field" contenteditable="true" />',
      '<a id="link" href="#" contenteditable="false">l</a><a id="edited" href="#" contenteditable="true">l</a></div>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['text', 'locked', 'field', 'link']);
  });

  it('leaves out an editable text inside another one, whose text it is, but in a part not editable', () => {
    const element = container([
      '<div id="text" contenteditable="true"><b id="nested" contenteditable="plaintext-only">n</b><b id="tabindex" contenteditable tabindex="0">t</b>',
      '<span contenteditable="false"><b id="island" contenteditable="true">i</b></span></div>'
    ].join(''));

    expect(names(collectTabbables(element))).toEqual(['text', 'tabindex', 'island']);
  });

  it('reads the shadow root of a container that has one', () => {
    const element = container('<button id="light">l</button>');
    element.attachShadow({ mode: 'open' }).innerHTML = '<button id="shadow">s</button>';

    expect(names(collectTabbables(element))).toEqual(['shadow']);
  });
});

describe('isRendered', () => {
  it('tells an element rendered unless it, or an ancestor, has display: none, true where checkVisibility is missing', () => {
    const element = container('<p id="shown"></p><div style="display: none"><p id="inside"></p></div><p id="unchecked" style="display: none"></p>');
    Object.defineProperty(element.querySelector('#unchecked'), 'checkVisibility', { value: undefined });

    expect(Array.from(element.querySelectorAll('p'), isRendered)).toEqual([true, false, true]);
  });

  it('tells an element with display: contents rendered when its parent in the flat tree is: its slot, its parent, else the host', () => {
    const element = container([
      '<x-card><span id="assigned" slot="hidden" style="display: contents"></span></x-card>',
      '<span id="parent" style="display: contents"></span>',
      '<div style="display: none"><span id="hidden" style="display: contents"></span></div>'
    ].join(''));
    const card = element.firstElementChild!.attachShadow({ mode: 'open' });
    card.innerHTML = '<slot></slot><div style="display: none"><slot name="hidden"></slot></div>';
    const [slot, hiddenSlot] = Array.from(card.querySelectorAll('slot'));
    const detached = document.createElement('span');
    detached.style.display = 'contents';

    const assigned = element.querySelector('#assigned')!;
    // happy-dom has no `assignedSlot`, which the browser gives
    expect(isRendered(assigned)).toBe(true);
    Object.defineProperty(assigned, 'assignedSlot', { value: hiddenSlot });

    expect([isRendered(assigned), isRendered(element.querySelector('#parent')!), isRendered(element.querySelector('#hidden')!)]).toEqual([false, true, false]);
    expect([isRendered(slot), isRendered(hiddenSlot), isRendered(detached)]).toEqual([true, false, false]);
  });
});

describe('isHiddenOrInert', () => {
  it('tells an element in a hidden or inert HTML element hidden, along the slots and the hosts happy-dom does not cross', () => {
    const element = container([
      '<button id="shown">s</button><div hidden><button id="in-hidden">h</button></div><button id="inert" inert>i</button>',
      '<svg hidden><a id="svg" href="#x"></a></svg>',
      '<x-card><button id="slotted">s</button><button id="in-hidden-slot" slot="hidden">h</button><button id="unassigned" slot="none">u</button></x-card>'
    ].join(''));
    const card = element.querySelector('x-card')!.attachShadow({ mode: 'open' });
    card.innerHTML = '<div inert><button id="in-shadow">i</button></div><slot></slot><slot name="hidden" hidden></slot>';

    expect(['shown', 'in-hidden', 'inert', 'svg', 'slotted', 'in-hidden-slot', 'unassigned'].map(id => isHiddenOrInert(element.querySelector(`#${id}`)!))).toEqual([false, true, true, false, false, true, true]);
    expect(isHiddenOrInert(card.querySelector('#in-shadow')!)).toBe(true);
  });

  it('tells hidden an element whose slot, or a host above it, is not rendered, which happy-dom tells shown', () => {
    const element = container('<x-boxed><button id="in-box">b</button></x-boxed><x-host style="display: none"></x-host><x-forward><button id="forwarded">f</button></x-forward>');
    const [boxed, host, forward] = Array.from(element.children);
    boxed.attachShadow({ mode: 'open' }).innerHTML = '<div style="display: none"><slot></slot></div>';
    host.attachShadow({ mode: 'open' }).innerHTML = '<button id="in-host">h</button>';
    const outer = forward.attachShadow({ mode: 'open' });
    outer.innerHTML = '<x-inner><slot></slot></x-inner>';
    outer.firstElementChild!.attachShadow({ mode: 'open' }).innerHTML = '<div style="display: none"><slot></slot></div>';

    expect(isHiddenOrInert(element.querySelector('#in-box')!)).toBe(true);
    expect(isHiddenOrInert(host.shadowRoot!.querySelector('#in-host')!)).toBe(true);
    expect(isHiddenOrInert(element.querySelector('#forwarded')!)).toBe(true);
    expect(isHiddenOrInert(document.createElement('button'))).toBe(false);
  });

  it('reads the ancestors below the container given only, the host of the slot the element is assigned to included', () => {
    const element = container('<div hidden><x-list><button id="item">i</button><button id="boxed" slot="boxed">b</button></x-list></div>');
    const list = element.querySelector('x-list')!;
    list.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot><div style="display: none"><slot name="boxed"></slot></div>';

    expect(isHiddenOrInert(element.querySelector('#item')!, list)).toBe(false);
    expect(isHiddenOrInert(element.querySelector('#item')!)).toBe(true);
    expect(isHiddenOrInert(element.querySelector('#boxed')!, list)).toBe(true);
  });

  it('reads the assignedSlot the browser gives', () => {
    const element = container('<x-card><button id="a">a</button><button id="b">b</button></x-card>');
    const card = element.firstElementChild!.attachShadow({ mode: 'open' });
    card.innerHTML = '<slot></slot><div style="display: none"><slot name="hidden"></slot></div>';
    const [a, b] = Array.from(element.querySelectorAll('button'));
    // happy-dom assigns both to the default slot: the browser's `assignedSlot` is the one read
    Object.defineProperty(a, 'assignedSlot', { value: card.querySelector('slot[name="hidden"]') });
    Object.defineProperty(b, 'assignedSlot', { value: null });

    expect([isHiddenOrInert(a), isHiddenOrInert(b)]).toEqual([true, true]);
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

describe('isDisabledByFieldset', () => {
  it('tells the form controls a disabled fieldset holds outside of its first legend, an outer one disabling those of the legend', () => {
    const element = container([
      '<fieldset disabled><legend><input id="legend" /></legend><legend><input id="second" /></legend><select id="select"></select><a id="link" href="#">x</a>',
      '<fieldset disabled><legend><button id="nested">n</button></legend></fieldset></fieldset><textarea id="outside"></textarea>'
    ].join(''));

    const disabled = Array.from(element.querySelectorAll('[id]'), item => [item.id, isDisabledByFieldset(item)]);
    expect(disabled).toEqual([['legend', false], ['second', true], ['select', true], ['link', false], ['nested', true], ['outside', false]]);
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

  it('gives a shadow host holding the focus itself inside the shadow root of another component', () => {
    const element = container('<x-dialog></x-dialog>');
    const outer = element.firstElementChild!.attachShadow({ mode: 'open' });
    outer.innerHTML = '<x-button tabindex="0"></x-button>';
    const button = outer.firstElementChild as HTMLElement;
    const inner = button.attachShadow({ mode: 'open' });
    inner.innerHTML = '<span>label</span>';

    button.focus();
    expect(deepActiveElement()).toBe(button);
    expect(deepActiveElement(outer)).toBe(button);
    // A shadow root not holding the focus has no active element
    expect(deepActiveElement(inner)).toBeNull();
    expect(readActiveElement(inner)).toBeNull();
    expect(readActiveElement(document.createElement('div'))).toBeNull();
  });
});
