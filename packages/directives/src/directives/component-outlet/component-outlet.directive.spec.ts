// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// The createComponent the directive imports, a spy returning a reference of its own for each call
vi.mock('@xaendar/core', async importOriginal => Object.assign({}, await importOriginal<object>(), { createComponent: vi.fn() }));

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective, CustomElement } = core;
const { ComponentOutlet } = await import('./component-outlet.directive');

type Outlet = InstanceType<typeof ComponentOutlet<InstanceType<typeof CustomElement>>>;

/**
 * A component class to create, which the spy of `createComponent` never instantiates.
 */
class FirstComponent extends CustomElement { }

/**
 * Another component class to create.
 */
class SecondComponent extends CustomElement { }

/**
 * Creates the directive applied to a new element, with the inputs given, as a template binds them. `createComponent` is
 * a spy returning a reference of its own for each call, so that what the directive asks for and destroys can be checked.
 */
function apply(inputs: Record<string, unknown>) {
  const element = document.createElement('div');
  const directive = new ComponentOutlet();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  const refs = new Array<{ element: HTMLElement, destroy: ReturnType<typeof vi.fn> }>();
  const createComponent = vi.mocked(core.createComponent).mockReset().mockImplementation(() => {
    const ref = { element: document.createElement('span'), destroy: vi.fn() };
    refs.push(ref);

    return ref as never;
  });
  for (const name in inputs) {
    setInput(directive, name, inputs[name]);
  }

  return { directive, element, createComponent, refs };
}

/**
 * Sets an input of the directive, as a template binding a literal does.
 */
function setInput(directive: Outlet, name: string, value: unknown): void {
  _setInput(undefined as never, directive, { name, value } as never);
}

/**
 * Lets the effects scheduled by a change run.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

describe('ComponentOutlet', () => {
  it('is the custom directive of the selector componentOutlet', () => {
    expect(_resolveDirective({ selector: 'componentOutlet' }, CustomDirective, undefined)).toBe(ComponentOutlet);
  });

  it('creates nothing until it starts', () => {
    const { createComponent } = apply({ component: FirstComponent });

    expect(createComponent).not.toHaveBeenCalled();
  });

  it('creates the component without options as it starts, its owner, leaving the target to createComponent', () => {
    const { directive, createComponent } = apply({ component: FirstComponent });

    directive.onInit();

    expect(createComponent).toHaveBeenCalledOnce();
    expect(createComponent).toHaveBeenCalledWith(FirstComponent, { owner: directive });
  });

  it('creates the component at once on the server, where the effects do not run, without an effect, and nothing without a class', () => {
    const options = { properties: [{ label: () => 'a' }] };
    const { directive, createComponent } = apply({ component: FirstComponent, options });
    const empty = new ComponentOutlet();
    setInput(empty, 'component', null);
    const effects = [vi.spyOn(directive, 'effect'), vi.spyOn(empty, 'effect')];
    // As in a spec rendering a component as the server does, where the window of the test is there
    const browser = core._setComponentRuntime({ ...core._getComponentRuntime(), createComponent: vi.fn<never>() });

    directive.onInit();
    empty.onInit();
    core._setComponentRuntime(browser);

    expect(createComponent).toHaveBeenCalledExactlyOnceWith(FirstComponent, { ...options, owner: directive });
    effects.forEach(effect => expect(effect).not.toHaveBeenCalled());
  });

  it('creates the component with the options given and itself as owner, leaving the options as they are', () => {
    const target = document.createElement('section');
    const options = { target, content: [document.createTextNode('projected')] };
    const { directive, createComponent } = apply({ component: FirstComponent, options });

    directive.onInit();

    expect(createComponent).toHaveBeenCalledOnce();
    expect(createComponent.mock.calls[0][0]).toBe(FirstComponent);
    expect(createComponent.mock.calls[0][1]).toEqual(Object.assign({ owner: directive }, options));
    expect(options).not.toHaveProperty('owner');
  });

  it('creates the component with options that have no target', () => {
    const options = { properties: [{ label: () => 'a' }] };
    const { directive, createComponent } = apply({ component: FirstComponent, options });

    directive.onInit();

    expect(createComponent.mock.calls[0][1]).toEqual(Object.assign({ owner: directive }, options));
    expect(createComponent.mock.calls[0][1]).not.toHaveProperty('target');
  });

  it('destroys the component and creates it again when the class changes', async () => {
    const { directive, createComponent, refs } = apply({ component: FirstComponent });
    directive.onInit();

    setInput(directive, 'component', SecondComponent);
    await flush();

    expect(createComponent).toHaveBeenCalledTimes(2);
    expect(createComponent.mock.calls[1][0]).toBe(SecondComponent);
    expect(refs[0].destroy).toHaveBeenCalledOnce();
    expect(refs[1].destroy).not.toHaveBeenCalled();
  });

  it('destroys the component and creates it again when the options change', async () => {
    const first = { content: [document.createTextNode('first')] };
    const second = { content: [document.createTextNode('second')] };
    const { directive, createComponent, refs } = apply({ component: FirstComponent, options: first });
    directive.onInit();

    setInput(directive, 'options', second);
    await flush();

    expect(createComponent).toHaveBeenCalledTimes(2);
    expect(createComponent.mock.calls[1][1]).toEqual(Object.assign({ owner: directive }, second));
    expect(refs[0].destroy).toHaveBeenCalledOnce();
    expect(refs[1].destroy).not.toHaveBeenCalled();
  });

  it('creates the component again with no options when they are removed', async () => {
    const { directive, createComponent, refs } = apply({ component: FirstComponent, options: { content: [] } });
    directive.onInit();

    setInput(directive, 'options', undefined);
    await flush();

    expect(createComponent).toHaveBeenCalledTimes(2);
    expect(createComponent.mock.calls[1][1]).toEqual({ owner: directive });
    expect(refs[0].destroy).toHaveBeenCalledOnce();
  });

  it('does not create the component again when an input is set to the value it has', async () => {
    const { directive, createComponent, refs } = apply({ component: FirstComponent });
    directive.onInit();

    setInput(directive, 'component', FirstComponent);
    await flush();

    expect(createComponent).toHaveBeenCalledOnce();
    expect(refs[0].destroy).not.toHaveBeenCalled();
  });

  it('does not create the component again when a signal read as a component is destroyed or created changes', async () => {
    const destroyed = new Signal.State(0);
    const created = new Signal.State(0);
    const { directive, createComponent, refs } = apply({ component: FirstComponent });
    createComponent.mockImplementation(() => {
      created.get();
      const ref = { element: document.createElement('span'), destroy: vi.fn(() => destroyed.get()) };
      refs.push(ref);

      return ref as never;
    });
    directive.onInit();
    setInput(directive, 'component', SecondComponent);
    await flush();

    destroyed.set(1);
    created.set(1);
    await flush();

    expect(createComponent).toHaveBeenCalledTimes(2);
    expect(refs[0].destroy).toHaveBeenCalledOnce();
    expect(refs[1].destroy).not.toHaveBeenCalled();
  });

  it('creates nothing without a class, destroying the component created, and creates it once the class arrives', async () => {
    const { directive, createComponent, refs } = apply({ component: undefined });

    expect(() => directive.onInit()).not.toThrow();
    expect(createComponent).not.toHaveBeenCalled();
    setInput(directive, 'component', FirstComponent);
    await flush();
    expect(createComponent).toHaveBeenCalledExactlyOnceWith(FirstComponent, { owner: directive });
    setInput(directive, 'component', null);
    await flush();
    expect(refs[0].destroy).toHaveBeenCalledOnce();
    expect(createComponent).toHaveBeenCalledOnce();

    directive.onDestroy();
    expect(refs[0].destroy).toHaveBeenCalledOnce();
  });

  it('destroys no component twice once a creation threw', async () => {
    const { directive, createComponent, refs } = apply({ component: FirstComponent });
    directive.onInit();
    createComponent.mockImplementationOnce(() => {
      throw new Error('constructor');
    });
    const error = vi.fn();
    process.on('uncaughtException', error);
    setInput(directive, 'component', SecondComponent);
    await flush();
    process.off('uncaughtException', error);

    directive.onDestroy();

    expect(error).toHaveBeenCalledExactlyOnceWith(new Error('constructor'), expect.anything());

    expect(refs[0].destroy).toHaveBeenCalledOnce();
  });

  it('destroys the component when it is destroyed', () => {
    const { directive, refs } = apply({ component: FirstComponent });
    directive.onInit();

    directive.onDestroy();

    expect(refs[0].destroy).toHaveBeenCalledOnce();
  });

  it('destroys nothing when it is destroyed before it started', () => {
    const { directive, refs } = apply({ component: FirstComponent });

    expect(() => directive.onDestroy()).not.toThrow();
    expect(refs).toHaveLength(0);
  });

  describe('keepAlive', () => {
    /**
     * Mounts what the spy of `createComponent` created, as `createComponent` does.
     *
     * @param inputs - The inputs of the directive.
     */
    function mount(inputs: Record<string, unknown>) {
      const applied = apply(Object.assign({ component: FirstComponent, keepAlive: true }, inputs));
      applied.createComponent.mockImplementation((_component, options) => {
        const ref = { element: document.createElement('span'), destroy: vi.fn() };
        applied.refs.push(ref);
        ((options as { target?: Element }).target ?? applied.element).append(ref.element);

        return ref as never;
      });
      document.body.append(applied.element);
      applied.directive.onInit();

      return applied;
    }

    it('shows the component again in a form with a field named append', async () => {
      const target = document.createElement('form');
      const { directive, refs } = mount({ options: { target } });
      setInput(directive, 'component', SecondComponent);
      await flush();
      Object.defineProperty(target, 'append', { configurable: true, value: document.createElement('input') });

      setInput(directive, 'component', FirstComponent);
      await flush();
      expect([...target.children]).toEqual([refs[0].element]);
    });

    it('keeps the component left, and shows it again with its scroll when its class comes back', async () => {
      const { directive, element, createComponent, refs } = mount({});
      const first = refs[0].element;
      first.scrollTop = 40;

      setInput(directive, 'component', SecondComponent);
      await flush();
      expect([...element.children]).toEqual([refs[1].element]);
      first.scrollTop = 0;

      setInput(directive, 'component', FirstComponent);
      await flush();
      expect([...element.children]).toEqual([first]);
      expect(first.scrollTop).toBe(40);
      expect(createComponent).toHaveBeenCalledTimes(2);
      expect(refs[0].destroy).not.toHaveBeenCalled();
      expect(refs[1].destroy).not.toHaveBeenCalled();
    });

    it('keeps it without a class too, giving it back to the target of its options', async () => {
      const target = document.createElement('section');
      const { directive, refs } = mount({ options: { target } });
      setInput(directive, 'component', null);
      await flush();
      expect(target.childNodes).toHaveLength(0);

      setInput(directive, 'component', FirstComponent);
      await flush();
      expect([...target.children]).toEqual([refs[0].element]);
    });

    it('destroys the components kept when the options change and with the directive', async () => {
      const { directive, refs } = mount({});
      setInput(directive, 'component', SecondComponent);
      await flush();
      setInput(directive, 'options', {});
      await flush();
      expect(refs.map(({ destroy }) => destroy.mock.calls.length)).toEqual([1, 1, 0]);

      setInput(directive, 'component', FirstComponent);
      await flush();
      directive.onDestroy();
      expect(refs.map(({ destroy }) => destroy.mock.calls.length)).toEqual([1, 1, 1, 1]);
    });

    it('destroys the components kept once it is turned off, the one shown staying', async () => {
      const { directive, element, refs } = mount({});
      setInput(directive, 'component', SecondComponent);
      await flush();
      setInput(directive, 'keepAlive', false);
      await flush();
      expect(refs[0].destroy).toHaveBeenCalledOnce();
      expect(refs[1].destroy).not.toHaveBeenCalled();

      setInput(directive, 'keepAlive', true);
      await flush();
      expect([...element.children]).toEqual([refs[1].element]);
      expect(refs).toHaveLength(2);
    });
  });
});
