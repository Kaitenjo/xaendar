// @vitest-environment happy-dom
import { effect } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import type { AccessorDecorator, Constructor } from '@xaendar/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEADER, LEAVE_HANDLER } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { QuerySignal } from '../../signals/types/query-signal.type';
import type { _Context } from '../../types/context.type';
import { _addAppliedDirective } from '../../utils/applied-directives/applied-directives.util';
import { _setContentTemplates } from '../../utils/content-templates/content-templates.util';
import { EMPTY_LAYOUT, _scope, clear, trackNode } from '../../utils/context/context.util';
import { markLeavingScope } from '../../utils/leaving/leaving.util';
import { _setElementRef } from '../../utils/element-refs/element-refs.util';
import { _defineRender } from '../../utils/render-registry/render-registry.util';
import { WebComponent } from '../web-component/web-component.decorator';
import { Query, query, queryAll, queryContent, queryContentAll, queryContentRequired, queryRef, queryRefAll, queryRefRequired, queryRequired } from './query.decorator';

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../../utils/dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));


loadSignals();

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

let counter = 0;

afterEach(() => document.body.replaceChildren());

/**
 * Creates an element, not yet connected to the document, whose render does not touch its Shadow DOM:
 * the queries created on it start observing the Shadow DOM once it is connected.
 */
function create(): CustomElement {
  const klass = class extends CustomElement { };
  _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
  const name = `x-query-decorator-${counter++}`;
  customElements.define(name, klass);
  return document.createElement(name) as CustomElement;
}

/**
 * Registers a web component through the `WebComponent` decorator, reproducing the class metadata
 * the runtime attaches to the decorated class and running the initializers the decorator adds, with an empty render
 * so its instances can be connected.
 */
function defineComponent(base: Constructor<CustomElement> = CustomElement): { klass: Constructor<CustomElement>, selector: string } {
  const selector = `x-query-target-${counter++}`;
  const klass = class extends base { };
  _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
  const metadata = {};
  const addInitializer = (initializer: (this: Constructor<CustomElement>) => void) => initializer.call(klass);
  WebComponent({ selector, templateUrl: './x.html' })(klass, { metadata, addInitializer } as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
  Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: metadata });
  return { klass, selector };
}

function item(): HTMLElement {
  const element = document.createElement('div');
  element.setAttribute('item', '');
  return element;
}

/**
 * A custom directive the queries look for.
 */
class Tooltip extends CustomDirective { }

/**
 * Creates an element a template applies a new {@link Tooltip} to.
 */
function withTooltip(): { element: HTMLElement, tooltip: Tooltip } {
  const element = document.createElement('span');
  const tooltip = new Tooltip();
  _addAppliedDirective(element, tooltip);
  return { element, tooltip };
}

/**
 * Creates an element named by the given element ref.
 */
function named(name: string): HTMLInputElement {
  const element = document.createElement('input');
  _setElementRef(element, name);
  return element;
}

/**
 * The decorator of a query applied to an accessor whose storage holds one value per instance, as the private field of a
 * real accessor: `get` reads the accessor of an element, `set` is the setter of the storage.
 */
type AppliedQuery<Value> = { get: (element: CustomElement) => QuerySignal<Value>, set: ReturnType<typeof vi.fn> };

/**
 * Applies the decorator the way the runtime does, to an accessor with a storage per instance.
 */
function apply<Value>(decorator: AccessorDecorator<CustomElement, QuerySignal<Value>>): AppliedQuery<Value> {
  const values = new WeakMap<object, unknown>();
  const set = vi.fn(function (this: object, value: unknown) {
    values.set(this, value);
  });
  const storage = { get(this: object) { return values.get(this); }, set };
  const decorated = decorator(storage as never, { name: 'items', metadata: {} } as never)!;
  return { get: element => decorated.get!.call(element), set };
}

/**
 * Applies the decorator the way the runtime does and reads the accessor of the element, which creates its signal.
 */
function read<Value>(decorator: AccessorDecorator<CustomElement, QuerySignal<Value>>, element: CustomElement): QuerySignal<Value> {
  return apply(decorator).get(element);
}

describe('query', () => {
  it('is null before any change of the Shadow DOM', () => {
    expect(query(create(), '[item]')()).toBeNull();
  });

  it('holds the first element having the attribute', async () => {
    const element = create();
    const signal = query(element, '[item]');
    document.body.appendChild(element);
    const first = item();

    element.shadowRoot!.append(document.createElement('span'), first, item());
    await flush();

    expect(signal()).toBe(first);
  });

  it('goes back to null when the element is removed', async () => {
    const element = create();
    const signal = query(element, '[item]');
    document.body.appendChild(element);
    const target = item();
    element.shadowRoot!.append(target);
    await flush();

    target.remove();
    await flush();

    expect(signal()).toBeNull();
  });

  it('does not notify when the element did not change', async () => {
    const element = create();
    const signal = query(element, '[item]');
    document.body.appendChild(element);
    element.shadowRoot!.append(item());
    await flush();
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(spy).not.toHaveBeenCalled();
    dispose();
  });

  it('holds the first element with the tag name when the target is a tag name', async () => {
    const element = create();
    const signal = query(element, 'section');
    document.body.appendChild(element);
    const target = document.createElement('section');

    element.shadowRoot!.append(document.createElement('span'), target, document.createElement('section'));
    await flush();

    expect(signal()).toBe(target);
  });

  it('holds the first element matching a compound CSS selector', async () => {
    const element = create();
    const signal = query(element, 'ul > li.active');
    document.body.appendChild(element);
    const list = document.createElement('ul');
    const inactive = document.createElement('li');
    const active = document.createElement('li');
    active.className = 'active';
    list.append(inactive, active);

    element.shadowRoot!.append(list);
    await flush();

    expect(signal()).toBe(active);
  });

  it('holds the first instance of the component when the target is a class', async () => {
    const element = create();
    const { klass, selector } = defineComponent();
    const signal = query(element, klass);
    document.body.appendChild(element);
    const first = document.createElement(selector);

    element.shadowRoot!.append(document.createElement('span'), first, document.createElement(selector));
    await flush();

    expect(signal()).toBe(first);
    expect(first).toBeInstanceOf(klass);
  });

  it('ignores the elements of other components when the target is a class', async () => {
    const element = create();
    const { klass } = defineComponent();
    const other = defineComponent();
    const signal = query(element, klass);
    document.body.appendChild(element);

    element.shadowRoot!.append(document.createElement(other.selector));
    await flush();

    expect(signal()).toBeNull();
  });

  it('throws when the class is not a registered web component', () => {
    class Plain extends CustomElement { }

    expect(() => query(create(), Plain)).toThrow('Plain does not seem to be decorated with @WebComponent');
  });

  it('holds the first instance of the directive when the target is a directive', async () => {
    const element = create();
    const signal = query(element, Tooltip);
    document.body.appendChild(element);
    const first = withTooltip();

    element.shadowRoot!.append(item(), first.element, withTooltip().element);
    await flush();

    expect(signal()).toBe(first.tooltip);
  });
});

describe('queryRef', () => {
  it('holds the first element named by the ref, null when there is none', async () => {
    const element = create();
    const signal = queryRef<HTMLInputElement>(element, 'field');
    document.body.appendChild(element);
    expect(signal()).toBeNull();
    const field = named('field');

    element.shadowRoot!.append(named('other'), field, named('field'));
    await flush();

    expect(signal()).toBe(field);
  });

  it('throws when required and no element is named by the ref', async () => {
    const element = create();
    const signal = queryRefRequired(element, 'field');
    document.body.appendChild(element);

    expect(() => signal()).toThrow(`No element is named by the required ref '#field' of <${element.localName}>`);

    const field = named('field');
    element.shadowRoot!.append(field);
    await flush();

    expect(signal()).toBe(field);
  });

  it('holds all the elements named by the ref, in document order', async () => {
    const element = create();
    const signal = queryRefAll(element, 'note');
    document.body.appendChild(element);
    const [first, second] = [named('note'), named('note')];

    element.shadowRoot!.append(first, named('other'), second);
    await flush();

    expect(signal()).toEqual([first, second]);
  });
});

describe('queryRequired', () => {
  it('throws when read before the element is connected', () => {
    const element = create();
    const signal = queryRequired(element, '[item]');

    expect(() => signal()).toThrow(`No element matches the required query '[item]' of <${element.localName}>`);
    expect(() => signal.get()).toThrow(`No element matches the required query '[item]' of <${element.localName}>`);
  });

  it('holds the first element having the attribute', async () => {
    const element = create();
    const signal = queryRequired(element, '[item]');
    document.body.appendChild(element);
    const first = item();

    element.shadowRoot!.append(document.createElement('span'), first, item());
    await flush();

    expect(signal()).toBe(first);
    expect(signal.get()).toBe(first);
  });

  it('throws again when the element is removed', async () => {
    const element = create();
    const signal = queryRequired(element, '[item]');
    document.body.appendChild(element);
    const target = item();
    element.shadowRoot!.append(target);
    await flush();

    target.remove();
    await flush();

    expect(() => signal()).toThrow(`No element matches the required query '[item]' of <${element.localName}>`);
  });

  it('notifies when the element appears', async () => {
    const element = create();
    const signal = queryRequired(element, '[item]');
    document.body.appendChild(element);
    const spy = vi.fn();
    const dispose = effect(() => {
      try {
        spy(signal());
      } catch {
        spy(null);
      }
    });
    spy.mockClear();

    const target = item();
    element.shadowRoot!.append(target);
    await flush();

    expect(spy).toHaveBeenCalledExactlyOnceWith(target);
    dispose();
  });

  it('names the class of the directive in the error when the target is a directive', () => {
    const element = create();
    const signal = queryRequired(element, Tooltip);

    expect(() => signal()).toThrow(`No element matches the required query 'Tooltip' of <${element.localName}>`);
  });

  it('names the selector of the component in the error when the target is a class', () => {
    const element = create();
    const { klass, selector } = defineComponent();

    expect(() => queryRequired(element, klass)()).toThrow(`No element matches the required query '${selector}' of <${element.localName}>`);
  });

  it('throws when the class is not a registered web component', () => {
    class Plain extends CustomElement { }

    expect(() => queryRequired(create(), Plain)).toThrow('Plain does not seem to be decorated with @WebComponent');
  });
});

describe('queryAll', () => {
  it('is empty before any change of the Shadow DOM', () => {
    expect(queryAll(create(), '[item]')()).toEqual([]);
  });

  it('holds all the elements having the attribute, in document order', async () => {
    const element = create();
    const signal = queryAll(element, '[item]');
    document.body.appendChild(element);
    const first = item();
    const second = item();
    const nested = item();
    const wrapper = document.createElement('section');
    wrapper.append(nested);

    element.shadowRoot!.append(first, document.createElement('span'), wrapper, second);
    await flush();

    expect(signal()).toEqual([first, nested, second]);
  });

  it('updates when an element is removed', async () => {
    const element = create();
    const signal = queryAll(element, '[item]');
    document.body.appendChild(element);
    const first = item();
    const second = item();
    element.shadowRoot!.append(first, second);
    await flush();

    first.remove();
    await flush();

    expect(signal()).toEqual([second]);
  });

  it('notifies when the set of elements changes', async () => {
    const element = create();
    const signal = queryAll(element, '[item]');
    document.body.appendChild(element);
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    element.shadowRoot!.append(item());
    await flush();

    expect(spy).toHaveBeenCalledOnce();
    dispose();
  });

  it('notifies when the elements change but their count does not', async () => {
    const element = create();
    const signal = queryAll(element, '[item]');
    document.body.appendChild(element);
    const first = item();
    element.shadowRoot!.append(first);
    await flush();
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    first.remove();
    element.shadowRoot!.append(item());
    await flush();

    expect(spy).toHaveBeenCalledOnce();
    dispose();
  });

  it('does not notify when the elements did not change', async () => {
    const element = create();
    const signal = queryAll(element, '[item]');
    document.body.appendChild(element);
    element.shadowRoot!.append(item());
    await flush();
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    element.shadowRoot!.append(document.createElement('span'));
    await flush();

    expect(spy).not.toHaveBeenCalled();
    dispose();
  });

  it('holds all the elements with the tag name or class when the target is a CSS selector', async () => {
    const element = create();
    const tags = queryAll(element, 'section');
    const classes = queryAll(element, '.card');
    document.body.appendChild(element);
    const first = document.createElement('section');
    const second = document.createElement('div');
    second.className = 'card';

    element.shadowRoot!.append(first, second);
    await flush();

    expect(tags()).toEqual([first]);
    expect(classes()).toEqual([second]);
  });

  it('holds all the instances of the directive when the target is a directive, in the order of their elements', async () => {
    const element = create();
    const signal = queryAll(element, Tooltip);
    document.body.appendChild(element);
    const [first, second] = [withTooltip(), withTooltip()];

    element.shadowRoot!.append(first.element, item(), second.element);
    await flush();

    expect(signal()).toEqual([first.tooltip, second.tooltip]);
  });

  it('holds all the instances of the component when the target is a class', async () => {
    const element = create();
    const { klass, selector } = defineComponent();
    const other = defineComponent();
    const signal = queryAll(element, klass);
    document.body.appendChild(element);
    const first = document.createElement(selector);
    const second = document.createElement(selector);

    element.shadowRoot!.append(first, document.createElement(other.selector), second);
    await flush();

    expect(signal()).toEqual([first, second]);
  });

  it('throws when the class is not a registered web component', () => {
    class Plain extends CustomElement { }

    expect(() => queryAll(create(), Plain)).toThrow('Plain does not seem to be decorated with @WebComponent');
  });
});

describe('Query decorator', () => {
  it('creates a signal holding the first element having the attribute', async () => {
    const element = create();
    const signal = read(Query('[item]'), element);
    document.body.appendChild(element);
    expect(signal()).toBeNull();

    const target = item();
    element.shadowRoot!.append(target, item());
    await flush();

    expect(signal()).toBe(target);
  });

  it('creates a signal holding the first instance of the component', async () => {
    const element = create();
    const { klass, selector } = defineComponent();
    const signal = read(Query(klass), element);
    document.body.appendChild(element);

    const target = document.createElement(selector);
    element.shadowRoot!.append(target);
    await flush();

    expect(signal()).toBe(target);
  });

  describe('required', () => {
    it('creates a signal holding the first element having the attribute, throwing when there is none', async () => {
      const element = create();
      const signal = read(Query.required('[item]'), element);
      document.body.appendChild(element);
      expect(() => signal()).toThrow(`No element matches the required query '[item]' of <${element.localName}>`);

      const target = item();
      element.shadowRoot!.append(target, item());
      await flush();

      expect(signal()).toBe(target);
    });

    it('creates a signal holding the first instance of the component', async () => {
      const element = create();
      const { klass, selector } = defineComponent();
      const signal = read(Query.required(klass), element);
      document.body.appendChild(element);

      const target = document.createElement(selector);
      element.shadowRoot!.append(target);
      await flush();

      expect(signal()).toBe(target);
    });
  });

  describe('all', () => {
    it('creates a signal holding all the elements having the attribute', async () => {
      const element = create();
      const signal = read(Query.all('[item]'), element);
      document.body.appendChild(element);
      expect(signal()).toEqual([]);

      const first = item();
      const second = item();
      element.shadowRoot!.append(first, second);
      await flush();

      expect(signal()).toEqual([first, second]);
    });

    it('creates a signal holding all the instances of the component', async () => {
      const element = create();
      const { klass, selector } = defineComponent();
      const signal = read(Query.all(klass), element);
      document.body.appendChild(element);

      const first = document.createElement(selector);
      const second = document.createElement(selector);
      element.shadowRoot!.append(first, second);
      await flush();

      expect(signal()).toEqual([first, second]);
    });
  });
});

/**
 * Creates an element, not yet connected to the document, whose render does not touch its Shadow DOM, with the given
 * children in its light DOM: the content queries look into the light DOM, whether a slot renders it or not.
 */
function withContent(...children: Element[]): CustomElement {
  const element = create();
  element.append(...children);
  return element;
}

/**
 * Creates a `section` wrapping the given elements, so that they are descendants, and not children, of the element the
 * section is passed to.
 */
function wrapping(...children: Element[]): HTMLElement {
  const wrapper = document.createElement('section');
  wrapper.append(...children);
  return wrapper;
}

describe('queryContent', () => {
  it('holds the first element of the content matching the target', () => {
    const { klass, selector } = defineComponent();
    const first = document.createElement(selector);
    const element = withContent(document.createElement('span'), first, document.createElement(selector));
    const signal = queryContent(element, klass);

    document.body.appendChild(element);

    expect(signal()).toBe(first);
  });

  it('looks into the descendants of the children by default', () => {
    const nested = item();
    const element = withContent(wrapping(nested), item());
    const signal = queryContent(element, '[item]');

    document.body.appendChild(element);

    expect(signal()).toBe(nested);
  });

  it('is null when no element of the content matches the target', () => {
    const element = withContent(document.createElement('span'));
    const signal = queryContent(element, '[item]');

    document.body.appendChild(element);

    expect(signal()).toBeNull();
  });

  it('applies the given options', () => {
    const child = item();
    const element = withContent(wrapping(item()), child);
    const signal = queryContent(element, '[item]', { descendants: false });

    document.body.appendChild(element);

    expect(signal()).toBe(child);
  });
});

describe('queryContentRequired', () => {
  it('holds the first element of the content matching the target', () => {
    const { klass, selector } = defineComponent();
    const first = document.createElement(selector);
    const element = withContent(document.createElement('span'), first, document.createElement(selector));
    const signal = queryContentRequired(element, klass);

    document.body.appendChild(element);

    expect(signal()).toBe(first);
    expect(signal.get()).toBe(first);
  });

  it('throws when read before the element is connected', () => {
    const element = withContent(item());
    const signal = queryContentRequired(element, '[item]');

    expect(() => signal()).toThrow(`No element matches the required content query '[item]' of <${element.localName}>`);
  });

  it('throws when no element of the content matches the target', () => {
    const element = withContent(document.createElement('span'));
    const signal = queryContentRequired(element, '[item]');

    document.body.appendChild(element);

    expect(() => signal()).toThrow(`No element matches the required content query '[item]' of <${element.localName}>`);
  });

  it('applies the given options', () => {
    const child = item();
    const element = withContent(wrapping(item()), child);
    const signal = queryContentRequired(element, '[item]', { descendants: false });

    document.body.appendChild(element);

    expect(signal()).toBe(child);
  });
});

describe('queryContentAll', () => {
  it('holds the children of the element matching the target, not their descendants, by default', () => {
    const [first, second] = [item(), item()];
    const element = withContent(first, wrapping(item()), document.createElement('span'), second);
    const signal = queryContentAll(element, '[item]');

    document.body.appendChild(element);

    expect(signal()).toEqual([first, second]);
  });

  it('applies the given options', () => {
    const [first, nested, second] = [item(), item(), item()];
    const element = withContent(first, wrapping(nested), second);
    const signal = queryContentAll(element, '[item]', { descendants: true });

    document.body.appendChild(element);

    expect(signal()).toEqual([first, nested, second]);
  });

  it('does not notify when the elements did not change', async () => {
    const element = withContent(item());
    const signal = queryContentAll(element, '[item]');
    document.body.appendChild(element);
    const spy = vi.fn();
    const dispose = effect(() => spy(signal()));
    spy.mockClear();

    element.append(document.createElement('span'));
    await flush();

    expect(spy).not.toHaveBeenCalled();
    dispose();
  });
});

describe('Query.ref decorator', () => {
  it('creates a signal holding the first element named by the ref', async () => {
    const element = create();
    const signal = read(Query.ref('field'), element);
    document.body.appendChild(element);
    const field = named('field');

    element.shadowRoot!.append(field);
    await flush();

    expect(signal()).toBe(field);
  });

  it('creates a signal holding the element named by the ref, throwing when there is none', () => {
    const element = create();
    const signal = read(Query.refRequired('field'), element);

    expect(() => signal()).toThrow('No element is named by the required ref \'#field\'');
  });

  it('creates a signal holding all the elements named by the ref', async () => {
    const element = create();
    const signal = read(Query.refAll('note'), element);
    document.body.appendChild(element);
    const [first, second] = [named('note'), named('note')];

    element.shadowRoot!.append(first, second);
    await flush();

    expect(signal()).toEqual([first, second]);
  });
});

describe('read option', () => {
  /**
   * A custom directive the queries read from the elements.
   */
  class Mark extends CustomDirective { }

  it('holds the directive applied to the first element the selector finds that has it', async () => {
    const element = create();
    const signal = read(Query('[item]', { read: Mark }), element);
    document.body.appendChild(element);
    const marked = item();
    const mark = new Mark();
    _addAppliedDirective(marked, mark);

    element.shadowRoot!.append(item(), marked);
    await flush();

    expect(signal()).toBe(mark);
  });

  it('holds the element a directive is applied to', async () => {
    const element = create();
    const signal = read(Query(Tooltip, { read: 'element' }), element);
    document.body.appendChild(element);
    const { element: withIt } = withTooltip();

    element.shadowRoot!.append(item(), withIt);
    await flush();

    expect(signal()).toBe(withIt);
  });

  it('names what is read in the error of a required query', () => {
    const element = create();
    const signal = read(Query.required('[item]', { read: Mark }), element);

    expect(() => signal()).toThrow(`No element matches the required query '[item], read: Mark' of <${element.localName}>`);
  });

  it('holds the directive applied to the element named by a ref, throwing when required and there is none', async () => {
    const element = create();
    const signal = read(Query.ref('field', { read: Tooltip }), element);
    const required = read(Query.refRequired('field', { read: Tooltip }), element);
    document.body.appendChild(element);
    expect(() => required()).toThrow(`No element is named by the required ref '#field, read: Tooltip' of <${element.localName}>`);
    const field = named('field');
    const tooltip = new Tooltip();
    _addAppliedDirective(field, tooltip);

    element.shadowRoot!.append(field);
    await flush();

    expect(signal()).toBe(tooltip);
    expect(required()).toBe(tooltip);
  });

  it('holds the directive applied to the first element of the content, among the options of the content', () => {
    const { element: child, tooltip } = withTooltip();
    const element = withContent(wrapping(withTooltip().element), child);
    const signal = read(Query.content('span', { descendants: false, read: Tooltip }), element);
    const required = read(Query.contentRequired(Tooltip, { descendants: false, read: 'element' }), element);

    document.body.appendChild(element);

    expect(signal()).toBe(tooltip);
    expect(required()).toBe(child);
  });
});

describe('Query.content decorator', () => {
  it('creates a signal holding the instances of a directive applied to the elements of the content', () => {
    const [first, second] = [withTooltip(), withTooltip()];
    const element = withContent(first.element, wrapping(second.element));
    const firstSignal = read(Query.content(Tooltip), element);
    const childrenSignal = read(Query.contentAll(Tooltip), element);
    const allSignal = read(Query.contentAll(Tooltip, { descendants: true }), element);

    document.body.appendChild(element);

    expect(firstSignal()).toBe(first.tooltip);
    expect(childrenSignal()).toEqual([first.tooltip]);
    expect(allSignal()).toEqual([first.tooltip, second.tooltip]);
  });

  it('names the class of the directive in the error of a required content query', () => {
    const element = withContent();
    const signal = read(Query.contentRequired(Tooltip), element);
    document.body.appendChild(element);

    expect(() => signal()).toThrow(`No element matches the required content query 'Tooltip' of <${element.localName}>`);
  });

  it('creates a signal holding the first element of the content matching the target', () => {
    const target = item();
    const element = withContent(target, item());
    const signal = read(Query.content('[item]'), element);

    document.body.appendChild(element);

    expect(signal()).toBe(target);
  });

  it('forwards the options', () => {
    const child = item();
    const element = withContent(wrapping(item()), child);
    const signal = read(Query.content('[item]', { descendants: false }), element);

    document.body.appendChild(element);

    expect(signal()).toBe(child);
  });

  describe('required', () => {
    it('creates a signal holding the first element of the content matching the target', () => {
      const target = item();
      const element = withContent(target, item());
      const signal = read(Query.contentRequired('[item]'), element);

      document.body.appendChild(element);

      expect(signal()).toBe(target);
    });

    it('forwards the options, throwing when no element matches', () => {
      const element = withContent(wrapping(item()));
      const signal = read(Query.contentRequired('[item]', { descendants: false }), element);

      document.body.appendChild(element);

      expect(() => signal()).toThrow(`No element matches the required content query '[item]' of <${element.localName}>`);
    });
  });

  describe('all', () => {
    it('creates a signal holding all the children of the element matching the target', () => {
      const [first, second] = [item(), item()];
      const element = withContent(first, second);
      const signal = read(Query.contentAll('[item]'), element);

      document.body.appendChild(element);

      expect(signal()).toEqual([first, second]);
    });

    it('forwards the options', () => {
      const nested = item();
      const element = withContent(wrapping(nested));
      const signal = read(Query.contentAll('[item]', { descendants: true }), element);

      document.body.appendChild(element);

      expect(signal()).toEqual([nested]);
    });
  });
});

describe('Query.contentTemplate decorator', () => {
  const context = _scope(null, EMPTY_LAYOUT);
  const template = { render: () => context, parameters: [] };

  it('holds the template passed as content under its name, null when there is none, read when it is read', () => {
    const element = create();
    const signal = read(Query.contentTemplate('row'), element);
    expect(signal()).toBeNull();

    _setContentTemplates(element, context, [{ name: 'row', template }]);

    expect(signal()).toEqual({ template, context });
    expect(signal.get()).toBe(signal());
    expect(read(Query.contentTemplate('other'), element).get()).toBeNull();
  });

  it('throws when no template is passed under the name of a required query', () => {
    const element = create();
    const signal = read(Query.contentTemplateRequired('row'), element);
    expect(() => signal()).toThrow(`No template named 'row' is passed as content to <${element.localName}>, as its required content template query needs`);

    _setContentTemplates(element, context, [{ name: 'row', template }]);
    expect(signal()).toEqual({ template, context });
  });

  it('throws a short message for a missing required template in a build for production', () => {
    const signal = read(Query.contentTemplateRequired('row'), create());
    devMode.value = false;
    try {
      expect(() => signal()).toThrow(new Error('No template \'row\''));
    } finally {
      devMode.value = true;
    }
  });
});

describe('Query.contentTemplateAll decorator', () => {
  const context = _scope(null, EMPTY_LAYOUT);
  const first = { render: () => context, parameters: [] };
  const second = { render: () => context, parameters: [] };

  it('holds all the templates passed as content under its name, empty before they are passed, computed once after', () => {
    const element = create();
    const signal = read(Query.contentTemplateAll('column'), element);
    expect(signal()).toEqual([]);

    _setContentTemplates(element, context, [{ name: 'column', template: first, attributes: { header: 'Name' } }, { name: 'column', template: second }]);

    const columns = signal();
    expect(columns).toEqual([{ template: { template: first, context }, attributes: { header: 'Name' } }, { template: { template: second, context }, attributes: {} }]);
    expect(signal.get()).toBe(columns);
    expect(read(Query.contentTemplateAll('other'), element)()).toEqual([]);
  });
});

describe('the names of the queries', () => {
  const names = (...accessors: string[]): unknown => {
    const parent = {};
    const metadata = Object.create(parent) as { readonly queries?: unknown };
    accessors.forEach((name, index) => Query('b')({ get: vi.fn(), set: vi.fn() } as never, { name, metadata: index ? metadata : parent } as never));
    return [(parent as { readonly queries?: unknown }).queries, metadata.queries];
  };

  it('are kept in the metadata of the class in development, the ones of its parent included', () => {
    expect(names('first', 'items')).toEqual([['first'], ['first', 'items']]);
  });

  it('are left out in production', () => {
    devMode.value = false;
    try {
      expect(names('first', 'items')).toEqual([undefined, undefined]);
    } finally {
      devMode.value = true;
    }
  });
});

describe('lazy creation', () => {
  it('creates the signal of an instance only when its accessor is first read, the same one at every read', () => {
    const applied = apply(Query('[item]'));
    const first = create();
    const second = create();
    expect(applied.set).not.toHaveBeenCalled();

    const signal = applied.get(first);
    expect(applied.get(first)).toBe(signal);
    expect(applied.get(second)).not.toBe(signal);
    expect(applied.set).toHaveBeenCalledTimes(2);
  });

  it('finds the elements a ref named before the accessor was first read, since the decorator declares the name of the ref', () => {
    const single = apply(Query.ref('lateField'));
    const required = apply(Query.refRequired('lateRequired'));
    const all = apply(Query.refAll('lateNote'));
    const element = create();
    document.body.appendChild(element);
    const [field, mandatory, note] = [named('lateField'), named('lateRequired'), named('lateNote')];
    element.shadowRoot!.append(field, mandatory, note);

    expect(single.get(element)()).toBe(field);
    expect(required.get(element)()).toBe(mandatory);
    expect(all.get(element)()).toEqual([note]);
    element.remove();
  });

  it('shares what a query looks for among the instances reading it, each one holding its own value', async () => {
    const applied = apply(Query.all('[item]'));
    const [first, second] = [create(), create()];
    document.body.append(first, second);
    const [inFirst, inSecond] = [item(), item()];
    first.shadowRoot!.append(inFirst);
    second.shadowRoot!.append(inSecond);

    expect(applied.get(first)()).toEqual([inFirst]);
    expect(applied.get(second)()).toEqual([inSecond]);
    first.remove();
    second.remove();
  });

  it('starts at once when first read after the render, following the changes of the Shadow DOM', async () => {
    const element = create();
    document.body.appendChild(element);
    const target = item();
    element.shadowRoot!.append(target);

    const signal = read(Query('[item]'), element);
    expect(signal()).toBe(target);

    target.remove();
    await flush();
    expect(signal()).toBeNull();
  });

  it('starts with the hooks of the connection when first read before the render ends', () => {
    const applied = apply(Query.required('[item]'));
    const target = item();
    let signal: QuerySignal<HTMLElement> | undefined;
    const klass = class extends CustomElement {
      public onInit(): void {
        signal = applied.get(this) as QuerySignal<HTMLElement>;
      }
    };
    _defineRender(klass, function (this: CustomElement) {
      this.shadowRoot!.append(target);
      return _scope(null, EMPTY_LAYOUT);
    });
    const name = `x-query-decorator-${counter++}`;
    customElements.define(name, klass);

    document.body.appendChild(document.createElement(name));

    expect(signal!()).toBe(target);
  });

  it('waits for the next connection when first read after the removal of the element', async () => {
    const element = create();
    document.body.appendChild(element);
    element.remove();

    const signal = read(Query('[item]'), element);
    expect(signal()).toBeNull();

    document.body.appendChild(element);
    const target = item();
    element.shadowRoot!.append(target);
    await flush();

    expect(signal()).toBe(target);
  });
});

describe('elements leaving', () => {
  /**
   * Makes elements at the top of a scope leave, as a block replacing them does, with an exit never settling: returns the
   * scope holding the block, which removes them once cleared.
   */
  function leave(parentNode: Node, elements: Element[]): _Context {
    const holder = _scope(null, EMPTY_LAYOUT);
    const scope = _scope(null, { size: HEADER + elements.length, nodes: HEADER });
    for (let i = 0; i < elements.length; i++) {
      trackNode(elements[i], parentNode, scope, HEADER + i);
      (elements[i] as Element & Record<typeof LEAVE_HANDLER, () => Promise<void>>)[LEAVE_HANDLER] = () => new Promise<void>(() => undefined);
    }

    markLeavingScope(scope);
    clear(scope, true, holder);
    return holder;
  }

  it('stop finding at once the elements leaving and the ones inside them, while they are still in the Shadow DOM', async () => {
    const element = create();
    const first = query(element, '[item]');
    const all = queryAll(element, '[item]');
    const directive = query(element, Tooltip);
    const only = query(element, '[only]');
    document.body.appendChild(element);
    const leaving = item();
    leaving.setAttribute('only', '');
    const nested = leaving.appendChild(item());
    const inner = withTooltip();
    leaving.appendChild(inner.element);
    const staying = item();
    const other = withTooltip();
    element.shadowRoot!.append(leaving, staying, other.element);
    await flush();
    expect(first()).toBe(leaving);
    expect(all()).toEqual([leaving, nested, staying]);
    expect(directive()).toBe(inner.tooltip);
    expect(only()).toBe(leaving);

    const holder = leave(element.shadowRoot!, [leaving]);
    await flush();

    expect(leaving.parentNode).toBe(element.shadowRoot);
    expect(first()).toBe(staying);
    expect(all()).toEqual([staying]);
    expect(directive()).toBe(other.tooltip);
    expect(only()).toBeNull();
    clear(holder);
  });

  it('stop finding at once the elements of the content leaving', async () => {
    const element = create();
    const content = queryContentAll(element, '[item]');
    const leaving = item();
    const staying = item();
    element.append(leaving, staying);
    document.body.appendChild(element);
    await flush();
    expect(content()).toEqual([leaving, staying]);

    const holder = leave(element, [leaving]);
    await flush();

    expect(content()).toEqual([staying]);
    clear(holder);
  });
});
