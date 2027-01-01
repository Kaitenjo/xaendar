import type { FixtureProviders } from '../../types/component-fixture/fixture-providers.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * The key, on `globalThis`, of the map `@xaendar/di` creates as it is evaluated in development, and reads at each lookup:
 * the providers given to the fixtures, by the element of their component.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that the tests give providers without this
 * package depending on `@xaendar/di`, which may not be in the application. Do not import it.
 */
const FIXTURE_PROVIDERS = Symbol.for('xaendar.fixtureProviders');

/**
 * The providers a test gives to one fixture: {@link give} puts them on the element of its component before the element
 * is connected, {@link dispose} takes them away and disposes of the values they created.
 */
export class FixtureProviderScope {
  /**
   * The elements the providers were given to.
   */
  private readonly _elements = new Array<object>();

  /**
   * @param _map - The map `@xaendar/di` reads.
   * @param _providers - The providers.
   */
  constructor(
    private readonly _map: Map<object, FixtureProviders>,
    private readonly _providers: readonly unknown[]
  ) { }

  /**
   * Gives the providers to a component, with values of its own.
   *
   * @param element - The element of the component, not connected yet.
   */
  public give(element: object): void {
    this._elements.push(element);
    this._map.set(element, { providers: this._providers, injectors: new Map() });
  }

  /**
   * Takes the providers away from the components, and disposes of the values created for them. Calling it again does
   * nothing.
   *
   * @throws What the `[Symbol.dispose]()` of a value throws.
   */
  public dispose(): void {
    for (const element of this._elements.splice(0)) {
      const injectors = this._map.get(element)!.injectors;
      this._map.delete(element);
      injectors.forEach(injector => injector[Symbol.dispose]());
    }
  }
}

/**
 * Prepares the providers a test gives to a fixture, `createFixture` or one of `@xaendar/ssr/testing`, before anything is
 * mounted.
 *
 * @param providers - The option `providers` of the fixture.
 * @returns What gives them to the component, `undefined` when the option is left out.
 * @throws Where nothing would read them: in a build for production, and when `@xaendar/di` is not loaded.
 */
export function _createFixtureProviders(providers: readonly unknown[] | undefined): FixtureProviderScope | undefined {
  if (!providers) {
    return undefined;
  }

  if (!DEV_MODE) {
    throw new Error('The option "providers" of a fixture works in development only: run the tests without NODE_ENV=production');
  }

  const map = (globalThis as Record<symbol, Map<object, FixtureProviders> | undefined>)[FIXTURE_PROVIDERS];
  if (!map) {
    throw new Error('The option "providers" of a fixture replaces the providers of @xaendar/di, which is not loaded: neither the component nor the test imports it');
  }

  return new FixtureProviderScope(map, providers);
}
