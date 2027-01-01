// @vitest-environment happy-dom
import { effect } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import type { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_EXTENDS, INTERNAL_SELECTOR } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import { _addAppliedDirective } from '../../utils/applied-directives/applied-directives.util';
import { _scope, EMPTY_LAYOUT } from '../../utils/context/context.util';
import { _setElementRef } from '../../utils/element-refs/element-refs.util';
import { createScope } from '../../utils/element-scope/element-scope.util';
import { _defineRender } from '../../utils/render-registry/render-registry.util';
import { reportError } from '../../utils/report-error/report-error.util';
import type { QueryDefinition } from '../types/query-definition.type';
import type { QueryMatcher } from '../types/query-matcher.type';
import type { QueryScope } from '../types/query-scope.type';
import { asQuerySignal, CHILDREN_SCOPE, createQuerySignal, DESCENDANTS_SCOPE, ROOT_SCOPE, toMatcher, toRefMatcher } from './query';

vi.mock('../../utils/report-error/report-error.util', () => ({ reportError: vi.fn() }));

loadSignals();

/**
 * The callbacks of the observers the queries share, in the order they were created, so that a test tells them changes
 * as a browser does: happy-dom tells nothing of a node removed from the tree, and calls an observer once for each of
 * the nodes it observes a change reaches.
 */
const observerCallbacks = new Array<MutationCallback>();
const NativeMutationObserver = globalThis.MutationObserver;
globalThis.MutationObserver = class extends NativeMutationObserver {
  constructor(callback: MutationCallback) {
    super(callback);
    observerCallbacks.push(callback);
  }
};

/**
 * Tells the observer shared by the queries looking somewhere that some nodes changed.
 */
function tell(scope: 'Root' | 'Children' | 'Descendants', ...targets: Node[]): void {
  const callback = observerCallbacks.find(({ name }) => name === `update${scope}Queries`)!;
  callback(targets.map(target => ({ target })) as unknown as MutationRecord[], null as unknown as MutationObserver);
}

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

let counter = 0;
function create(render: (element: CustomElement) => void = () => undefined): CustomElement {
  const klass = class extends CustomElement { };
  _defineRender(klass, function (this: CustomElement) {
    render(this);
    return _scope(null, EMPTY_LAYOUT);
  });
  const name = `x-query-signal-${counter++}`;
  customElements.define(name, klass);
  return document.createElement(name) as CustomElement;
}

/**
 * Tells what a query looks for, as the decorators do once per accessor.
 */
function define(matcher: QueryMatcher | string, many = true, scope: QueryScope = ROOT_SCOPE, required?: string): QueryDefinition {
  return { matcher: typeof matcher === 'string' ? toMatcher(matcher) : matcher, many, scope, required };
}

/**
 * A matcher of a selector whose `pick` records each time the query is read.
 */
function recording(selector: string) {
  const pick = vi.fn((elements: Element[]) => elements);
  return { matcher: { selector, description: selector, pick } as QueryMatcher, pick };
}

/**
 * Creates a query signal on a new element, then connects the element to the document.
 */
function connected<Value>(definition: QueryDefinition) {
  const element = create();
  const signal = createQuerySignal<Value>(element, definition);
  document.body.appendChild(element);
  return { element, signal };
}

/**
 * Creates an element whose render adds to its Shadow DOM a slot for each of the given names,
 * the empty string standing for the default slot.
 */
function withSlots(...names: string[]): CustomElement {
  return create(element => element.shadowRoot!.append(...names.map(name => {
    const slot = document.createElement('slot');
    if (name) {
      slot.name = name;
    }
    return slot;
  })));
}

/**
 * Creates an element having the `item` attribute, and the `slot` attribute when a slot is given.
 */
function item(slot?: string): HTMLElement {
  const element = document.createElement('div');
  element.setAttribute('item', '');
  if (slot) {
    element.slot = slot;
  }
  return element;
}

function withMetadata(metadata: unknown): Constructor<HTMLElement> {
  const klass = class Decorated extends CustomElement { };
  Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: metadata });
  return klass;
}

describe('toMatcher', () => {
  it.each(['x-button', 'div', '.card', '#main', '[item]', 'ul > li.active'])('matches the elements themselves with the CSS selector "%s"', selector => {
    expect(toMatcher(selector)).toEqual({ selector, description: selector });
  });

  it('matches the elements with the selector the class is registered with when the target is a component', () => {
    const Button = withMetadata({ [INTERNAL_SELECTOR]: 'x-button' });

    expect(toMatcher(Button)).toEqual({ selector: 'x-button', description: 'x-button', component: Button });
  });

  it('matches the elements of the tag a customized built-in element extends, with its selector as is', () => {
    expect(toMatcher(withMetadata({ [INTERNAL_SELECTOR]: 'x-copy', [INTERNAL_EXTENDS]: 'button' }))).toEqual({ selector: 'button[is="x-copy"]', description: 'button[is="x-copy"]' });
  });

  it('throws when the target is a class not decorated with @WebComponent', () => {
    class Plain extends CustomElement { }

    expect(() => toMatcher(Plain)).toThrow('Plain does not seem to be decorated with @WebComponent');
  });

  it('picks the instances of a directive, and of its subclasses, applied to any element, in the order of the elements', () => {
    class Tooltip extends CustomDirective { }
    class RichTooltip extends Tooltip { }
    class Other extends CustomDirective { }
    const [first, second, bare] = [document.createElement('p'), document.createElement('p'), document.createElement('p')];
    const [tooltip, rich, other] = [new Tooltip(), new RichTooltip(), new Other()];
    _addAppliedDirective(first, other);
    _addAppliedDirective(first, rich);
    _addAppliedDirective(second, tooltip);

    const matcher = toMatcher(Tooltip);
    expect(matcher).toMatchObject({ selector: '*', description: 'Tooltip' });
    expect(matcher.pick!([first, bare, second])).toEqual([rich, tooltip]);
  });
});

describe('toMatcher with read', () => {
  class Tooltip extends CustomDirective { }
  class Mark extends CustomDirective { }

  /**
   * Creates an element with the given attribute, the given directives applied to it.
   */
  function withDirectives(attribute: string, ...directives: CustomDirective[]): HTMLElement {
    const element = document.createElement('p');
    element.setAttribute(attribute, '');
    for (let i = 0; i < directives.length; i++) {
      _addAppliedDirective(element, directives[i]);
    }
    return element;
  }

  it('reads the instances of a directive applied to the elements a selector finds, skipping the elements without it', () => {
    const [mark, other] = [new Mark(), new Mark()];
    const elements = [withDirectives('item'), withDirectives('item', new Tooltip(), mark), withDirectives('item', other)];

    const matcher = toMatcher('[item]', Mark);
    expect(matcher).toMatchObject({ selector: '[item]', description: '[item], read: Mark' });
    expect(matcher.pick!(elements)).toEqual([mark, other]);
  });

  it('reads the elements a directive is applied to', () => {
    const elements = [withDirectives('a'), withDirectives('b', new Tooltip()), withDirectives('c', new Tooltip(), new Tooltip())];

    const matcher = toMatcher(Tooltip, 'element');
    expect(matcher).toMatchObject({ selector: '*', description: 'Tooltip, read: element' });
    expect(matcher.pick!(elements)).toEqual([elements[1], elements[2]]);
  });

  it('reads another directive applied to the elements a directive is applied to', () => {
    const mark = new Mark();
    const elements = [withDirectives('a', new Mark()), withDirectives('b', new Tooltip(), mark), withDirectives('c', new Tooltip())];

    expect(toMatcher(Tooltip, Mark).pick!(elements)).toEqual([mark]);
  });

  it('keeps the elements themselves when reading the element of a selector or of a component', () => {
    expect(toMatcher('[item]', 'element')).toEqual({ selector: '[item]', description: '[item], read: element' });
    const Button = withMetadata({ [INTERNAL_SELECTOR]: 'x-button' });

    expect(toMatcher(Button, 'element')).toEqual({ selector: 'x-button', description: 'x-button, read: element', component: Button });
  });

  it('reads the instances of a directive applied to the elements a ref names', () => {
    const mark = new Mark();
    const [named, other] = [withDirectives('a', mark), withDirectives('b', new Mark())];
    const matcher = toRefMatcher('row', Mark);
    _setElementRef(named, 'row');

    expect(matcher.description).toBe('#row, read: Mark');
    expect(matcher.pick!([named, other])).toEqual([mark]);
    expect(toRefMatcher('row', 'element').pick!([named, other])).toEqual([named]);
  });
});

describe('toRefMatcher', () => {
  it('picks the elements named by the ref, in order', () => {
    const [first, other, bare, second] = [document.createElement('input'), document.createElement('input'), document.createElement('input'), document.createElement('input')];
    const matcher = toRefMatcher('note');
    _setElementRef(first, 'note');
    _setElementRef(other, 'title');
    _setElementRef(second, 'note');

    expect(matcher).toMatchObject({ selector: '*', description: '#note' });
    expect(matcher.pick!([first, other, bare, second])).toEqual([first, second]);
  });
});

describe('createQuerySignal', () => {
  it('is written by JSON.stringify as its result', () => {
    const signals = { all: createQuerySignal(create(), define('span')), one: createQuerySignal(create(), define('span', false)) };
    expect(JSON.stringify(signals)).toBe('{"all":[],"one":null}');
  });

  const spans = define('span');

  it('holds null, or a list of its own, until the element is connected', () => {
    const element = create(host => host.shadowRoot!.append(document.createElement('span')));
    const all = createQuerySignal<Element[]>(element, spans);
    const other = createQuerySignal<Element[]>(create(), spans);

    expect(createQuerySignal(element, define('span', false))()).toBeNull();
    expect(all()).toEqual([]);
    expect(all()).not.toBe(other());
  });

  it('does not observe the Shadow DOM until the element is connected', async () => {
    const element = create();
    const signal = createQuerySignal<Element[]>(element, spans);

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(signal()).toEqual([]);
  });

  it('reads the value on connection, right after the render', () => {
    const element = create(element => element.shadowRoot!.append(document.createElement('span')));
    const signal = createQuerySignal<Element[]>(element, spans);

    document.body.appendChild(element);

    expect(signal()).toEqual([element.shadowRoot!.firstChild]);
    element.remove();
  });

  it('starts at once when it is created on an element already rendered', async () => {
    const element = create(element => element.shadowRoot!.append(document.createElement('span')));
    document.body.appendChild(element);

    const signal = createQuerySignal<Element[]>(element, spans);
    expect(signal()).toHaveLength(1);

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(signal()).toHaveLength(2);
    element.remove();
  });

  it('is recomputed each time the Shadow DOM changes', async () => {
    const { element, signal } = connected<Element[]>(spans);

    element.shadowRoot!.append(document.createElement('span'), document.createElement('span'));
    await flush();

    expect(signal()).toHaveLength(2);
    expect(signal.get()).toBe(signal());
    element.remove();
  });

  it('observes also the nested nodes', async () => {
    const { element, signal } = connected<Element[]>(define('i'));
    const wrapper = document.createElement('section');
    element.shadowRoot!.append(wrapper);
    await flush();

    wrapper.append(document.createElement('i'));
    await flush();

    expect(signal()).toHaveLength(1);
    element.remove();
  });

  it('holds the first element found, and null when there is none', async () => {
    const { element, signal } = connected<Element | null>(define('span', false));
    expect(signal()).toBeNull();

    const [first, second] = [document.createElement('span'), document.createElement('span')];
    element.shadowRoot!.append(first, second);
    await flush();

    expect(signal()).toBe(first);
    element.remove();
  });

  it('holds the first value its matcher picks, and null when it picks none', async () => {
    const [first, second] = [document.createElement('span'), document.createElement('span')];
    const matcher: QueryMatcher = { selector: 'span', description: 'span', pick: elements => elements.filter(element => element !== first) };
    const { element, signal } = connected<Element | null>(define(matcher, false));
    expect(signal()).toBeNull();

    element.shadowRoot!.append(first, second);
    await flush();

    expect(signal()).toBe(second);
    element.remove();
  });

  it('does not notify when it finds the same elements again', async () => {
    const { element, signal } = connected<Element[]>(spans);
    element.shadowRoot!.append(document.createElement('span'));
    await flush();
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    element.shadowRoot!.append(document.createElement('div'));
    await flush();

    expect(spy).not.toHaveBeenCalled();
    dispose();
    element.remove();
  });

  it('notifies when the value changes', async () => {
    const { element, signal } = connected<Element[]>(spans);
    const spy = vi.fn();
    const dispose = effect(() => spy(signal().length));
    spy.mockClear();

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(spy).toHaveBeenCalledExactlyOnceWith(1);
    dispose();
    element.remove();
  });

  it('stops following the Shadow DOM when the element is disconnected, and follows it again once it is connected again', async () => {
    const { element, signal } = connected<Element[]>(spans);
    element.remove();

    element.shadowRoot!.append(document.createElement('span'));
    await flush();
    expect(signal()).toEqual([]);

    // Suspended, it keeps its shadow root, read again as it resumes
    document.body.appendChild(element);
    await flush();
    expect(signal()).toHaveLength(1);

    element.shadowRoot!.append(document.createElement('span'));
    await flush();
    expect(signal()).toHaveLength(2);
    element.remove();
  });

  it('keeps every query of an element, each one following the Shadow DOM', async () => {
    const element = create();
    const signals = [createQuerySignal<Element[]>(element, spans), createQuerySignal<Element[]>(element, define('i')), createQuerySignal<Element | null>(element, define('b', false))];
    document.body.appendChild(element);

    const [span, italic, bold] = [document.createElement('span'), document.createElement('i'), document.createElement('b')];
    element.shadowRoot!.append(span, italic, bold);
    await flush();

    expect(signals.map(signal => signal())).toEqual([[span], [italic], bold]);

    element.remove();
    element.shadowRoot!.replaceChildren();
    await flush();
    expect(signals.map(signal => signal())).toEqual([[span], [italic], bold]);
  });

  it('reads again only the queries of the elements whose Shadow DOM changed, once however many changes it had', async () => {
    const first = recording('span');
    const second = recording('span');
    const changed = connected<Element[]>(define(first.matcher));
    const unchanged = connected<Element[]>(define(second.matcher));
    first.pick.mockClear();
    second.pick.mockClear();

    changed.element.shadowRoot!.append(document.createElement('span'));
    changed.element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(first.pick).toHaveBeenCalledOnce();
    expect(second.pick).not.toHaveBeenCalled();
    expect(changed.signal()).toHaveLength(2);
    changed.element.remove();
    unchanged.element.remove();
  });

  it('passes over the changes of a node removed from the Shadow DOM meanwhile', () => {
    const { matcher, pick } = recording('span');
    const { element } = connected<Element[]>(define(matcher));
    pick.mockClear();

    tell('Root', document.createElement('section'));
    expect(pick).not.toHaveBeenCalled();

    tell('Root', document.createElement('section'), element.shadowRoot!);
    expect(pick).toHaveBeenCalledOnce();
    element.remove();
  });

  it('passes over the changes of a node moved meanwhile into the shadow root of a host without queries', async () => {
    const { matcher, pick } = recording('span');
    const { element, signal } = connected<Element[]>(define(matcher));
    const plain = create();
    document.body.append(plain);
    const foreign = document.createElement('div');
    foreign.attachShadow({ mode: 'open' });
    document.body.append(foreign);
    pick.mockClear();

    expect(() => tell('Root', plain.shadowRoot!.appendChild(document.createElement('p')))).not.toThrow();
    expect(() => tell('Root', foreign.shadowRoot!.appendChild(document.createElement('p')))).not.toThrow();
    expect(pick).not.toHaveBeenCalled();

    element.shadowRoot!.append(document.createElement('span'));
    await flush();
    expect(signal()).toHaveLength(1);
    element.remove();
    plain.remove();
    foreign.remove();
  });

  it('reports the error of a query without stopping the ones after it', async () => {
    const error = new Error('boom');
    const failing: QueryMatcher = {
      selector: 'span',
      description: 'span',
      pick: elements => {
        if (elements.length) {
          throw error;
        }

        return elements;
      }
    };
    const element = create();
    createQuerySignal(element, define(failing));
    const signal = createQuerySignal<Element[]>(element, spans);
    document.body.appendChild(element);

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    expect(signal()).toHaveLength(1);
    element.remove();
  });

  describe('of a query that has to find something', () => {
    const required = define('span', false, ROOT_SCOPE, 'No element matches the required query');

    it('throws while it finds nothing, also before the element is connected', () => {
      const element = create();
      const signal = createQuerySignal<Element>(element, required);
      const message = `No element matches the required query 'span' of <${element.localName}>`;

      expect(() => signal()).toThrow(message);
      expect(() => signal.get()).toThrow(message);

      document.body.appendChild(element);
      expect(() => signal()).toThrow(message);
      element.remove();
    });

    it('holds what it finds', async () => {
      const { element, signal } = connected<Element>(required);
      const span = document.createElement('span');

      element.shadowRoot!.append(span);
      await flush();

      expect(signal()).toBe(span);
      expect(signal.get()).toBe(span);
      element.remove();
    });
  });
});

describe('createQuerySignal on the content', () => {
  /**
   * Creates a content query signal looking for `[item]` on the given element, then connects the element to the document.
   */
  function connectedContent(element: CustomElement, descendants = true, matcher: QueryMatcher | string = '[item]') {
    const signal = createQuerySignal<Element[]>(element, define(matcher, true, descendants ? DESCENDANTS_SCOPE : CHILDREN_SCOPE));
    document.body.appendChild(element);
    return signal;
  }

  it('holds the initial value until the element is connected', () => {
    const element = withSlots('');
    element.append(item());

    expect(createQuerySignal(element, define('[item]', true, DESCENDANTS_SCOPE))()).toEqual([]);
    expect(createQuerySignal(element, define('[item]', false, DESCENDANTS_SCOPE))()).toBeNull();
  });

  it('holds the matching elements of the light DOM and their descendants in document order, whether a slot renders them or not', () => {
    const element = withSlots('a');
    const [unassigned, inA, nested, inMissing] = [item(), item('a'), item(), item('missing')];
    const wrapper = document.createElement('section');
    wrapper.append(nested);
    element.append(unassigned, wrapper, inA, inMissing);

    expect(connectedContent(element)()).toEqual([unassigned, nested, inA, inMissing]);
    element.remove();
  });

  it('holds the first matching element of the content, and null when there is none', async () => {
    const element = withSlots('');
    const signal = createQuerySignal<Element | null>(element, define('[item]', false, DESCENDANTS_SCOPE));
    document.body.appendChild(element);
    expect(signal()).toBeNull();

    const [first, second] = [item(), item()];
    element.append(first, second);
    const findAll = vi.spyOn(element, 'querySelectorAll');
    await flush();

    expect(signal()).toBe(first);
    // Without looking for the others
    expect(findAll).not.toHaveBeenCalled();
    element.remove();
  });

  it('holds what its matcher picks among the matching elements of the content', () => {
    const element = withSlots('');
    const [first, second] = [item(), item()];
    element.append(first, second);
    const matcher: QueryMatcher = { selector: '[item]', description: '[item]', pick: elements => elements.slice(1) };

    expect(connectedContent(element, true, matcher)()).toEqual([second]);
    element.remove();
  });

  it('holds the content also when the Shadow DOM has no slot', () => {
    const element = withSlots();
    const [inDefault, inA] = [item(), item('a')];
    element.append(inDefault, inA);

    expect(connectedContent(element)()).toEqual([inDefault, inA]);
    element.remove();
  });

  it('matches the slot attribute as any other attribute', () => {
    const element = withSlots('a');
    const [inB, inA] = [item('b'), item('a')];
    element.append(inB, inA);

    expect(connectedContent(element, true, '[slot="a"]')()).toEqual([inA]);
    element.remove();
  });

  it('holds only the matching children of the element without descendants', () => {
    const element = withSlots('');
    const [child, nested] = [item(), item()];
    const wrapper = document.createElement('section');
    wrapper.append(nested);
    element.append(wrapper, child);

    expect(connectedContent(element, false)()).toEqual([child]);
    element.remove();
  });

  it('holds a form among the children whatever the names of its fields', () => {
    const element = withSlots('');
    const form = element.appendChild(document.createElement('form'));
    form.setAttribute('item', '');
    Object.defineProperty(form, 'matches', { configurable: true, value: document.createElement('input') });

    expect(connectedContent(element, false)()).toEqual([form]);
    element.remove();
  });

  it('ignores the Shadow DOM and the fallback content of its slots', () => {
    const element = create(host => {
      const slot = document.createElement('slot');
      slot.append(item());
      host.shadowRoot!.append(slot, item());
    });

    expect(connectedContent(element)()).toEqual([]);
    element.remove();
  });

  it('holds a slot forwarded by an ancestor as an element, not the content it carries', () => {
    const outer = document.createElement('div');
    const forwarded = document.createElement('slot');
    const element = withSlots('');
    element.append(forwarded);
    outer.attachShadow({ mode: 'open' }).append(element);
    outer.append(item());
    const items = createQuerySignal(element, define('[item]', true, DESCENDANTS_SCOPE));
    const slots = createQuerySignal(element, define('slot', true, DESCENDANTS_SCOPE));

    document.body.appendChild(outer);

    expect(items()).toEqual([]);
    expect(slots()).toEqual([forwarded]);
    outer.remove();
  });

  it('is recomputed each time the light DOM changes, at any depth', async () => {
    const element = withSlots();
    const wrapper = document.createElement('section');
    element.append(wrapper);
    const signal = connectedContent(element);
    const target = item();

    wrapper.append(target);
    await flush();

    expect(signal()).toEqual([target]);
    element.remove();
  });

  it('is recomputed only when the children of the element change, without descendants', async () => {
    const element = withSlots();
    const wrapper = document.createElement('section');
    element.append(wrapper);
    const { matcher, pick } = recording('[item]');
    const signal = connectedContent(element, false, matcher);
    pick.mockClear();

    wrapper.append(item());
    await flush();

    expect(pick).not.toHaveBeenCalled();

    const target = item();
    element.append(target);
    element.append(document.createElement('section'));
    await flush();

    expect(pick).toHaveBeenCalledOnce();
    expect(signal()).toEqual([target]);
    element.remove();
  });

  it('is not recomputed when the Shadow DOM changes', async () => {
    const element = withSlots();
    const { matcher, pick } = recording('[item]');
    connectedContent(element, true, matcher);
    pick.mockClear();
    const slot = document.createElement('slot');
    slot.append(item());

    element.shadowRoot!.append(slot);
    await flush();

    expect(pick).not.toHaveBeenCalled();
    element.remove();
  });

  it('reads again the queries of every element the changed content belongs to, and only the ones looking at any depth', async () => {
    const outer = withSlots('');
    const inner = withSlots('');
    const wrapper = document.createElement('section');
    wrapper.append(inner);
    outer.append(wrapper);
    const deepOuter = recording('[item]');
    const shallowOuter = recording('[item]');
    const deepInner = recording('[item]');
    const outerSignal = createQuerySignal<Element[]>(outer, define(deepOuter.matcher, true, DESCENDANTS_SCOPE));
    createQuerySignal<Element[]>(outer, define(shallowOuter.matcher, true, CHILDREN_SCOPE));
    const innerSignal = createQuerySignal<Element[]>(inner, define(deepInner.matcher, true, DESCENDANTS_SCOPE));
    document.body.appendChild(outer);
    deepOuter.pick.mockClear();
    shallowOuter.pick.mockClear();
    deepInner.pick.mockClear();

    const target = item();
    inner.append(target);
    inner.append(document.createElement('section'));
    await flush();

    expect(deepOuter.pick).toHaveBeenCalled();
    expect(deepInner.pick).toHaveBeenCalled();
    expect(shallowOuter.pick).not.toHaveBeenCalled();
    expect(outerSignal()).toEqual([target]);
    expect(innerSignal()).toEqual([target]);

    // As a browser tells them: once, whatever the elements observed the changes reach
    deepOuter.pick.mockClear();
    deepInner.pick.mockClear();
    tell('Descendants', inner, inner, wrapper);

    expect(deepOuter.pick).toHaveBeenCalledOnce();
    expect(deepInner.pick).toHaveBeenCalledOnce();
    expect(shallowOuter.pick).not.toHaveBeenCalled();
    outer.remove();
  });

  it('stops observing the light DOM when the element is disconnected', async () => {
    const element = withSlots();
    const signal = connectedContent(element);
    element.remove();

    element.append(item());
    await flush();

    expect(signal()).toEqual([]);
  });
});

describe('createQuerySignal on the class of a component a scope holds', () => {
  it('holds its elements alone, whatever scope is created after the query is defined', () => {
    vi.stubGlobal('CustomElementRegistry', class {
      public define(): void { /* The elements of the test are created globally */ }

      public initialize(): void { /* Nothing to give a registry to */ }
    });
    const Old = withMetadata({ [INTERNAL_SELECTOR]: 'x-old-badge' });
    const New = withMetadata({ [INTERNAL_SELECTOR]: 'x-badge' });
    // The old version under the name of the new one and the new one under another name, as the registry of a scope does
    const OldBadge = class extends Old { };
    [OldBadge, New].forEach(klass => _defineRender(klass as Constructor<CustomElement>, () => _scope(null, EMPTY_LAYOUT)));
    customElements.define('x-badge', OldBadge);
    customElements.define('x-new-badge', New);
    const [oldBadge, newBadge] = [document.createElement('x-badge'), document.createElement('x-new-badge')];
    const element = create(host => host.shadowRoot!.append(oldBadge, newBadge));
    const [olds, news, first] = [define(toMatcher(Old)), define(toMatcher(New)), define(toMatcher(New), false)].map(definition => createQuerySignal(element, definition));

    createScope('legacy', { elements: { 'x-badge': Old as Constructor<CustomElement>, 'x-new-badge': New as Constructor<CustomElement> } });
    document.body.append(element);

    expect(olds()).toEqual([oldBadge]);
    expect(news()).toEqual([newBadge]);
    expect(first()).toBe(newBadge);
    element.remove();
    vi.unstubAllGlobals();
  });
});

describe('asQuerySignal', () => {
  it('makes a function the signal of a query, read by calling it or with get', () => {
    const read = () => 'value';
    const signal = asQuerySignal(read);

    expect(signal).toBe(read);
    expect(signal()).toBe('value');
    expect(signal.get()).toBe('value');
    expect(Object.keys(signal)).toEqual([]);
  });

  it('keeps its get working taken off the signal, as a function of its own', () => {
    const { get } = asQuerySignal(() => 'value');

    expect(get()).toBe('value');
  });
});
