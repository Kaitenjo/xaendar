// @vitest-environment happy-dom
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { _ComponentRuntime } from '../../types/component-runtime.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const mode = vi.hoisted(() => ({ dev: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return mode.dev;
} }));

const { signal } = await import('@xaendar/reactivity');
const { input } = await import('../../signals/input/input');
const { CustomElement } = await import('../../models/custom-element/custom-element');
const { _scope, EMPTY_LAYOUT } = await import('../context/context.util');
const { _defineRender } = await import('../render-registry/render-registry.util');
const { _getComponentRuntime, _setComponentRuntime } = await import('../component-runtime/component-runtime.util');
const { createComponent } = await import('./component-creation.util');

/**
 * Waits for the effects scheduled by a signal change to run.
 */
const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/**
 * Component declaring an input, registered as `@WebComponent` does, with an empty render function.
 */
class Greeting extends CustomElement {
  public readonly name = input<string>('');
}
Object.defineProperty(Greeting, Symbol.for('Symbol.metadata'), { value: { selector: 'x-standalone-greeting', aliasToAttribute: { name: 'name' } } });
_defineRender(Greeting, () => _scope(null, EMPTY_LAYOUT));
customElements.define('x-standalone-greeting', Greeting);

afterEach(() => {
  mode.dev = true;
  document.body.replaceChildren();
});

describe('createComponent()', () => {
  it('creates a component owned by nothing, binding its inputs until it is destroyed', async () => {
    const name = signal('Ada');
    const ref = createComponent(Greeting, { target: document.body, properties: [{ name: () => name() }] });

    expect(ref.element).toBeInstanceOf(Greeting);
    expect(ref.element.parentNode).toBe(document.body);
    expect(ref.element.name()).toBe('Ada');

    name.set('Grace');
    await flush();
    expect(ref.element.name()).toBe('Grace');

    ref.destroy();
    expect(ref.element.isConnected).toBe(false);
    name.set('Linus');
    await flush();
    expect(ref.element.name()).toBe('Grace');
  });

  it('gives the component of a class known by its signature alone, and refuses the class of any element', () => {
    const type: new () => Greeting = Greeting;
    const { element } = createComponent(type, { target: document.body });

    expectTypeOf(element).toEqualTypeOf<Greeting>();
    expect(element).toBeInstanceOf(Greeting);
    // @ts-expect-error the registry, as `customElements.whenDefined`, gives a class of `HTMLElement`s
    expect(createComponent(customElements.get('x-standalone-greeting')!, { target: document.body }).element).toBeInstanceOf(Greeting);
  });

  it('creates the component through the runtime of the components, which the server replaces, with no owner', () => {
    const element = new Greeting();
    const runtime = { ..._getComponentRuntime(), createComponent: vi.fn(() => ({ element, destroy: vi.fn() })) } as unknown as _ComponentRuntime;
    const previous = _setComponentRuntime(runtime);
    const options = { target: document.body };

    try {
      expect(createComponent(Greeting, options).element).toBe(element);
      expect(runtime.createComponent).toHaveBeenCalledExactlyOnceWith(null, Greeting, options, undefined);
    } finally {
      _setComponentRuntime(previous);
    }
  });

  it('refuses an owner that is an element of no component, as the browser gives for one whose constructor threw', () => {
    const owner = document.createElement('x-standalone-broken') as InstanceType<typeof CustomElement>;

    expect(() => createComponent(Greeting, { owner, target: document.body })).toThrow('createComponent(Greeting, { owner }): the owner is no component nor directive. An element is a component once its class is defined and its constructor has run: when the constructor threw, the console shows its error');
    mode.dev = false;
    expect(() => createComponent(Greeting, { owner })).toThrow(/^createComponent: invalid owner$/);
    expect(document.body.childNodes).toHaveLength(0);
  });
});
