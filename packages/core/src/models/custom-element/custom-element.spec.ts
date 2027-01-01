// @vitest-environment happy-dom
import type { Aliased, InputSignal, ModelSignal } from '@xaendar/core';
import { WRAPPED_ATTRIBUTE } from '@xaendar/internals';
import { effect, EffectOptions } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import { Constructor, NoArgsVoidFunction } from '@xaendar/types';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { _DISCARD_KEY, _EXTERNAL_REMOVALS_KEY, CLEANUP, HEADER, HYDRATE, IS_RENDERED, QUERIES, WAITS_FOR_HYDRATION } from '../../costants';
import { HostAttribute } from '../../decorators/host-attribute/host-attribute.decorator';
import { HostListener } from '../../decorators/host-listener/host-listener.decorator';
import { _bindEffect } from '../../signals/binding/binding';
import { input } from '../../signals/input/input';
import type { ElementQuery } from '../../signals/types/element-query.type';
import type { _Context } from '../../types/context.type';
import type { ElementEventMap } from '../../types/element-types/element-event-map.type';
import type { ElementProperties } from '../../types/element-types/element-properties.type';
import type { Branch } from '../../types/if/branch.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { ClaimNodes } from '../../utils/claim-nodes/claim-nodes.util';
import { createComponent } from '../../utils/component-creation/component-creation.util';
import { _scope, addCleanup, clearInline, EMPTY_LAYOUT, forEachChild, mountNode, renderInline } from '../../utils/context/context.util';
import { CREATE_NODES } from '../../utils/create-nodes/create-nodes.util';
import { customElementOf } from '../../utils/custom-element-of/custom-element-of.util';
import { _enableHostDirectives } from '../../utils/enable-host-directives/enable-host-directives.util';
import { _enableHydrateTriggers } from '../../utils/hydration-triggers/hydration-triggers.util';
import { _moveNode, _removeChildren, _removeNode, asFrameworkRemoval } from '../../utils/node-removal/node-removal.util';
import { _defineRender } from '../../utils/render-registry/render-registry.util';
import { _stringifyState } from '../../utils/state-serialization/state-serialization.util';
import { CreatedComponent } from '../created-component/created-component';
import { CustomDirective } from '../custom-directive/custom-directive';
import type { Output } from '../output/output';
import { CustomElement } from './custom-element';

// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();
// The components of this spec are not compiled by the plugin, which installs what waits for their trigger
_enableHydrateTriggers();

/**
 * The scopes a scope holds: the ones of its containers, then the ones of the components created in code among its
 * cleanups.
 */
function childrenOf(context: _Context): _Context[] {
  const children = new Array<_Context>();
  forEachChild(context, (child, list) => list.push(child), children);
  const cleanup = context[CLEANUP];
  const cleanups = Array.isArray(cleanup) ? cleanup : cleanup ? [cleanup] : [];
  for (let i = 0; i < cleanups.length; i++) {
    const item = cleanups[i];
    if (item instanceof CreatedComponent) {
      children.push(item.context);
    }
  }

  return children;
}

loadSignals();

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/**
 * Runs the microtasks a spec kept, the one running the queue of the effects among them, and gives the errors they throw.
 */
function errorsOf(callbacks: readonly NoArgsVoidFunction[]): unknown[] {
  const errors = new Array<unknown>();
  callbacks.forEach(callback => {
    try {
      callback();
    } catch (error) {
      errors.push(error);
    }
  });

  return errors;
}

/**
 * Removes a node as the framework does, destroying the components it takes away: the code of the application removing
 * it with the DOM APIs suspends them instead.
 */
const destroy = (node: Node) => _removeNode(node.parentNode!, node);

type TestElement = HTMLElement & {
  _xdContext: _Context,
  connectedCallback(): void,
  disconnectedCallback(): void,
  effect(fn: NoArgsVoidFunction, options?: EffectOptions): NoArgsVoidFunction
};

/**
 * Builds a context running `onClear` first when it is cleared, before disposing the effects registered on it.
 */
/**
 * A query of an element recording when the element starts it and stops it.
 */
function fakeQuery(connect: NoArgsVoidFunction = () => undefined, disconnect: NoArgsVoidFunction = () => undefined): ElementQuery {
  return { connect, disconnect } as unknown as ElementQuery;
}

function createContext(onClear: NoArgsVoidFunction = () => undefined): _Context {
  const context = _scope(null, EMPTY_LAYOUT);
  addCleanup(context, onClear);
  return context;
}

let counter = 0;
function create(context?: _Context, ...styleSheets: CSSStyleSheet[]): TestElement {
  const name = `x-base-${counter++}`;
  const klass = class extends CustomElement { };
  if (context) {
    _defineRender(klass, () => context, styleSheets);
  }

  customElements.define(name, klass);
  return document.createElement(name) as unknown as TestElement;
}

/**
 * Builds a connectable element with the given lifecycle hooks, whose render function
 * returns a context invoking `onClear` when it is cleared.
 */
function createWithHooks(hooks: { onInit?: (element: TestElement) => void, afterRender?: () => void, onDestroy?: () => void, onClear?: NoArgsVoidFunction }) {
  const context = createContext(hooks.onClear);
  const render = vi.fn(() => context);
  const name = `x-base-${counter++}`;
  const klass = class extends CustomElement {
    public onInit = hooks.onInit && (() => hooks.onInit!(this as unknown as TestElement));
    public afterRender = hooks.afterRender;
    public onDestroy = hooks.onDestroy;
  };
  _defineRender(klass, render);
  customElements.define(name, klass);

  return { element: document.createElement(name) as unknown as TestElement, context, render };
}

/**
 * Creates an element, then defines its class, as an element created before the module of its class is loaded: happy-dom
 * upgrades it only once it is inserted.
 */
function defineLater() {
  const name = `x-base-${counter++}`;
  const element = document.createElement(name) as unknown as TestElement;
  const hooks = { onInit: vi.fn() };
  const render = vi.fn(() => _scope(null, EMPTY_LAYOUT));
  const klass = class extends CustomElement {
    public onInit = hooks.onInit;
  };
  _defineRender(klass, render);
  customElements.define(name, klass);

  return { element, render, hooks };
}

/**
 * A component created by the components under test, recording its destruction.
 */
const Child = (() => {
  const klass = class extends CustomElement {
    public readonly destroyed = vi.fn();

    public onDestroy(): void {
      this.destroyed();
    }
  };
  Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { selector: 'x-base-created' } });
  _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
  customElements.define('x-base-created', klass);

  return klass;
})();

describe('CustomElement', () => {
  it('attaches an open shadow root', () => {
    expect(create().shadowRoot?.mode).toBe('open');
  });

  it('attaches the shadow root with the options its @WebComponent declares, always open', () => {
    const attachShadow = vi.spyOn(HTMLElement.prototype, 'attachShadow');
    const name = `x-base-${counter++}`;
    const klass = class extends CustomElement { };
    const shadowRoot = { delegatesFocus: true, slotAssignment: 'manual', mode: 'closed' };
    Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { selector: name, shadowRoot } });
    customElements.define(name, klass);

    const element = document.createElement(name);

    expect(attachShadow).toHaveBeenCalledWith({ delegatesFocus: true, slotAssignment: 'manual', mode: 'open' });
    expect(element.shadowRoot?.mode).toBe('open');
    attachShadow.mockRestore();
  });

  it('tells its elements by instanceof, through the subclasses too, and nothing else', () => {
    const element = create(createContext());
    const Subclass = element.constructor as typeof CustomElement;

    expect(element).toBeInstanceOf(CustomElement);
    expect(element).toBeInstanceOf(Subclass);
    expect(document.createElement('div')).not.toBeInstanceOf(Subclass);
    expect(document.createElement('div')).not.toBeInstanceOf(CustomElement);
    expect(null).not.toBeInstanceOf(CustomElement);
    expect('x-base').not.toBeInstanceOf(CustomElement);
  });

  it('throws when no render function is registered', () => {
    const element = create();

    expect(() => document.body.appendChild(element)).toThrow('does not seem to have a Render Function');
  });

  it('renders on connection', () => {
    const context = createContext();
    const element = create(context);

    document.body.appendChild(element);

    expect(element._xdContext).toBe(context);
    expect(element.shadowRoot?.adoptedStyleSheets).toEqual([]);
    element.remove();
  });

  it('leaves the names with one underscore to the private members of a component', () => {
    const name = `x-base-${counter++}`;
    const render = vi.fn(() => createContext());
    class Orders extends CustomElement {
      private _state = 'open';
      private _root = 'orders';

      public text(): string {
        return this._start() + this._connect() + this._render();
      }

      private _start(): string {
        return `${this._root}/`;
      }

      private _connect(): string {
        return `${this._state}/`;
      }

      private _render(): string {
        return 'list';
      }
    }
    _defineRender(Orders, render);
    customElements.define(name, Orders);
    const element = document.createElement(name) as Orders;

    document.body.appendChild(element);

    expect(render).toHaveBeenCalledOnce();
    expect(element.text()).toBe('orders/open/list');
    const own = [CustomElement, CustomElement.prototype, create(createContext())].flatMap(target => Object.getOwnPropertyNames(target));
    expect(own.filter(member => member.startsWith('_') && !member.startsWith('_xd'))).toEqual([]);
    destroy(element);
  });

  it('renders once when it is created before its class is defined, then inserted, which happy-dom connects twice', () => {
    // Spied before the class is defined, which keeps its callbacks
    const connectedCallback = vi.spyOn(CustomElement.prototype as unknown as TestElement, 'connectedCallback');
    const { element, render, hooks } = defineLater();

    document.body.appendChild(element);

    // happy-dom upgrades it as it inserts it, connecting it once from the upgrade and once from the insertion
    expect(connectedCallback).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledOnce();
    expect(hooks.onInit).toHaveBeenCalledOnce();

    element.remove();
    document.body.appendChild(element);

    expect(render).toHaveBeenCalledOnce();
    destroy(element);
    connectedCallback.mockRestore();
  });

  it('adopts the registered stylesheets on connection, in their order, keeping the ones other code adopted after them', () => {
    const base = new CSSStyleSheet();
    const own = new CSSStyleSheet();
    const added = new CSSStyleSheet();
    const element = create(createContext(), base, own);

    document.body.appendChild(element);
    expect(element.shadowRoot?.adoptedStyleSheets).toEqual([base, own]);

    element.shadowRoot!.adoptedStyleSheets = [...element.shadowRoot!.adoptedStyleSheets, added];
    element.remove();
    document.body.appendChild(element);

    expect(element.shadowRoot?.adoptedStyleSheets).toEqual([base, own, added]);
    element.remove();
  });

  it('clears the context on disconnection', () => {
    const cleared = vi.fn();
    const element = create(createContext(cleared));

    document.body.appendChild(element);
    destroy(element);

    expect(cleared).toHaveBeenCalledOnce();
  });

  describe('hydration', () => {
    /**
     * Defines a component whose render records the strategy it gets, once the element is in the document with a
     * declarative shadow root, as the parser leaves an element rendered on the server.
     */
    function defineAfterParse(element: HTMLElement, styleSheet?: CSSStyleSheet) {
      const name = element.localName;
      // Adopts the paragraph the tests put in the shadow root, through the strategy it gets
      const render = vi.fn(function (this: HTMLElement, nodeStrategy: NodeStrategy) {
        const context = _scope(null, EMPTY_LAYOUT);
        nodeStrategy.mount(nodeStrategy.element(context, this.shadowRoot!, 'p'), this.shadowRoot!, null);
        return context;
      });
      const klass = class extends CustomElement { };
      _defineRender(klass, render, styleSheet && [styleSheet]);
      customElements.define(name, klass);
      return render;
    }

    it('adopts its declarative shadow root, without attaching another one, removing the style the server wrote', () => {
      const element = document.createElement(`x-base-${counter++}`);
      const root = element.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>p{}</style><p></p>';
      const paragraph = root.lastChild;
      document.body.appendChild(element);

      const render = defineAfterParse(element, new CSSStyleSheet());

      expect(element.shadowRoot).toBe(root);
      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      expect(root.innerHTML).toBe('<p></p>');
      expect(root.firstChild).toBe(paragraph);

      destroy(element);
      document.body.appendChild(element);

      expect(render).toHaveBeenLastCalledWith(CREATE_NODES);
      destroy(element);
    });

    it('tells that it waits for its first render, inside a shadow root whose component has not adopted it yet', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = document.createElement(`x-base-${counter++}`);
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      host.attachShadow({ mode: 'open' }).appendChild(element);
      const render = defineAfterParse(element);
      const waits = () => (element as unknown as InstanceType<typeof CustomElement>)[WAITS_FOR_HYDRATION]();
      expect(waits()).toBe(true);
      expect(render).not.toHaveBeenCalled();

      document.body.appendChild(element);
      expect(waits()).toBe(false);
      destroy(element);
      host.remove();
    });

    it('hydrates once, created with its declarative shadow root before its class is defined, which happy-dom connects twice', () => {
      const element = document.createElement(`x-base-${counter++}`);
      const root = element.attachShadow({ mode: 'open' });
      root.innerHTML = '<p></p>';
      const paragraph = root.firstChild;
      const render = defineAfterParse(element);

      document.body.appendChild(element);

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      expect(root.innerHTML).toBe('<p></p>');
      expect(root.firstChild).toBe(paragraph);
      destroy(element);
    });

    it.each(['data-xd-inputs', 'data-xd-client'])('warns that an element holding %s the parser created after its class was defined renders again', attribute => {
      const name = `x-base-${counter++}`;
      const render = defineAfterParse(document.createElement(name));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      // The order of the parser once the class is defined: the constructor runs before the attributes are added
      const element = document.createElement(name);
      element.setAttribute(attribute, '{}');
      const plain = document.createElement(name);

      document.body.append(element, plain);

      expect(render).toHaveBeenCalledTimes(2);
      expect(render).toHaveBeenCalledWith(CREATE_NODES);
      expect(warn).toHaveBeenCalledExactlyOnceWith(`Xaendar: <${name}> holds the ${attribute} attribute the server writes, but its class was defined before the parser created it, so it renders again without its server HTML and inputs: load the bundle with <script type="module"> without async, which runs once the page is parsed`);
      element.remove();
      plain.remove();
    });

    it('waits, inside the shadow root of another component, for that component to adopt it', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';

      const render = defineAfterParse(element);

      expect(render).not.toHaveBeenCalled();

      new ClaimNodes('x-host').mount(element, host.shadowRoot!);

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));

      (element as unknown as Record<typeof HYDRATE, () => void>)[HYDRATE]();

      expect(render).toHaveBeenCalledOnce();
      host.remove();
    });

    it('does not render once it was removed before the browser told it of its insertion, while it waited', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      const render = defineAfterParse(element);

      element.remove();
      (element as unknown as { connectedCallback(): void }).connectedCallback();

      expect(render).not.toHaveBeenCalled();
      expect(element.shadowRoot!.innerHTML).toBe('<p></p>');
      host.remove();
    });

    it('waits, in the light DOM of an element of another library, for that element to start its hydration', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const outlet = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
      const element = outlet.appendChild(document.createElement(`x-base-${counter++}`));
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';

      const render = defineAfterParse(element);

      expect(render).not.toHaveBeenCalled();

      (element as unknown as Record<symbol, () => void>)[Symbol.for('xaendar.hydrate')]();

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));

      (element as unknown as Record<symbol, () => void>)[Symbol.for('xaendar.hydrate')]();

      expect(render).toHaveBeenCalledOnce();
      host.remove();
    });

    it('hydrates by itself, inside the shadow root of a static component, which never adopts it, from the inputs written on it', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.setAttribute('data-xd-inputs', '{}');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';

      const render = defineAfterParse(element);

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      expect(element.hasAttribute('data-xd-inputs')).toBe(false);
      host.remove();
    });

    it('waits, as the root of a page, for the trigger its @WebComponent declares, then replays the events recorded meanwhile', async () => {
      const element = document.createElement(`x-base-${counter++}`);
      element.setAttribute('data-xd-hydrate', 'interaction');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      document.body.appendChild(element);
      const clicks = vi.fn();
      const render = defineAfterParse(element);
      render.mockImplementationOnce(function (this: HTMLElement, nodeStrategy: NodeStrategy) {
        this.addEventListener('click', clicks);
        const context = _scope(null, EMPTY_LAYOUT);
        nodeStrategy.mount(nodeStrategy.element(context, this.shadowRoot!, 'p'), this.shadowRoot!, null);
        return context;
      });

      expect(render).not.toHaveBeenCalled();
      element.click();

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      expect(element.hasAttribute('data-xd-hydrate')).toBe(false);
      await Promise.resolve();
      expect(clicks).toHaveBeenCalledOnce();
      element.remove();
    });

    it('tells whether it still waits for its first render, for the events on it to be replayed after it', () => {
      const element = document.body.appendChild(document.createElement(`x-base-${counter++}`));
      element.setAttribute('data-xd-hydrate', 'interaction');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      defineAfterParse(element);
      const waits = (): boolean => (element as unknown as Record<symbol, () => boolean>)[WAITS_FOR_HYDRATION]();

      expect(waits()).toBe(true);
      element.click();

      expect(waits()).toBe(false);
      element.remove();
    });

    it('stops recording the events once its hydration throws, replaying the ones recorded to the listeners around it', async () => {
      const wrapper = document.body.appendChild(document.createElement('div'));
      const element = wrapper.appendChild(document.createElement(`x-base-${counter++}`));
      element.setAttribute('data-xd-hydrate', 'interaction');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      const outer = vi.fn();
      wrapper.addEventListener('click', outer);
      const render = defineAfterParse(element);
      render.mockImplementationOnce(() => {
        throw new Error('Render failed');
      });

      expect(() => element.click()).toThrow('Render failed');
      await Promise.resolve();
      expect(outer).toHaveBeenCalledOnce();
      element.click();
      element.click();

      expect(outer).toHaveBeenCalledTimes(3);
      wrapper.remove();
    });

    it('stops waiting for its trigger once it is removed, and waits for it again once inserted again', () => {
      const element = document.createElement(`x-base-${counter++}`);
      element.setAttribute('data-xd-hydrate', 'interaction');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      document.body.appendChild(element);
      const render = defineAfterParse(element);

      element.remove();
      element.click();
      expect(render).not.toHaveBeenCalled();

      document.body.appendChild(element);
      expect(render).not.toHaveBeenCalled();
      element.click();
      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      element.remove();
    });

    it('waits, inside the shadow root of another component, for its trigger once that component adopts it', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.setAttribute('data-xd-hydrate', 'interaction');
      element.attachShadow({ mode: 'open' }).innerHTML = '<p></p>';
      const render = defineAfterParse(element);

      new ClaimNodes('x-host').mount(element, host.shadowRoot!);
      (element as unknown as Record<typeof HYDRATE, () => void>)[HYDRATE]();
      element.remove();
      host.shadowRoot!.appendChild(element);
      expect(render).not.toHaveBeenCalled();
      element.click();

      expect(render).toHaveBeenCalledExactlyOnceWith(expect.any(ClaimNodes));
      host.remove();
    });

    it('disposes only what its constructor created when it is removed before hydrating, as the elements of a @placeholder', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.attachShadow({ mode: 'open' });
      const onDestroy = vi.fn();
      const disconnected = vi.fn();
      const klass = class extends CustomElement {
        public onDestroy = onDestroy;

        constructor() {
          super();
          this[QUERIES] = fakeQuery(undefined, disconnected);
        }
      };
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      customElements.define(element.localName, klass);
      const clear = vi.fn();
      addCleanup((element as unknown as TestElement)._xdContext, clear);

      element.remove();

      expect(clear).toHaveBeenCalledOnce();
      expect(onDestroy).not.toHaveBeenCalled();
      expect(disconnected).not.toHaveBeenCalled();
      host.remove();
    });

    it('starts no hydration once it is not in the document', () => {
      const host = document.body.appendChild(document.createElement('div'));
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
      element.attachShadow({ mode: 'open' });
      const render = defineAfterParse(element);
      element.remove();

      (element as unknown as Record<typeof HYDRATE, () => void>)[HYDRATE]();

      expect(render).not.toHaveBeenCalled();
      host.remove();
    });
  });

  describe('inputs of the server', () => {
    /**
     * Upgrades an element the server rendered without a shadow root, holding the inputs written into `data-xd-inputs`,
     * as a component declaring the input `since`, recording what its `onInit` sees.
     */
    function upgradeWithInputs(inputs: Record<string, unknown>, client = true) {
      const name = `x-base-${counter++}`;
      const element = document.createElement(name);
      if (client) {
        element.setAttribute('data-xd-client', '');
      }

      element.setAttribute('data-xd-inputs', _stringifyState(inputs, 'inputs'));
      const seen = new Array<unknown>();
      const klass = class extends CustomElement {
        public readonly since = input<Date>();

        public onInit(): void {
          seen.push(this.since(), this.hasAttribute('data-xd-inputs'));
        }
      };
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      document.body.appendChild(element);
      customElements.define(name, klass);

      return { element, seen };
    }

    it('sets the inputs the server wrote into the element before onInit, and removes their attribute', () => {
      const { element, seen } = upgradeWithInputs({ since: new Date(0) });

      expect(seen).toEqual([new Date(0), false]);
      element.remove();
    });

    it('rejects a name that is not an input, never assigning it to the element', () => {
      expect(() => upgradeWithInputs({ innerHTML: '<img src="x">' })).toThrow(`does not declare an input named "innerHTML", written into its data-xd-inputs attribute`);
      expect(document.body.lastElementChild!.innerHTML).toBe('');
      document.body.lastElementChild!.remove();
    });

    it('reads them only while the element hydrates', () => {
      const { element, seen } = upgradeWithInputs({ since: new Date(0) }, false);

      expect(seen).toEqual([undefined, true]);
      element.remove();
    });
  });

  describe('onInit', () => {
    it('is invoked before the render', () => {
      const calls = new Array<string>();
      const { element, render } = createWithHooks({ onInit: () => { calls.push('onInit'); } });
      render.mockImplementation(() => {
        calls.push('render');
        return createContext();
      });

      document.body.appendChild(element);

      expect(calls).toEqual(['onInit', 'render']);
      element.remove();
    });

    it('does not dispose on disconnection the effects created via the standalone effect function', () => {
      const onCleanup = vi.fn();
      const { element } = createWithHooks({
        onInit: () => {
          effect(() => undefined, { onCleanup });
        }
      });

      document.body.appendChild(element);
      element.remove();

      expect(onCleanup).not.toHaveBeenCalled();
    });
  });

  describe('code removing or moving the element while it connects', () => {
    it('neither renders nor starts an element its onInit removes, disposing what the onInit created', () => {
      const onCleanup = vi.fn();
      const afterRender = vi.fn();
      const onDestroy = vi.fn();
      const { element, render } = createWithHooks({
        onInit: host => {
          host.effect(() => undefined, { onCleanup });
          host.remove();
        },
        afterRender,
        onDestroy
      });

      document.body.appendChild(element);

      expect(render).not.toHaveBeenCalled();
      expect(afterRender).not.toHaveBeenCalled();
      expect(onDestroy).toHaveBeenCalledOnce();
      expect(onCleanup).toHaveBeenCalledOnce();
      expect((element as unknown as CustomElement)[IS_RENDERED]()).toBe(false);
    });

    it('does the same for a customized built-in element without template', () => {
      const name = `x-base-${counter++}`;
      const afterRender = vi.fn();
      const klass = class extends CustomElement {
        public onInit(): void {
          this.remove();
        }

        public afterRender = afterRender;
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { selector: name, extends: 'p' } });
      customElements.define(name, klass);
      const element = new klass();

      document.body.appendChild(element);

      expect(afterRender).not.toHaveBeenCalled();
      expect(element[IS_RENDERED]()).toBe(false);
    });

    it('renders once an element its onInit moves, once the connection moving it is over', () => {
      const onInit = vi.fn((host: TestElement) => host.parentNode !== document.body && document.body.appendChild(host));
      const afterRender = vi.fn();
      const { element, render, context } = createWithHooks({ onInit, afterRender });
      const holder = document.body.appendChild(document.createElement('div'));

      holder.appendChild(element);

      expect(onInit).toHaveBeenCalledTimes(2);
      expect(render).toHaveBeenCalledOnce();
      expect(afterRender).toHaveBeenCalledOnce();
      expect(element._xdContext).toBe(context);
      expect((element as unknown as CustomElement)[IS_RENDERED]()).toBe(true);
      element.remove();
      holder.remove();
    });

    /**
     * Defines a component and one of its host directives, or more, recording the hooks they run, each one running the
     * function given for it, by the name it is recorded with.
     */
    function createRecorded(actions: Record<string, (element: CustomElement) => void>, directives: readonly string[] = ['one']): { element: CustomElement, calls: string[] } {
      const calls = new Array<string>();
      const run = (name: string, element: CustomElement) => {
        calls.push(name);
        actions[name]?.(element);
      };
      const klass = class extends CustomElement {
        public onInit = () => run('init', this);
        public afterRender = () => run('after', this);
        public onDisconnect = () => run('disc', this);
        public onConnect = () => run('conn', this);
        public onDestroy = () => run('destroy', this);
      };
      const hostDirectives = directives.map(name => class extends CustomDirective<CustomElement> {
        public onInit = () => run(`${name} init`, this.element);
        public afterRender = () => run(`${name} after`, this.element);
        public onDisconnect = () => run(`${name} disc`, this.element);
        public onConnect = () => run(`${name} conn`, this.element);
        public onDestroy = () => run(`${name} destroy`, this.element);
      });
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives } });
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);
      return { element: document.createElement(name) as CustomElement, calls };
    }

    it('renders an element moved by what it renders once, in an empty shadow root, once the render moving it is over', () => {
      const holder = document.body.appendChild(document.createElement('div'));
      const contexts = new Array<number>();
      const { element, render } = createWithHooks({});
      render.mockImplementation(() => {
        const id = render.mock.calls.length;
        const context = createContext(() => contexts.push(id));
        const root = element.shadowRoot!;
        const anchor = root.appendChild(document.createComment('if'));
        if (id === 1) {
          holder.appendChild(element);
          expect(render).toHaveBeenCalledOnce();
        }

        root.insertBefore(document.createElement('p'), anchor);
        return context;
      });

      document.body.appendChild(element);

      expect(render).toHaveBeenCalledTimes(2);
      expect(element.shadowRoot!.innerHTML).toBe('<p></p><!--if-->');
      expect(contexts).toEqual([1]);
      holder.remove();
    });

    it('renders again an element moved by a render then throwing, whose error is thrown', () => {
      const holder = document.body.appendChild(document.createElement('div'));
      const { element, render, context } = createWithHooks({});
      render.mockImplementationOnce(() => {
        holder.appendChild(element);
        throw new Error('render');
      });

      expect(() => document.body.appendChild(element)).toThrow('render');

      expect(render).toHaveBeenCalledTimes(2);
      expect(element._xdContext).toBe(context);
      holder.remove();
    });

    it('runs no onDestroy of what never ran its onInit, removed by a host directive started before', () => {
      const { element, calls } = createRecorded({ 'one init': current => current.remove() }, ['one', 'two']);

      document.body.appendChild(element);

      expect(calls).toEqual(['one init', 'one destroy']);
    });

    it('destroys an element the afterRender of a host directive removes, running no other afterRender', () => {
      const { element, calls } = createRecorded({ 'one after': current => current.remove() }, ['one', 'two']);

      document.body.appendChild(element);

      expect(calls).toEqual(['one init', 'two init', 'init', 'one after', 'destroy', 'one destroy', 'two destroy']);
    });

    it('goes on when the afterRender of a host directive moves the element, telling nobody', () => {
      const holder = document.body.appendChild(document.createElement('div'));
      const { element, calls } = createRecorded({ 'one after': current => holder.appendChild(current) }, ['one', 'two']);

      document.body.appendChild(element);

      expect(calls).toEqual(['one init', 'two init', 'init', 'one after', 'two after', 'after']);
      calls.length = 0;
      element.remove();
      expect(calls).toEqual(['disc', 'one disc', 'two disc']);
      holder.remove();
    });

    it('destroys an element a @HostAttribute makes the framework destroy, binding nothing more', () => {
      const pinged = vi.fn();
      const afterRender = vi.fn();
      const { element } = createWithHooks({ afterRender });
      const metadata = {};
      const close = () => {
        destroy(element);
        return 'closed';
      };
      (HostAttribute('title') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'title', static: false, metadata, access: { get: close } });
      (HostListener('window:ping') as unknown as (value: unknown, context: unknown) => void)(pinged, { kind: 'method', name: 'ping', static: false, metadata, access: { get: () => pinged } });
      Object.defineProperty(element.constructor, Symbol.for('Symbol.metadata'), { value: metadata });

      document.body.appendChild(element);
      window.dispatchEvent(new Event('ping'));

      expect(afterRender).not.toHaveBeenCalled();
      expect(pinged).not.toHaveBeenCalled();
    });

    it('stays removed when its onDestroy puts it back, then removes it again', () => {
      const { element, calls } = createRecorded({ destroy: current => {
        document.body.appendChild(current);
        current.remove();
      } });
      document.body.appendChild(element);
      calls.length = 0;

      destroy(element);

      expect(calls).toEqual(['destroy', 'one destroy']);
    });

    it('does not connect an element destroyed while it is still in the document, as it leaves', () => {
      const { element, calls } = createRecorded({ disc: current => {
        // A polyfill of the customized built-in elements tells a move once the element is in its new place
        Object.defineProperty(current, 'isConnected', { value: true, configurable: true });
        current[_DISCARD_KEY]();
        Reflect.deleteProperty(current, 'isConnected');
      } });
      document.body.appendChild(element);
      calls.length = 0;

      element.remove();

      expect(calls).toEqual(['disc', 'destroy', 'one destroy']);
    });

    it('renders again, once it is wholly destroyed, an element its onDestroy or the one of a host directive puts back', () => {
      for (const name of ['destroy', 'one destroy']) {
        const actions: Parameters<typeof createRecorded>[0] = { [name]: current => {
          actions[name] = () => undefined;
          document.body.appendChild(current);
        } };
        const { element, calls } = createRecorded(actions);
        document.body.appendChild(element);
        calls.length = 0;

        destroy(element);

        expect(calls).toEqual(['destroy', 'one destroy', 'one init', 'init', 'one after', 'after']);
        expect(element[IS_RENDERED]()).toBe(true);
        destroy(element);
      }
    });

    it('does nothing for a connection the browser runs once an element not started yet was removed again', () => {
      const { element, render } = createWithHooks({});

      element.connectedCallback();

      expect(render).not.toHaveBeenCalled();
      document.body.appendChild(element);
      expect(render).toHaveBeenCalledOnce();
      element.remove();
    });

    it('clears the context of a render removing the element', () => {
      const onClear = vi.fn();
      const afterRender = vi.fn();
      const { element, render } = createWithHooks({ afterRender });
      render.mockImplementation(() => {
        element.remove();
        return createContext(onClear);
      });

      document.body.appendChild(element);

      expect(onClear).toHaveBeenCalledOnce();
      expect(afterRender).not.toHaveBeenCalled();
      expect((element as unknown as CustomElement)[IS_RENDERED]()).toBe(false);
    });

    it('clears the root scope of a render throwing halfway, so that its effects and listeners stop', () => {
      const source = new Signal.State('a');
      const runs = vi.fn();
      const onClear = vi.fn();
      const name = `x-base-${counter++}`;
      const klass = class extends CustomElement { };
      _defineRender(klass, function (this: CustomElement, nodeStrategy: NodeStrategy) {
        // Another component's scope, without parent, created by the render is not its root
        _scope(null, EMPTY_LAYOUT, nodeStrategy, {});
        const context = _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
        // A second scope without parent, as a template rendered outside of the component, is not its root either
        addCleanup(_scope(null, EMPTY_LAYOUT, nodeStrategy, this), () => undefined);
        addCleanup(context, onClear);
        _bindEffect(context, () => runs(source.get()), null);
        throw new Error('halfway');
      });
      customElements.define(name, klass);
      const element = document.createElement(name) as unknown as TestElement;

      expect(() => document.body.appendChild(element)).toThrow('halfway');
      expect(onClear).toHaveBeenCalledOnce();

      source.set('b');
      return flush().then(() => expect(runs.mock.calls).toEqual([['a']]));
    });

    it('throws the error of a render creating no scope as it is', () => {
      const { element, render } = createWithHooks({});
      render.mockImplementation(() => {
        throw new Error('first');
      });

      expect(() => document.body.appendChild(element)).toThrow('first');
    });
  });

  describe('afterRender', () => {
    it('is invoked after the render', () => {
      const calls = new Array<string>();
      const { element, render } = createWithHooks({
        onInit: () => { calls.push('onInit'); },
        afterRender: () => { calls.push('afterRender'); }
      });
      render.mockImplementation(() => {
        calls.push('render');
        return createContext();
      });

      document.body.appendChild(element);

      expect(calls).toEqual(['onInit', 'render', 'afterRender']);
      element.remove();
    });
  });

  describe('onDestroy', () => {
    it('is invoked on disconnection, before clearing the context, which disposes the effects', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({
        onInit: element => {
          element.effect(() => undefined, { onCleanup: () => calls.push('dispose') });
        },
        onDestroy: () => calls.push('onDestroy'),
        onClear: () => calls.push('clear')
      });

      document.body.appendChild(element);
      destroy(element);

      expect(calls).toEqual(['onDestroy', 'clear', 'dispose']);
    });

    it('does not keep the component from being disposed when it throws, nor the removal from going on, its error reported in a microtask', () => {
      const calls = new Array<string>();
      const error = new Error('destroy');
      const { element } = createWithHooks({
        onInit: element => {
          element.effect(() => undefined, { onCleanup: () => calls.push('dispose') });
        },
        onDestroy: () => {
          throw error;
        },
        onClear: () => calls.push('clear')
      });
      const holder = document.body.appendChild(document.createElement('div'));
      const parent = holder.appendChild(document.createElement('div'));
      parent.appendChild(element);
      parent.appendChild(document.createElement('b'));
      const queued = new Array<() => void>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

      try {
        _removeChildren(parent);
      } finally {
        queue.mockRestore();
      }

      expect(parent.childNodes).toHaveLength(0);
      expect(calls).toEqual(['clear', 'dispose']);
      expect(() => queued.forEach(callback => callback())).toThrow(error);
      destroy(holder);
      expect(calls).toEqual(['clear', 'dispose']);
    });
  });

  describe('wrapper of another framework', () => {
    /**
     * Creates an element recording its hooks, marked as its wrapper does before inserting it.
     */
    function createWrapped() {
      const calls = new Array<string>();
      const { element } = createWithHooks({
        onInit: () => calls.push('onInit'),
        afterRender: () => calls.push('afterRender'),
        onDestroy: () => calls.push('onDestroy')
      });
      element.setAttribute(WRAPPED_ATTRIBUTE, '');
      return { element, calls };
    }

    /**
     * Starts an element as its wrapper does once it has given it its inputs.
     */
    const start = (element: HTMLElement) => {
      element.removeAttribute(WRAPPED_ATTRIBUTE);
      (element as unknown as { connectedCallback(): void }).connectedCallback();
    };

    it('renders once the wrapper has given it its inputs, not as it is inserted', () => {
      const { element, calls } = createWrapped();
      document.body.appendChild(element);
      expect(calls).toEqual([]);

      start(element);
      expect(calls).toEqual(['onInit', 'afterRender']);
    });

    it('is not destroyed by a removal before it starts, and starts once it is inserted again', () => {
      const { element, calls } = createWrapped();
      document.body.appendChild(element);
      element.remove();
      expect(calls).toEqual([]);

      element.removeAttribute(WRAPPED_ATTRIBUTE);
      document.body.appendChild(element);
      expect(calls).toEqual(['onInit', 'afterRender']);
    });
  });

  describe('disconnection', () => {
    /**
     * Defines a component whose template renders a paragraph with a listener, a block beside it, a text bound to a
     * signal and the given component, as the generated code does.
     */
    function defineTemplate(source: Signal.State<string>, clicked: NoArgsVoidFunction, nested?: string) {
      const name = `x-base-${counter++}`;
      const render = vi.fn(function (this: CustomElement, nodeStrategy: NodeStrategy) {
        const root = this.shadowRoot!;
        // The root holds the container of a block
        const context = _scope(null, { size: HEADER + 1, nodes: HEADER, containers: HEADER }, nodeStrategy, this);
        const paragraph = document.createElement('p');
        mountNode(paragraph, root, context);
        paragraph.addEventListener('click', clicked);
        addCleanup(context, () => paragraph.removeEventListener('click', clicked));
        _bindEffect(context, (node: HTMLElement) => { node.textContent = source.get(); }, paragraph);
        const block = _scope(context, EMPTY_LAYOUT);
        context[HEADER] = block;
        mountNode(document.createElement('b'), root, block);
        if (nested) {
          mountNode(document.createElement(nested), root, context);
        }

        return context;
      });
      const klass = class extends CustomElement { };
      _defineRender(klass, render);
      customElements.define(name, klass);
      return { element: document.createElement(name) as unknown as TestElement, render };
    }

    /**
     * Defines a component recording its hooks, whose template renders an italic.
     */
    function defineNested() {
      const name = `x-base-${counter++}`;
      const hooks = { onInit: vi.fn(), onDestroy: vi.fn() };
      const klass = class extends CustomElement {
        public onInit = hooks.onInit;
        public onDestroy = hooks.onDestroy;
      };
      _defineRender(klass, function (this: CustomElement, nodeStrategy: NodeStrategy) {
        const context = _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
        mountNode(document.createElement('i'), this.shadowRoot!, context);
        return context;
      });
      customElements.define(name, klass);
      return { name, hooks };
    }

    it('disposes the effects and the listeners of its template, removing none of its nodes, which go with it', async () => {
      const source = new Signal.State('a');
      const clicked = vi.fn();
      const { element } = defineTemplate(source, clicked);
      document.body.appendChild(element);
      const root = element.shadowRoot!;
      const removeChild = vi.spyOn(root, 'removeChild');
      const paragraph = root.querySelector('p')!;
      expect(paragraph.textContent).toBe('a');

      destroy(element);
      source.set('b');
      await flush();
      paragraph.click();

      expect(root.innerHTML).toBe('<p>a</p><b></b>');
      expect(removeChild).not.toHaveBeenCalled();
      expect(clicked).not.toHaveBeenCalled();
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('keeps its render, its children and their state when code outside Xaendar moves it with insertBefore, suspended then resumed', async () => {
      const source = new Signal.State('a');
      const { name, hooks } = defineNested();
      const { element, render } = defineTemplate(source, vi.fn(), name);
      const [before, after] = [document.createElement('div'), document.createElement('div')];
      document.body.append(before, after);
      before.appendChild(element);
      const root = element.shadowRoot!;
      const paragraph = root.querySelector('p')!;
      const nested = root.querySelector(name)!;
      const onInit = hooks.onInit.mock.calls.length;

      after.insertBefore(element, null);
      source.set('b');
      await flush();

      expect(render).toHaveBeenCalledOnce();
      expect(root.querySelector('p')).toBe(paragraph);
      expect(paragraph.textContent).toBe('b');
      expect(root.querySelector(name)).toBe(nested);
      expect(nested.shadowRoot!.innerHTML).toBe('<i></i>');
      expect(hooks.onInit).toHaveBeenCalledTimes(onInit);
      expect(hooks.onDestroy).not.toHaveBeenCalled();
      destroy(element);
    });

    it('ignores the connection and the disconnection the browser runs for a component destroyed and removed meanwhile', () => {
      const { name, hooks } = defineNested();
      const nested = document.createElement(name) as unknown as TestElement;
      document.body.appendChild(nested);
      destroy(nested);
      const removeChild = vi.spyOn(nested.shadowRoot!, 'replaceChildren');

      nested.connectedCallback();
      (nested as unknown as { disconnectedCallback(): void }).disconnectedCallback();

      expect(hooks.onInit).toHaveBeenCalledOnce();
      expect(hooks.onDestroy).toHaveBeenCalledOnce();
      expect(removeChild).not.toHaveBeenCalled();
    });

    it('renders again, its shadow root emptied first, when it is inserted again', () => {
      const { name, hooks } = defineNested();
      const nested = document.createElement(name) as unknown as TestElement;
      document.body.appendChild(nested);
      destroy(nested);

      document.body.appendChild(nested);

      expect(nested.shadowRoot!.innerHTML).toBe('<i></i>');
      expect(hooks.onInit).toHaveBeenCalledTimes(2);
      destroy(nested);
    });
  });

  describe('suspension', () => {
    /**
     * Defines a component reading a signal in a binding of its template, in an effect of its constructor and in one of
     * its `onInit`, recording its hooks and the runs of its effects.
     */
    function defineSuspendable(source: Signal.State<string>, extra: Partial<Record<'onDisconnect' | 'onConnect', () => void>> = {}, hostDirectives?: Constructor<CustomDirective>[]) {
      const calls = new Array<string>();
      const name = `x-base-${counter++}`;
      const render = vi.fn(function (this: CustomElement, nodeStrategy: NodeStrategy) {
        const context = _scope(null, { size: HEADER + 1, nodes: HEADER }, nodeStrategy, this);
        const paragraph = document.createElement('p');
        mountNode(paragraph, this.shadowRoot!, context);
        _bindEffect(context, (node: HTMLElement) => {
          calls.push('binding');
          node.textContent = source.get();
        }, paragraph);
        return context;
      });
      const klass = class extends CustomElement {
        constructor() {
          super();
          this.effect(() => {
            source.get();
            calls.push('constructor effect');
          });
        }

        public onInit(): void {
          calls.push('onInit');
          this.effect(() => {
            source.get();
            calls.push('onInit effect');
          });
        }

        public onDestroy(): void {
          calls.push('onDestroy');
        }

        public onDisconnect(): void {
          calls.push('onDisconnect');
          extra.onDisconnect?.();
        }

        public onConnect(): void {
          calls.push('onConnect');
          extra.onConnect?.();
        }
      };
      if (hostDirectives) {
        Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives } });
      }

      _defineRender(klass, render);
      customElements.define(name, klass);
      return { element: document.createElement(name) as unknown as TestElement, render, calls };
    }

    it('suspends an element removed with the DOM APIs, its effects no longer watching, and resumes it inserted again, without rendering again', async () => {
      const source = new Signal.State('a');
      const { element, render, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      const paragraph = element.shadowRoot!.firstChild as HTMLElement;
      calls.length = 0;

      element.remove();
      expect(calls).toEqual(['onDisconnect']);
      expect(Signal.subtle.hasSinks(source)).toBe(false);

      source.set('b');
      await flush();
      expect(paragraph.textContent).toBe('a');
      expect(calls).toEqual(['onDisconnect']);

      document.body.appendChild(element);
      expect(calls.slice(1, 4).sort()).toEqual(['binding', 'constructor effect', 'onInit effect']);
      expect(calls.at(-1)).toBe('onConnect');
      expect(paragraph.textContent).toBe('b');
      expect(element.shadowRoot!.firstChild).toBe(paragraph);
      expect(render).toHaveBeenCalledOnce();

      calls.length = 0;
      source.set('c');
      await flush();
      expect(calls.sort()).toEqual(['binding', 'constructor effect', 'onInit effect']);
      destroy(element);
      expect(calls).toContain('onDestroy');
    });

    it('runs no effect resuming when no signal it read changed meanwhile', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      element.remove();
      calls.length = 0;

      document.body.appendChild(element);

      expect(calls).toEqual(['onConnect']);
      destroy(element);
    });

    it('destroys an element the framework removes, also once it was suspended and resumed', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      element.remove();
      document.body.appendChild(element);
      calls.length = 0;

      destroy(element);

      expect(calls).toEqual(['onDestroy']);
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('destroys a suspended element asked to by who keeps it aside, once', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      const discard = () => (element as unknown as InstanceType<typeof CustomElement>)[_DISCARD_KEY]();
      element.remove();
      calls.length = 0;

      expect(discard()).toBe(true);
      expect(discard()).toBe(false);
      expect(calls).toEqual(['onDestroy']);
    });

    it('is destroyed when the framework removes it from an element the application took out of the document before, with the ones inside it', () => {
      const [outer, inner] = [defineSuspendable(new Signal.State('a')), defineSuspendable(new Signal.State('b'))];
      const panel = document.body.appendChild(document.createElement('div'));
      outer.element.append(inner.element);
      const text = document.createTextNode('text');
      panel.append(text, outer.element);
      panel.remove();
      outer.calls.length = inner.calls.length = 0;

      destroy(text);
      expect(outer.calls).toEqual([]);

      destroy(outer.element);
      expect([outer.calls, inner.calls]).toEqual([['onDestroy'], ['onDestroy']]);
      expect(outer.element.parentNode).toBeNull();
    });

    it('destroys an element discarded in the document when it leaves it, and suspends it again once it is rendered again', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      calls.length = 0;
      expect((element as unknown as InstanceType<typeof CustomElement>)[_DISCARD_KEY]()).toBe(false);
      expect(calls).toEqual([]);

      element.remove();
      expect(calls).toEqual(['onDestroy']);
      expect(Signal.subtle.hasSinks(source)).toBe(false);

      document.body.appendChild(element);
      calls.length = 0;
      element.remove();
      expect(calls).not.toContain('onDestroy');
    });

    it('destroys a suspended element the framework removes before the browser told it of its insertion', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      element.remove();
      calls.length = 0;

      // The reactions the browser runs late, once the element is out again: the insertion, then the removal
      const reactions = element as unknown as { connectedCallback(): void, disconnectedCallback(): void };
      reactions.connectedCallback();
      reactions.disconnectedCallback();
      expect(calls).toEqual([]);
      asFrameworkRemoval(() => reactions.disconnectedCallback(), undefined);
      expect(calls).toEqual(['onDestroy']);
    });

    it('destroys an element removed with the DOM APIs while a library counts a removal on globalThis', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      calls.length = 0;
      const host = globalThis as { [_EXTERNAL_REMOVALS_KEY]?: number };
      host[_EXTERNAL_REMOVALS_KEY] = 1;
      try {
        element.remove();
      } finally {
        delete host[_EXTERNAL_REMOVALS_KEY];
      }

      expect(calls).toEqual(['onDestroy']);
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('suspends, without destroying it, an element the onDestroy of a component removes with the DOM APIs', () => {
      const source = new Signal.State('a');
      const { element: other, calls } = defineSuspendable(source);
      document.body.appendChild(other);
      const { element } = createWithHooks({ onDestroy: () => other.remove() });
      document.body.appendChild(element);
      calls.length = 0;

      destroy(element);

      expect(calls).toEqual(['onDisconnect']);
      document.body.appendChild(other);
      destroy(other);
    });

    it('suspends, without destroying it, an element the onDestroy of a host directive removes with the DOM APIs', () => {
      const { element: other, calls } = defineSuspendable(new Signal.State('a'));
      document.body.appendChild(other);
      const klass = class extends CustomElement { };
      const Removing = class extends CustomDirective {
        public onDestroy(): void {
          other.remove();
        }
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Removing] } });
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);
      const element = document.body.appendChild(document.createElement(name));
      calls.length = 0;

      destroy(element);

      expect(calls).toEqual(['onDisconnect']);
      document.body.appendChild(other);
      destroy(other);
    });

    describe('put back or destroyed by an onDisconnect', () => {
      /**
       * Creates an element in the document, with two host directives and a cleanup of its context, as a directive of its
       * template, whose suspension and resumption are recorded with the hooks, the one named by `at` running `act`.
       */
      function createActing(at: string, act: (element: CustomElement) => void): { element: CustomElement, calls: string[], source: Signal.State<number> } {
        const source = new Signal.State(0);
        const calls = new Array<string>();
        const run = (name: string) => {
          calls.push(name);
          if (name === at) {
            act(element);
          }
        };
        const record = (name: string) => class extends CustomDirective {
          public onInit(): void {
            this.effect(() => calls.push(`${name} ${source.get()}`));
          }

          public onDisconnect = () => run(`${name} disc`);
          public onConnect = () => run(`${name} conn`);
          public onDestroy = () => run(`${name} destroy`);
        };
        const klass = class extends CustomElement {
          public onDisconnect = () => run('disc');
          public onConnect = () => run('conn');
          public onDestroy = () => run('destroy');
        };
        Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [record('one'), record('two')] } });
        _defineRender(klass, () => {
          const context = _scope(null, EMPTY_LAYOUT);
          _bindEffect(context, () => calls.push(`first ${source.get()}`), null);
          addCleanup(context, { dispose: () => undefined, suspend: () => run('template disc'), resume: () => undefined });
          _bindEffect(context, () => calls.push(`last ${source.get()}`), null);
          return context;
        });
        const name = `x-base-${counter++}`;
        customElements.define(name, klass);
        const element = document.createElement(name) as CustomElement;
        document.body.appendChild(element);
        calls.length = 0;
        return { element, calls, source };
      }

      it.each(['disc', 'one disc', 'template disc'])('goes on when the one recorded as "%s" puts it back', async at => {
        const { element, calls, source } = createActing(at, current => document.body.appendChild(current));

        element.remove();

        expect(element.isConnected).toBe(true);
        expect(element[IS_RENDERED]()).toBe(true);
        expect(calls.filter(call => /^(one|two)? ?conn$/.test(call)).length).toBe(calls.filter(call => /^(one|two)? ?disc$/.test(call)).length);
        calls.length = 0;
        source.set(1);
        await flush();
        expect(calls.toSorted()).toEqual(['first 1', 'last 1', 'one 1', 'two 1']);
        destroy(element);
      });

      it('runs no onDisconnect of a host directive once an onDisconnect destroyed the element', () => {
        const { element, calls } = createActing('disc', current => current[_DISCARD_KEY]());

        element.remove();

        expect(calls).toEqual(['disc', 'destroy', 'one destroy', 'two destroy']);
      });
    });

    it('reports the error of onDisconnect and of onConnect, suspending and resuming it all the same', async () => {
      const source = new Signal.State('a');
      const error = new Error('hook');
      const { element } = defineSuspendable(source, { onDisconnect: () => { throw error; }, onConnect: () => { throw error; } });
      document.body.appendChild(element);
      const queued = new Array<() => void>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

      try {
        element.remove();
        expect(Signal.subtle.hasSinks(source)).toBe(false);
        document.body.appendChild(element);
        expect(Signal.subtle.hasSinks(source)).toBe(true);
      } finally {
        queue.mockRestore();
      }

      expect(errorsOf(queued)).toEqual([error, error]);
      destroy(element);
    });

    it('does nothing for a connection the browser runs late, once the element was removed again', () => {
      const source = new Signal.State('a');
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      element.remove();
      calls.length = 0;

      element.connectedCallback();
      element.disconnectedCallback();

      expect(calls).toEqual([]);
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('suspends again what resumed after an effect resuming removed the element again', async () => {
      const source = new Signal.State('a');
      const later = new Signal.State(0);
      let removing = false;
      const { element, calls } = defineSuspendable(source, {}, [class extends CustomDirective {
        public onInit(): void {
          this.effect(() => later.get());
        }
      }]);
      document.body.appendChild(element);
      element.effect(() => {
        if (source.get() === 'b' && removing) {
          removing = false;
          element.remove();
        }
      });
      element.effect(() => {
        later.get();
      });
      element.remove();
      source.set('b');
      removing = true;
      calls.length = 0;

      document.body.appendChild(element);
      await flush();

      expect(element.isConnected).toBe(false);
      expect(calls).not.toContain('onConnect');
      expect(Signal.subtle.hasSinks(source)).toBe(false);
      expect(Signal.subtle.hasSinks(later)).toBe(false);
    });

    it('suspends again what resumed after an effect resuming removed again an element without host directives', async () => {
      const source = new Signal.State('a');
      let removing = false;
      const { element } = defineSuspendable(source);
      document.body.appendChild(element);
      element.effect(() => {
        if (source.get() === 'b' && removing) {
          removing = false;
          element.remove();
        }
      });
      element.remove();
      source.set('b');
      removing = true;

      document.body.appendChild(element);
      await flush();

      expect(element.isConnected).toBe(false);
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('stops resuming once an effect resuming makes the framework destroy the element', () => {
      const source = new Signal.State('a');
      let destroying = false;
      const { element, calls } = defineSuspendable(source);
      document.body.appendChild(element);
      element.effect(() => {
        if (source.get() === 'b' && destroying) {
          destroying = false;
          destroy(element);
        }
      });
      element.remove();
      source.set('b');
      destroying = true;
      calls.length = 0;

      document.body.appendChild(element);

      expect(calls).toContain('onDestroy');
      expect(calls).not.toContain('onConnect');
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('creates an effect while it is suspended waiting for the element to resume, after a first run', async () => {
      const source = new Signal.State('a');
      const { element } = defineSuspendable(source);
      document.body.appendChild(element);
      element.remove();
      const run = vi.fn(() => source.get());

      element.effect(run);
      source.set('b');
      await flush();
      expect(run).toHaveBeenCalledOnce();

      document.body.appendChild(element);
      expect(run).toHaveBeenCalledTimes(2);
      destroy(element);
    });

    it('suspends the effects a host directive creates while it is suspended, not the ones created by an effect resuming', async () => {
      const source = new Signal.State('a');
      const runs = new Array<string>();
      class Observing extends CustomDirective {
        public onInit(): void {
          this.effect(() => {
            const value = source.get();
            runs.push(`outer ${value}`);
            this.effect(() => runs.push(`inner ${source.get()}`));
          });
        }
      }
      const { element } = defineSuspendable(source, {}, [Observing]);
      document.body.appendChild(element);
      element.remove();
      const directive = (element as unknown as CustomElement).hostDirectives.get(Observing)!;
      directive.effect(() => runs.push(`late ${source.get()}`));
      expect(Signal.subtle.hasSinks(source)).toBe(false);

      runs.length = 0;
      source.set('b');
      await flush();
      expect(runs).toEqual([]);

      document.body.appendChild(element);
      expect(runs).toContain('outer b');
      expect(runs).toContain('late b');
      runs.length = 0;
      source.set('c');
      await flush();
      // The first one, the one created as the outer one resumed, and the one it creates now
      expect(runs.filter(run => run === 'inner c')).toHaveLength(3);
      destroy(element);
      expect(Signal.subtle.hasSinks(source)).toBe(false);
    });

    it('stops and starts again its queries', () => {
      const source = new Signal.State('a');
      const { element } = defineSuspendable(source);
      const connect = vi.fn();
      const disconnect = vi.fn();
      (element as unknown as CustomElement)[QUERIES] = [fakeQuery(connect, disconnect), fakeQuery()];
      document.body.appendChild(element);
      connect.mockClear();

      element.remove();
      expect(disconnect).toHaveBeenCalledOnce();
      document.body.appendChild(element);
      expect(connect).toHaveBeenCalledOnce();

      (element as unknown as CustomElement)[QUERIES] = fakeQuery(connect, disconnect);
      element.remove();
      document.body.appendChild(element);
      expect(connect).toHaveBeenCalledTimes(2);
      destroy(element);
    });

    it('keeps the components its constructor created', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      let child: InstanceType<typeof Child> | undefined;
      const name = `x-base-${counter++}`;
      const klass = class extends CustomElement {
        constructor() {
          super();
          child = createComponent(Child, { owner: this, target: document.body }).element;
        }
      };
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      customElements.define(name, klass);
      const element = document.createElement(name);
      document.body.appendChild(element);

      element.remove();
      document.body.appendChild(element);

      expect(child!.isConnected).toBe(true);
      expect(child!.destroyed).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
      destroy(element);
      expect(child!.destroyed).toHaveBeenCalledOnce();
    });

    it('suspends and resumes its host directives, invoking their onDisconnect and onConnect', async () => {
      const source = new Signal.State(0);
      const calls = new Array<string>();
      const Directive = class extends CustomDirective {
        public onInit(): void {
          this.effect(() => calls.push(`effect ${source.get()}`));
        }

        public onDisconnect(): void {
          calls.push('directive onDisconnect');
        }

        public onConnect(): void {
          calls.push('directive onConnect');
        }
      };
      const Plain = class extends CustomDirective { };
      const name = `x-base-${counter++}`;
      const klass = class extends CustomElement { };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Directive, Plain] } });
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      customElements.define(name, klass);
      const element = document.createElement(name);
      document.body.appendChild(element);
      calls.length = 0;

      element.remove();
      source.set(1);
      await flush();
      document.body.appendChild(element);

      expect(calls).toEqual(['directive onDisconnect', 'effect 1', 'directive onConnect']);
      destroy(element);
    });

    it('starts, suspends and resumes when it is a form, whatever the names of its fields', () => {
      const calls = new Array<string>();
      const hide = (form: HTMLFormElement, ...names: string[]) => {
        for (const name of names) {
          Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
        }
      };
      /**
       * A form whose field hides its class from its construction on, as the ones the parser creates.
       */
      class NamedFields extends HTMLFormElement {
        constructor() {
          super();
          hide(this, 'constructor');
        }
      }
      class Form extends customElementOf(NamedFields) {
        public onInit(): void {
          calls.push('onInit');
        }

        public onConnect(): void {
          calls.push('onConnect');
        }

        public onDisconnect(): void {
          calls.push('onDisconnect');
        }
      }
      Object.defineProperty(Form, Symbol.for('Symbol.metadata'), { value: { extends: 'form' } });
      const name = `x-base-${counter++}`;
      customElements.define(name, Form, { extends: 'form' });
      const form = document.createElement('form', { is: name });
      hide(form, 'shadowRoot', 'hasAttribute', 'getRootNode', 'isConnected');
      // happy-dom calls no callback of a customized built-in element
      const callbacks = form as unknown as { connectedCallback: NoArgsVoidFunction, disconnectedCallback: NoArgsVoidFunction };

      document.body.append(form);
      callbacks.connectedCallback();
      form.remove();
      callbacks.disconnectedCallback();
      document.body.append(form);
      callbacks.connectedCallback();

      expect(calls).toEqual(['onInit', 'onDisconnect', 'onConnect']);
      form.remove();
    });

    describe('removed or moved again by its code while it resumes', () => {
      /**
       * Creates an element with three host directives, in the document, whose hooks and the ones of its directives are
       * recorded, taken out and ready to be inserted again.
       *
       * @param act - Run by an effect of the first directive as it resumes.
       * @param connected - Run by the `onConnect` of the second directive.
       * @returns The element and the calls recorded from then on.
       */
      function createLeft(act: (element: CustomElement) => void, connected: (element: CustomElement) => void = () => undefined): { element: CustomElement, calls: string[] } {
        const source = new Signal.State(0);
        const calls = new Array<string>();
        const record = (name: string) => class extends CustomDirective {
          public onInit(): void {
            if (name === 'one') {
              this.effect(() => source.get() && act(this.element as CustomElement));
            }
          }

          public onConnect(): void {
            calls.push(`${name} onConnect`);
            if (name === 'two') {
              connected(this.element as CustomElement);
            }
          }

          public onDisconnect(): void {
            calls.push(`${name} onDisconnect`);
          }
        };
        const name = `x-base-${counter++}`;
        const klass = class extends CustomElement {
          public onConnect(): void {
            calls.push('onConnect');
          }

          public onDisconnect(): void {
            calls.push('onDisconnect');
          }
        };
        Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [record('one'), record('two'), record('three')] } });
        _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
        customElements.define(name, klass);
        const element = document.createElement(name) as CustomElement;
        document.body.appendChild(element);
        element.remove();
        source.set(1);
        calls.length = 0;
        return { element, calls };
      }

      const RESUMED = ['one onConnect', 'two onConnect', 'three onConnect', 'onConnect'];

      it('runs no onConnect out of the document, then each one once when it is inserted again', () => {
        let acting = true;
        const { element, calls } = createLeft(current => acting && current.remove());

        document.body.appendChild(element);
        expect(calls).toEqual([]);

        acting = false;
        document.body.appendChild(element);
        expect(calls).toEqual(RESUMED);
        destroy(element);
      });

      it('runs the onDisconnect of the host directives whose onConnect ran, and no other onConnect', () => {
        const { element, calls } = createLeft(() => undefined, current => current.remove());

        document.body.appendChild(element);

        expect(element.isConnected).toBe(false);
        expect(calls).toEqual(['one onConnect', 'two onConnect', 'one onDisconnect', 'two onDisconnect']);
      });

      it('runs each onConnect once when an effect moves it', () => {
        let acting = true;
        const target = document.body.appendChild(document.createElement('div'));
        const { element, calls } = createLeft(current => {
          if (acting) {
            acting = false;
            target.appendChild(current);
          }
        });

        document.body.appendChild(element);

        expect(element.parentNode).toBe(target);
        expect(calls).toEqual(RESUMED);
        element.remove();
        expect(calls.slice(RESUMED.length)).toEqual(['onDisconnect', 'one onDisconnect', 'two onDisconnect', 'three onDisconnect']);
        target.remove();
      });

      it('runs every onDisconnect again once it rendered again, destroyed while it was suspended', () => {
        const { element, calls } = createLeft(() => undefined);
        element[_DISCARD_KEY]();

        document.body.appendChild(element);
        element.remove();

        expect(calls).toEqual(['onDisconnect', 'one onDisconnect', 'two onDisconnect', 'three onDisconnect']);
      });
    });

    it('reports the error of the onDisconnect and of the onConnect of a host directive, the other ones going on', async () => {
      const error = new Error('directive');
      const calls = new Array<string>();
      const Throwing = class extends CustomDirective {
        public onDisconnect(): void {
          throw error;
        }

        public onConnect(): void {
          throw error;
        }
      };
      const Other = class extends CustomDirective {
        public onDisconnect(): void {
          calls.push('onDisconnect');
        }

        public onConnect(): void {
          calls.push('onConnect');
        }
      };
      const name = `x-base-${counter++}`;
      const klass = class extends CustomElement { };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Throwing, Other] } });
      _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
      customElements.define(name, klass);
      const element = document.createElement(name);
      document.body.appendChild(element);
      const queued = new Array<() => void>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

      try {
        element.remove();
        document.body.appendChild(element);
      } finally {
        queue.mockRestore();
      }

      expect(calls).toEqual(['onDisconnect', 'onConnect']);
      expect(errorsOf(queued)).toEqual([error, error]);
      destroy(element);
    });

    describe('moved by the framework', () => {
      /**
       * Moves an element to the start of its parent as a browser without `moveBefore` does: its reactions run once it is in
       * its new place, where happy-dom runs the disconnection before the insertion.
       */
      function moveAsBrowser(element: TestElement, meanwhile?: NoArgsVoidFunction): void {
        const reactions = element as unknown as { connectedCallback(): void, disconnectedCallback(): void };
        const parent = element.parentNode as ShadowRoot | HTMLElement;
        Object.assign(parent, { moveBefore: () => {
          meanwhile?.();
          reactions.disconnectedCallback();
          reactions.connectedCallback();
        } });
        try {
          _moveNode(parent, element, parent.firstChild);
        } finally {
          delete (parent as Partial<HTMLElement>).moveBefore;
        }
      }

      it('stays as it is when the browser disconnects and connects it again, running no hook', async () => {
        const source = new Signal.State('a');
        const hooks = { onDisconnect: vi.fn(), onConnect: vi.fn() };
        const { element, render } = defineSuspendable(source, hooks);
        document.body.appendChild(element);
        const run = vi.fn(() => source.get());
        element.effect(run);

        moveAsBrowser(element);

        expect(hooks.onDisconnect).not.toHaveBeenCalled();
        expect(hooks.onConnect).not.toHaveBeenCalled();
        expect(render).toHaveBeenCalledOnce();
        source.set('b');
        await flush();
        expect(run).toHaveBeenCalledTimes(2);
        destroy(element);
      });

      it('stays as it is once its render threw, instead of rendering again over what it rendered', () => {
        const onInit = vi.fn();
        const { element, render } = createWithHooks({ onInit });
        render.mockImplementation(() => {
          element.shadowRoot!.append('before');
          throw new Error('render');
        });
        expect(() => document.body.appendChild(element)).toThrow('render');

        moveAsBrowser(element);

        expect(onInit).toHaveBeenCalledOnce();
        expect(render).toHaveBeenCalledOnce();
        expect(element.shadowRoot!.textContent).toBe('before');
        destroy(element);
      });

      it('is suspended when the code run meanwhile removes it from the document', () => {
        const hooks = { onDisconnect: vi.fn(), onConnect: vi.fn() };
        const { element } = defineSuspendable(new Signal.State('a'), hooks);
        document.body.appendChild(element);

        moveAsBrowser(element, () => element.remove());

        expect(hooks.onDisconnect).toHaveBeenCalledOnce();
        expect(hooks.onConnect).not.toHaveBeenCalled();
      });

      it('goes on waiting for its hydration, keeping what its constructor created', () => {
        const host = document.body.appendChild(document.createElement('div'));
        const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(`x-base-${counter++}`));
        element.attachShadow({ mode: 'open' });
        const klass = class extends CustomElement { };
        _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
        customElements.define(element.localName, klass);
        const waiting = element as unknown as TestElement;
        const clear = vi.fn();
        addCleanup(waiting._xdContext, clear);

        moveAsBrowser(waiting);

        expect((element as unknown as Record<typeof WAITS_FOR_HYDRATION, () => boolean>)[WAITS_FOR_HYDRATION]()).toBe(true);
        expect(clear).not.toHaveBeenCalled();
        host.remove();
        expect(clear).toHaveBeenCalledOnce();
      });
    });
  });

  describe('adoptedCallback', () => {
    // happy-dom keeps the stylesheets of a shadow root whose document changes: emptied here, as the browser does
    const adopt = (element: TestElement) => {
      element.shadowRoot!.adoptedStyleSheets = [];
      (element as unknown as { adoptedCallback(): void }).adoptedCallback();
    };

    it('adopts again the stylesheets of an element going into another document, suspended or moved by the framework, once it has rendered', () => {
      const own = new CSSStyleSheet();
      const element = create(createContext(), own);
      adopt(element);
      expect(element.shadowRoot!.adoptedStyleSheets).toEqual([]);

      document.body.appendChild(element);
      adopt(element);
      expect(element.shadowRoot!.adoptedStyleSheets).toEqual([own]);
      element.remove();
      adopt(element);
      expect(element.shadowRoot!.adoptedStyleSheets).toEqual([own]);

      document.body.appendChild(element);
      destroy(element);
      adopt(element);
      expect(element.shadowRoot!.adoptedStyleSheets).toEqual([]);
    });

    it('adopts nothing for an element without stylesheets', () => {
      const element = create(createContext());
      document.body.appendChild(element);

      adopt(element);

      expect(element.shadowRoot!.adoptedStyleSheets).toEqual([]);
      destroy(element);
    });
  });

  describe('connectedMoveCallback', () => {
    it('keeps the render and the effects of an element moved with moveBefore, running no hook', async () => {
      const onInit = vi.fn();
      const onDestroy = vi.fn();
      const { element, context, render } = createWithHooks({ onInit, onDestroy });
      document.body.appendChild(element);
      const source = new Signal.State(0);
      const run = vi.fn(() => source.get());
      element.effect(run);
      onInit.mockClear();

      (element as unknown as { connectedMoveCallback(): void }).connectedMoveCallback();
      source.set(1);
      await flush();

      expect(onInit).not.toHaveBeenCalled();
      expect(onDestroy).not.toHaveBeenCalled();
      expect(render).toHaveBeenCalledOnce();
      expect(element._xdContext).toBe(context);
      expect(run).toHaveBeenCalledTimes(2);
      element.remove();
    });
  });

  describe('queries', () => {
    it('starts its query right after the render, before afterRender', () => {
      const calls = new Array<string>();
      const { element, render } = createWithHooks({ afterRender: () => { calls.push('afterRender'); } });
      render.mockImplementation(() => {
        calls.push('render');
        return createContext();
      });
      (element as unknown as CustomElement)[QUERIES] = fakeQuery(() => calls.push('query'));

      document.body.appendChild(element);

      expect(calls).toEqual(['render', 'query', 'afterRender']);
      element.remove();
    });

    it('stops its query after onDestroy and the clearing of the context', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({ onDestroy: () => calls.push('onDestroy'), onClear: () => calls.push('clear') });
      (element as unknown as CustomElement)[QUERIES] = fakeQuery(undefined, () => calls.push('query'));

      document.body.appendChild(element);
      destroy(element);

      expect(calls).toEqual(['onDestroy', 'clear', 'query']);
    });

    it('starts and stops each of its queries, in order, when it holds several', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({});
      (element as unknown as CustomElement)[QUERIES] = [
        fakeQuery(() => calls.push('start first'), () => calls.push('stop first')),
        fakeQuery(() => calls.push('start second'), () => calls.push('stop second'))
      ];

      document.body.appendChild(element);
      element.remove();

      expect(calls).toEqual(['start first', 'start second', 'stop first', 'stop second']);
    });

    it('tells it is rendered from the start of its queries to its removal', () => {
      const states = new Array<string>();
      const { element, render } = createWithHooks({
        onInit: element => states.push(`onInit ${(element as unknown as CustomElement)[IS_RENDERED]()}`),
        afterRender: () => states.push(`afterRender ${(element as unknown as CustomElement)[IS_RENDERED]()}`)
      });
      const custom = element as unknown as CustomElement;
      render.mockImplementation(() => {
        states.push(`render ${custom[IS_RENDERED]()}`);
        return createContext();
      });
      custom[QUERIES] = fakeQuery(() => states.push(`query ${custom[IS_RENDERED]()}`));
      expect(custom[IS_RENDERED]()).toBe(false);

      document.body.appendChild(element);
      expect(states).toEqual(['onInit false', 'render false', 'query false', 'afterRender true']);
      expect(custom[IS_RENDERED]()).toBe(true);

      element.remove();
      expect(custom[IS_RENDERED]()).toBe(false);
    });
  });

  describe('host bindings', () => {
    it('binds the host element after starting its queries, before afterRender, and unbinds it on disconnection', () => {
      const calls = new Array<string>();
      const { element, render } = createWithHooks({ afterRender: () => { calls.push('afterRender'); } });
      render.mockImplementation(() => {
        calls.push('render');
        return createContext();
      });
      (element as unknown as CustomElement)[QUERIES] = fakeQuery(() => calls.push('query'));
      const metadata: DecoratorMetadataObject = {};
      const read = () => {
        calls.push('binding');
        return 'switch';
      };
      (HostAttribute('role') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'role', static: false, metadata, access: { get: read } });
      Object.defineProperty(element.constructor, Symbol.for('Symbol.metadata'), { value: metadata });

      document.body.appendChild(element);
      expect(calls).toEqual(['render', 'query', 'binding', 'afterRender']);
      expect(element.getAttribute('role')).toBe('switch');

      destroy(element);
      expect(element.hasAttribute('role')).toBe(false);
    });
  });

  describe('host directives', () => {
    /**
     * Directive recording the calls of its lifecycle in the given list, and the effects it creates.
     */
    function createDirective(calls: string[], onCleanup?: NoArgsVoidFunction) {
      return class extends CustomDirective {
        public onInit(): void {
          calls.push('directive onInit');
          this.effect(() => undefined, { onCleanup });
        }

        public onDestroy(): void {
          calls.push('directive onDestroy');
        }
      };
    }

    /**
     * Builds a component declaring the given host directives, recording its own lifecycle in the same list.
     */
    function createHost(calls: string[], ...directives: Constructor<CustomDirective>[]) {
      const context = createContext(() => calls.push('clear'));
      const klass = class extends CustomElement {
        public onInit(): void {
          calls.push('onInit');
        }

        public onDestroy(): void {
          calls.push('onDestroy');
        }
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: directives } });
      _defineRender(klass, () => {
        calls.push('render');
        return context;
      });
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);

      return document.createElement(name) as unknown as TestElement;
    }

    it('are available before the component is connected', () => {
      const Directive = createDirective([]);
      const element = createHost([], Directive);

      expect((element as unknown as CustomElement).hostDirectives.get(Directive)).toBeInstanceOf(Directive);
    });

    it('is empty for a component declaring none', () => {
      const element = create() as unknown as CustomElement;
      expect(element.hostDirectives.size).toBe(0);
      // Nothing empty is held by the element
      expect([QUERIES in element, '_xdHostDirectives' in element, '_xdHostDirectivesContext' in element]).toEqual([false, false, false]);
    });

    it('are started before the component, which finds them ready, and stopped after it', () => {
      const calls = new Array<string>();
      const element = createHost(calls, createDirective(calls));

      document.body.appendChild(element);
      destroy(element);

      expect(calls).toEqual(['directive onInit', 'onInit', 'render', 'onDestroy', 'clear', 'directive onDestroy']);
    });

    it('invoke afterRender once the component has rendered and bound its host, before its own afterRender', () => {
      const calls = new Array<string>();
      const Directive = class extends CustomDirective {
        public onInit(): void {
          calls.push('directive onInit');
        }

        public afterRender(): void {
          calls.push('directive afterRender');
        }
      };
      const klass = class extends CustomElement {
        public onInit(): void {
          calls.push('onInit');
        }

        public afterRender(): void {
          calls.push('afterRender');
        }
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Directive] } });
      _defineRender(klass, () => {
        calls.push('render');
        return createContext();
      });
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);
      const element = document.createElement(name);

      document.body.appendChild(element);
      expect(calls).toEqual(['directive onInit', 'onInit', 'render', 'directive afterRender', 'afterRender']);

      destroy(element);
      document.body.appendChild(element);
      expect(calls.filter(call => call === 'directive afterRender')).toHaveLength(2);
      destroy(element);
    });

    it('dispose their effects on disconnection, and are started again on reconnection', () => {
      const calls = new Array<string>();
      const onCleanup = vi.fn();
      const element = createHost(calls, createDirective(calls, onCleanup));

      document.body.appendChild(element);
      expect(onCleanup).not.toHaveBeenCalled();
      destroy(element);
      expect(onCleanup).toHaveBeenCalledOnce();

      document.body.appendChild(element);
      destroy(element);
      expect(onCleanup).toHaveBeenCalledTimes(2);
      expect(calls.filter(call => call === 'directive onInit')).toHaveLength(2);
    });

    it('dispose the effects of every host directive at each disconnection, when several are connected again', () => {
      const calls = new Array<string>();
      const [first, second] = [vi.fn(), vi.fn()];
      const element = createHost(calls, createDirective(calls, first), createDirective(calls, second));

      for (let i = 1; i <= 3; i++) {
        document.body.appendChild(element);
        destroy(element);
        expect(first).toHaveBeenCalledTimes(i);
        expect(second).toHaveBeenCalledTimes(i);
      }
    });

    it('are all stopped, and their effects disposed, when the onDestroy of one throws, its error reported in a microtask', () => {
      const calls = new Array<string>();
      const onCleanup = vi.fn();
      const error = new Error('directive destroy');
      const Throwing = class extends CustomDirective {
        public onDestroy(): void {
          throw error;
        }
      };
      const element = createHost(calls, Throwing, createDirective(calls, onCleanup));
      document.body.appendChild(element);
      const queued = new Array<() => void>();
      const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

      try {
        destroy(element);
      } finally {
        queue.mockRestore();
      }

      expect(calls).toContain('directive onDestroy');
      expect(onCleanup).toHaveBeenCalledOnce();
      expect(queued.some(callback => {
        try {
          callback();
          return false;
        } catch (thrown) {
          return thrown === error;
        }
      })).toBe(true);
    });

    it('are not started when the component cannot render', () => {
      const calls = new Array<string>();
      const klass = class extends CustomElement { };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [createDirective(calls)] } });
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);
      const element = document.createElement(name) as unknown as TestElement;

      expect(() => document.body.appendChild(element)).toThrow('does not seem to have a Render Function');
      expect(calls).toEqual([]);
    });
  });

  describe('effect', () => {
    it('starts at the connection an effect created before it, and creates it again at a reinsertion until its disposer is called', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const onCleanup = vi.fn();
      const { element } = createWithHooks({});
      const dispose = element.effect(() => spy(state.get()), { onCleanup });
      state.set(1);
      await flush();
      expect(spy).not.toHaveBeenCalled();
      state.set(0);

      document.body.appendChild(element);
      expect(spy.mock.calls).toEqual([[0]]);
      destroy(element);
      expect(onCleanup).toHaveBeenCalledOnce();

      document.body.appendChild(element);
      expect(spy.mock.calls).toEqual([[0], [0]]);
      state.set(1);
      await flush();
      expect(spy.mock.calls).toEqual([[0], [0], [1]]);

      dispose();
      expect(onCleanup).toHaveBeenCalledTimes(2);
      destroy(element);
      document.body.appendChild(element);
      expect(spy).toHaveBeenCalledTimes(3);
      destroy(element);
    });

    it('keeps an effect and a component created while a branch renders inline into its scope until the element is removed, not until the branch is hidden', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const { element } = createWithHooks({});
      document.body.appendChild(element);
      let child!: InstanceType<typeof Child>;
      // A branch reserving no slot for cleanups, as one without listeners: code of the component runs while it renders
      const branch: Branch & InlineBranch = {
        block: () => {
          element.effect(() => spy(state.get()));
          child = createComponent(Child, { owner: element as unknown as CustomElement, target: document.body }).element;
          return undefined;
        },
        base: HEADER, size: 0, nodes: []
      };

      renderInline(element._xdContext, branch, element.shadowRoot as unknown as HTMLElement, null, CREATE_NODES);
      clearInline(element._xdContext, branch, true, null);
      state.set(1);
      await flush();
      expect(spy.mock.calls).toEqual([[0], [1]]);
      expect(child.destroyed).not.toHaveBeenCalled();

      destroy(element);
      state.set(2);
      await flush();
      expect(spy.mock.calls).toEqual([[0], [1]]);
      expect(child.destroyed).toHaveBeenCalledOnce();
      expect(Object.keys(element._xdContext)).not.toContain('NaN');
    });

    it('creates again the effects created before the first connection before onInit, those of onInit once per connection', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({ onInit: host => host.effect(() => calls.push('onInit')) });
      const dispose = element.effect(() => calls.push('first'));
      element.effect(() => calls.push('second'));
      dispose();

      document.body.appendChild(element);
      destroy(element);
      document.body.appendChild(element);
      destroy(element);

      expect(calls).toEqual(['second', 'onInit', 'second', 'onInit']);
    });

    it('starts an effect created before the first connection once the inputs are set, before onInit', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({ onInit: () => calls.push('onInit') });
      const values = element as unknown as { value: number };
      values.value = 0;
      element.effect(() => calls.push(`effect ${values.value}`));

      values.value = 1;
      document.body.appendChild(element);
      element.remove();

      expect(calls).toEqual(['effect 1', 'onInit']);
    });

    it('stops its connection when an effect created before it removes the element in its first run', () => {
      const onInit = vi.fn();
      const { element, render } = createWithHooks({ onInit });
      element.effect(() => element.remove());

      document.body.appendChild(element);

      expect(element.isConnected).toBe(false);
      expect(onInit).not.toHaveBeenCalled();
      expect(render).not.toHaveBeenCalled();
    });

    it('creates no other effect, and keeps none, when one created before it removes the element in its first run', async () => {
      const state = new Signal.State(0);
      const runs = new Array<string>();
      const { element } = createWithHooks({});
      let first = true;
      element.effect(() => {
        runs.push(`a ${state.get()}`);
        if (first) {
          first = false;
          element.remove();
        }
      });
      element.effect(() => runs.push(`b ${state.get()}`));

      document.body.appendChild(element);
      state.set(1);
      await flush();

      expect(runs).toEqual(['a 0']);
      expect(Signal.subtle.hasSinks(state)).toBe(false);

      // Inserted again, both start
      document.body.appendChild(element);
      expect(runs).toEqual(['a 0', 'a 1', 'b 1']);
      element.remove();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('creates its effects once when one created before it moves the element in its first run, whose disposers dispose them', async () => {
      const state = new Signal.State(0);
      const runs = new Array<string>();
      const { element } = createWithHooks({});
      const other = document.createElement('div');
      document.body.appendChild(other);
      let first = true;
      element.effect(() => {
        runs.push(`a ${state.get()}`);
        if (first) {
          first = false;
          other.appendChild(element);
        }
      });
      const disposeSecond = element.effect(() => runs.push(`b ${state.get()}`));

      document.body.appendChild(element);
      expect(element.parentNode).toBe(other);
      state.set(1);
      await flush();
      expect(runs).toEqual(['a 0', 'a 0', 'b 0', 'a 1', 'b 1']);

      disposeSecond();
      state.set(2);
      await flush();
      expect(runs.slice(5)).toEqual(['a 2']);

      element.remove();
      other.remove();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('subscribes nothing for an element never inserted, as a clone', () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const { element } = createWithHooks({});
      element.effect(() => spy(state.get()));
      const clone = element.cloneNode() as unknown as TestElement;
      clone.effect(() => spy(state.get()));

      expect(spy).not.toHaveBeenCalled();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('disposes an effect whose first run removes the element from its onInit, or destroys it later', async () => {
      const state = new Signal.State(0);
      const runs = vi.fn(() => state.get());
      const { element } = createWithHooks({
        onInit: host => {
          host.effect(() => {
            runs();
            host.remove();
          });
        }
      });
      const { element: late } = createWithHooks({});
      document.body.appendChild(late);

      document.body.appendChild(element);
      late.effect(() => {
        runs();
        destroy(late);
      });
      state.set(1);
      await flush();

      expect(runs).toHaveBeenCalledTimes(2);
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('creates once an effect of its onInit whose first run moves the element', async () => {
      const state = new Signal.State(0);
      const runs = vi.fn();
      const holder = document.body.appendChild(document.createElement('div'));
      const { element } = createWithHooks({
        onInit: host => {
          host.effect(() => {
            runs(state.get());
            host.parentNode !== holder && holder.appendChild(host);
          });
        }
      });

      document.body.appendChild(element);
      runs.mockClear();
      state.set(1);
      await flush();

      expect(runs).toHaveBeenCalledOnce();
      holder.remove();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('disposes for good an effect created before the first connection whose first run calls its disposer', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const onCleanup = vi.fn();
      const { element } = createWithHooks({});
      const dispose: NoArgsVoidFunction = element.effect(() => {
        spy(state.get());
        dispose();
      }, { onCleanup });

      document.body.appendChild(element);
      state.set(1);
      await flush();
      expect(spy.mock.calls).toEqual([[0]]);
      expect(onCleanup).toHaveBeenCalledOnce();
      expect(Signal.subtle.hasSinks(state)).toBe(false);

      element.remove();
      document.body.appendChild(element);
      expect(spy).toHaveBeenCalledOnce();
      element.remove();
    });

    it('does not create an effect created before the first connection that the first run of an earlier one disposed', () => {
      const calls = new Array<string>();
      const { element } = createWithHooks({});
      let disposeSecond: NoArgsVoidFunction = () => undefined;
      element.effect(() => {
        calls.push('first');
        disposeSecond();
      });
      disposeSecond = element.effect(() => calls.push('second'));

      document.body.appendChild(element);
      destroy(element);
      document.body.appendChild(element);
      destroy(element);

      expect(calls).toEqual(['first', 'first']);
    });

    it('starts at its connection an effect of an element rendered on the server, not while it waits for the component holding it', () => {
      const spy = vi.fn();
      const name = `x-base-${counter++}`;
      const klass = class extends CustomElement { };
      _defineRender(klass, () => createContext());
      const host = document.createElement('div');
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(name)) as unknown as TestElement;
      // Upgraded holding the mark of an element the server rendered, inside a shadow root no component adopted: it waits
      element.setAttribute('data-xd-client', '');
      document.body.appendChild(host);
      customElements.define(name, klass);
      element.effect(spy);
      expect(spy).not.toHaveBeenCalled();

      // Removed while waiting for the component holding it
      host.remove();
      element.remove();
      document.body.appendChild(element);

      expect(spy).toHaveBeenCalledOnce();
      element.remove();
    });

    it('starts no host directive, nor itself, once a host directive created before it removes it in its first run', async () => {
      const state = new Signal.State(0);
      const calls = new Array<string>();
      const First = class extends CustomDirective {
        public readonly stop = this.effect(() => {
          calls.push(`first ${state.get()}`);
          this.element.remove();
        });

        public onInit(): void {
          calls.push('first onInit');
        }
      };
      const Second = class extends CustomDirective {
        public readonly stop = this.effect(() => calls.push(`second ${state.get()}`));

        public onInit(): void {
          calls.push('second onInit');
        }
      };
      const klass = class extends CustomElement {
        public onInit(): void {
          calls.push('onInit');
        }
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [First, Second] } });
      _defineRender(klass, () => createContext());
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);
      const element = document.createElement(name);

      document.body.appendChild(element);
      state.set(1);
      await flush();

      expect(calls).toEqual(['first 0']);
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('starts again the effects its host directives created before it started, at each insertion', async () => {
      const state = new Signal.State(0);
      const runs = new Array<string>();
      const Directive = class extends CustomDirective {
        constructor() {
          super();
          this.effect(() => runs.push(`own ${state.get()}`));
        }

        public watch(fn: () => void): void {
          this.effect(fn);
        }
      };
      const klass = class extends CustomElement {
        constructor() {
          super();
          (this.hostDirectives.get(Directive) as InstanceType<typeof Directive>).watch(() => runs.push(`watched ${state.get()}`));
        }
      };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Directive] } });
      _defineRender(klass, () => createContext());
      const name = `x-base-${counter++}`;
      customElements.define(name, klass);

      // Never inserted: nothing runs
      document.createElement(name);
      expect(runs).toEqual([]);
      expect(Signal.subtle.hasSinks(state)).toBe(false);

      const element = document.createElement(name);
      document.body.appendChild(element);
      destroy(element);
      document.body.appendChild(element);
      state.set(1);
      await flush();
      expect(runs).toEqual(['own 0', 'watched 0', 'own 0', 'watched 0', 'own 1', 'watched 1']);

      destroy(element);
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('subscribes nothing for the effects the constructors of its host directives created, removed before it hydrates', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const Directive = class extends CustomDirective {
        public readonly stop = this.effect(() => spy(state.get()));
      };
      const klass = class extends CustomElement { };
      Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [Directive] } });
      _defineRender(klass, () => createContext());
      const name = `x-base-${counter++}`;
      const host = document.createElement('div');
      const element = host.attachShadow({ mode: 'open' }).appendChild(document.createElement(name)) as unknown as TestElement;
      // Upgraded holding the mark of an element the server rendered, inside a shadow root no component adopted
      element.setAttribute('data-xd-client', '');
      customElements.define(name, klass);

      // Waiting for the component holding it, then removed
      document.body.appendChild(host);
      element.remove();
      host.remove();
      state.set(1);
      await flush();

      expect(spy).not.toHaveBeenCalled();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
    });

    it('can be created in onInit, before the first render', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const { element } = createWithHooks({
        onInit: element => {
          element.effect(() => spy(state.get()));
        }
      });

      expect(() => document.body.appendChild(element)).not.toThrow();
      expect(spy).toHaveBeenCalledExactlyOnceWith(0);

      state.set(1);
      await flush();

      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenLastCalledWith(1);
      destroy(element);
    });

    it('forwards the options to the underlying effect', () => {
      const onBeforeRun = vi.fn();
      const onAfterRun = vi.fn();
      const { element } = createWithHooks({});
      document.body.appendChild(element);

      element.effect(() => undefined, { onBeforeRun, onAfterRun });

      expect(onBeforeRun).toHaveBeenCalledOnce();
      expect(onAfterRun).toHaveBeenCalledOnce();
      element.remove();
    });

    it('forwards the options to the effect it starts at the connection', () => {
      const onBeforeRun = vi.fn();
      const { element } = createWithHooks({});
      element.effect(() => undefined, { onBeforeRun });

      document.body.appendChild(element);

      expect(onBeforeRun).toHaveBeenCalledOnce();
      element.remove();
    });

    it('is disposed on disconnection', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const onCleanup = vi.fn();
      const { element } = createWithHooks({
        onInit: element => {
          element.effect(() => spy(state.get()), { onCleanup });
        }
      });

      document.body.appendChild(element);
      expect(onCleanup).not.toHaveBeenCalled();

      destroy(element);
      expect(onCleanup).toHaveBeenCalledOnce();

      state.set(1);
      await flush();
      expect(spy).toHaveBeenCalledOnce();
    });

    it('creates nothing once the component is removed, as code resuming after an await would', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const { element } = createWithHooks({});
      document.body.appendChild(element);
      destroy(element);

      const dispose = element.effect(() => spy(state.get()));
      state.set(1);
      await flush();

      expect(spy).not.toHaveBeenCalled();
      expect(Signal.subtle.hasSinks(state)).toBe(false);
      expect(() => dispose()).not.toThrow();
      expect(() => createComponent(Child, { owner: element as unknown as CustomElement, target: document.body })).toThrow('Cannot create a component from a component or a directive already destroyed: nothing would destroy it. Create it in onInit, which runs again once it is inserted again');
      expect(document.body.querySelector('x-base-created')).toBeNull();
    });

    it('warns in development when each run of an effect of it creates another one, which nothing stops', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const state = new Signal.State(0);
      const { element: holder } = createWithHooks({});
      document.body.appendChild(holder);

      holder.effect(() => {
        state.get();
        holder.effect(() => undefined);
      });
      for (let i = 1; i < 4; i++) {
        state.set(i);
        await flush();
      }

      expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('each run of this effect creates another effect'));
      warn.mockRestore();
      holder.remove();
    });

    it('returns a disposer that stops the effect ahead of the disconnection', async () => {
      const state = new Signal.State(0);
      const spy = vi.fn();
      const onCleanup = vi.fn();
      const { element } = createWithHooks({});
      document.body.appendChild(element);

      const dispose = element.effect(() => spy(state.get()), { onCleanup });
      dispose();
      state.set(1);
      await flush();

      expect(spy).toHaveBeenCalledOnce();
      expect(onCleanup).toHaveBeenCalledOnce();
      element.remove();
    });

    describe('created outside of a connection', () => {
      it('is never created once its disposer is called before the connection', () => {
        const onCleanup = vi.fn();
        const run = vi.fn();
        const { element } = createWithHooks({});
        const dispose = element.effect(run, { onCleanup });

        dispose();
        document.body.appendChild(element);
        element.remove();

        expect(run).not.toHaveBeenCalled();
        expect(onCleanup).not.toHaveBeenCalled();
      });
    });
  });

  describe('createComponent', () => {
    it('warns, in development, that a component created before the first connection is not created again at a reinsertion', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { element } = createWithHooks({});
      createComponent(Child, { owner: element as unknown as CustomElement, target: document.body });

      document.body.appendChild(element);
      expect(warn).not.toHaveBeenCalled();
      destroy(element);
      document.body.appendChild(element);

      expect(warn).toHaveBeenCalledExactlyOnceWith(`${element.constructor.name} created a component in its constructor or in a field initializer, which its removal destroyed: inserted again, it does not create it again. Create it in onInit, which runs at each connection`);
      destroy(element);
      warn.mockRestore();
    });

    it('destroys the component on disconnection, after onDestroy', () => {
      const onDestroy = vi.fn();
      const { element } = createWithHooks({ onDestroy });
      document.body.appendChild(element);
      const { element: child } = createComponent(Child, { owner: element as unknown as CustomElement, target: document.body });

      destroy(element);

      expect(child.isConnected).toBe(false);
      expect(child.destroyed).toHaveBeenCalledOnce();
      expect(onDestroy.mock.invocationCallOrder[0]).toBeLessThan(child.destroyed.mock.invocationCallOrder[0]);
    });

    it('can be created in onInit, before the first render, moving to the context of the render', () => {
      let child: InstanceType<typeof Child> | undefined;
      const { element, context } = createWithHooks({
        onInit: element => {
          child = createComponent(Child, { owner: element as unknown as CustomElement, target: document.body }).element;
        }
      });

      document.body.appendChild(element);
      expect(childrenOf(context)).toHaveLength(1);

      destroy(element);
      expect(child!.isConnected).toBe(false);
    });

    it('returns a reference destroying the component ahead of the disconnection', () => {
      const { element, context } = createWithHooks({});
      document.body.appendChild(element);
      const { element: child, destroy } = createComponent(Child, { owner: element as unknown as CustomElement, target: document.body });

      destroy();
      expect(child.isConnected).toBe(false);
      expect(childrenOf(context)).toHaveLength(0);

      element.remove();
      expect(child.destroyed).toHaveBeenCalledOnce();
    });

    describe('target', () => {
      it('is the element of the component when no options are given', () => {
        const { element } = createWithHooks({});
        document.body.appendChild(element);

        const { element: child } = createComponent(Child, { owner: element as unknown as CustomElement });

        expect(child.parentNode).toBe(element);
        element.remove();
      });

      it('is the element of the component when the options have no target', () => {
        const { element } = createWithHooks({});
        const content = document.createTextNode('projected');
        document.body.appendChild(element);

        const { element: child } = createComponent(Child, { owner: element as unknown as CustomElement, content: [content] });

        expect(child.parentNode).toBe(element);
        expect(child.contains(content)).toBe(true);
        element.remove();
      });

      it('is the element of the component when the target is undefined', () => {
        const { element } = createWithHooks({});
        document.body.appendChild(element);

        const { element: child } = createComponent(Child, { owner: element as unknown as CustomElement, target: undefined });

        expect(child.parentNode).toBe(element);
        element.remove();
      });

      it('is the one of the options when it is given, leaving the options as they are', () => {
        const { element } = createWithHooks({});
        const target = document.createElement('section');
        const options = { owner: element as unknown as CustomElement, target };
        document.body.appendChild(element);

        const { element: child } = createComponent(Child, options);

        expect(child.parentNode).toBe(target);
        expect(element.childNodes).toHaveLength(0);
        expect(options).toEqual({ owner: element, target });
        element.remove();
      });

      it('leaves the element without the component once it is destroyed', () => {
        const { element } = createWithHooks({});
        document.body.appendChild(element);
        const { destroy } = createComponent(Child, { owner: element as unknown as CustomElement });
        expect(element.childNodes).toHaveLength(1);

        destroy();

        expect(element.childNodes).toHaveLength(0);
        element.remove();
      });
    });
  });
});

describe('the types of the events and the inputs of a component', () => {
  /**
   * A component declaring an input with a transform, an aliased input, a model and an output, as the decorators type
   * them.
   */
  abstract class TypedCard extends CustomElement {
    public declare readonly size: InputSignal<number, string>;
    public declare readonly heading: Aliased<InputSignal<string>, 'title'>;
    public declare readonly value: ModelSignal<boolean>;
    public declare readonly closed: Output<{ reason: string }>;
    public declare readonly label: string;
  }

  it('types the listeners of the outputs, of the model changes and of the native events, keeping the generic ones', () => {
    const card = null as unknown as TypedCard;
    // Types only: nothing runs
    if (card) {
      card.addEventListener('closed', event => expectTypeOf(event.detail).toEqualTypeOf<{ reason: string }>());
      card.addEventListener('valueChange', event => expectTypeOf(event.detail).toEqualTypeOf<boolean>());
      card.addEventListener('click', event => expectTypeOf(event).toEqualTypeOf<HTMLElementEventMap['click']>());
      card.addEventListener('other', (event: Event) => event);
      card.removeEventListener('closed', event => event.detail.reason);
    }

    expectTypeOf<ElementEventMap<TypedCard>['closed']>().toEqualTypeOf<CustomEvent<{ reason: string }>>();
    expectTypeOf<ElementEventMap<TypedCard>['valueChange']>().toEqualTypeOf<CustomEvent<boolean>>();
    expectTypeOf<Exclude<keyof ElementEventMap<TypedCard>, keyof HTMLElementEventMap>>().toEqualTypeOf<'closed' | 'valueChange'>();
    expectTypeOf<'click'>().toExtend<keyof ElementEventMap<TypedCard>>();
  });

  it('types an output named like a native event with its own detail alone', () => {
    abstract class TypedField extends CustomElement {
      public declare readonly input: Output<string>;

      public listen(): void {
        this.addEventListener('click', event => expectTypeOf(event).toEqualTypeOf<HTMLElementEventMap['click']>());
      }
    }
    const field = null as unknown as TypedField;
    // Types only: nothing runs
    if (field) {
      field.addEventListener('input', event => expectTypeOf(event).toEqualTypeOf<CustomEvent<string>>());
      field.addEventListener('click', event => expectTypeOf(event).toEqualTypeOf<HTMLElementEventMap['click']>());
      // @ts-expect-error the detail of the event is the value of the output
      field.addEventListener('input', (event: CustomEvent<number>) => event.detail);
      field.removeEventListener('input', event => event.detail.trim());
      for (const name of ['input', 'click'] as const) {
        field.addEventListener(name, (event: CustomEvent<string> | MouseEvent) => event.type);
      }
      const listen = <Name extends keyof ElementEventMap<TypedField>>(name: Name, listener: (event: ElementEventMap<TypedField>[Name]) => void): void => {
        field.addEventListener(name, listener);
        field.removeEventListener(name, listener);
      };
      listen('input', event => event.detail.trim());
      listen('click', event => event.clientX);
      createComponent(field.constructor as new () => TypedField, { target: document.body, events: [{ input: event => expectTypeOf(event).toEqualTypeOf<CustomEvent<string>>(), click: event => event.clientX }] });
    }

    expectTypeOf<ElementEventMap<TypedField>['input']>().toEqualTypeOf<CustomEvent<string>>();
    expectTypeOf<ElementEventMap<TypedField>['click']>().toEqualTypeOf<HTMLElementEventMap['click']>();
  });

  it('looks for the outputs and the models only among the members a class adds to HTMLElement', () => {
    expectTypeOf<ElementEventMap<HTMLElement & { title: Output<string>, lang: ModelSignal<string>, saved: Output<string> }>>().not.toHaveProperty('title');
    expectTypeOf<ElementEventMap<HTMLElement & { title: Output<string>, lang: ModelSignal<string>, saved: Output<string> }>>().not.toHaveProperty('langChange');
    expectTypeOf<ElementEventMap<HTMLElement & { title: Output<string>, lang: ModelSignal<string>, saved: Output<string> }>>().toHaveProperty('saved');
  });

  it('types the inputs by the name of their property, with the values they accept', () => {
    expectTypeOf<ElementProperties<TypedCard>>().toEqualTypeOf<{ size?: string, heading?: string, value?: boolean }>();
  });
});
