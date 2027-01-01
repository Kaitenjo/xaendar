// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FixtureProviders } from '../../types/component-fixture/fixture-providers.type';

// `DEV_MODE` read through a getter, so that a spec checks what a build for production does
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { CustomElement } = await import('../../models/custom-element/custom-element');
const { createFixture, destroyFixtures } = await import('../component-fixture/component-fixture.util');
const { _scope, EMPTY_LAYOUT } = await import('../context/context.util');
const { _defineRender } = await import('../render-registry/render-registry.util');

/**
 * What `@xaendar/di` creates on `globalThis` as it is evaluated.
 */
const holder = globalThis as Record<symbol, Map<object, FixtureProviders> | undefined>;
const KEY = Symbol.for('xaendar.fixtureProviders');

const connected = vi.fn();

/**
 * A component telling whether the providers were given to it as it connects, and the code running as it is destroyed.
 */
class Shop extends CustomElement {
  public onInit(): void {
    connected(holder[KEY]?.get(this)?.providers);
  }

  public onDestroy(): void {
    connected(holder[KEY]?.has(this));
  }
}
Object.defineProperty(Shop, Symbol.for('Symbol.metadata'), { value: { selector: 'x-fixture-shop' } });
_defineRender(Shop, () => _scope(null, EMPTY_LAYOUT));
customElements.define('x-fixture-shop', Shop);

/**
 * Gives providers core knows nothing of: their type comes from `@xaendar/di`, which its specs do not load.
 */
const give = (providers: readonly unknown[]) => ({ providers: providers as never });

afterEach(() => {
  devMode.value = true;
  destroyFixtures();
  delete holder[KEY];
  connected.mockClear();
  document.body.replaceChildren();
});

describe('the providers of a fixture', () => {
  it('are given to the component before it connects, and taken away, their values disposed of, once it is destroyed', () => {
    const map = holder[KEY] = new Map<object, FixtureProviders>();
    const providers = [Shop];
    const fixture = createFixture(Shop, give(providers));
    expect(connected).toHaveBeenCalledExactlyOnceWith(providers);

    const dispose = vi.fn();
    map.get(fixture.element)!.injectors.set('a copy of the package', { [Symbol.dispose]: dispose });
    fixture.destroy();
    expect(connected).toHaveBeenLastCalledWith(true);
    expect(dispose).toHaveBeenCalledOnce();
    expect(map.size).toBe(0);
    fixture.destroy();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('are taken away from a component that could not be mounted', () => {
    const map = holder[KEY] = new Map<object, FixtureProviders>();
    expect(() => createFixture(Shop, { ...give([Shop]), inputs: { missing: 1 } as never })).toThrow();
    expect(map.size).toBe(0);
    expect(document.body.childNodes).toHaveLength(0);
  });

  it('throw where nothing would read them, before anything is mounted', () => {
    expect(() => createFixture(Shop, give([Shop]))).toThrow('The option "providers" of a fixture replaces the providers of @xaendar/di, which is not loaded');
    devMode.value = false;
    holder[KEY] = new Map();
    expect(() => createFixture(Shop, give([Shop]))).toThrow('The option "providers" of a fixture works in development only');
    expect(document.body.childNodes).toHaveLength(0);

    createFixture(Shop);
    expect(connected).toHaveBeenCalledOnce();
  });
});
