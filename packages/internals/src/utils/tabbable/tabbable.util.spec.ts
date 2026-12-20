// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { collectTabbables, deepActiveElement, isDisabled, isDisabledByFieldset } = await import('./tabbable.util');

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
  });
});
