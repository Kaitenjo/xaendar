import type { NavigationOutcome } from './navigation-outcome.type';

/**
 * The options of `queryParam`.
 */
export type QueryParamOptions<Value> = {
  /**
   * Reads the value from the parameter as the URL holds it, decoded: `Number`, a function checking it against a list.
   * By default the string itself.
   */
  readonly parse?: (value: string) => Value;
  /**
   * Writes the value into the URL: `String` by default.
   */
  readonly serialize?: (value: Value) => string;
  /**
   * The value read while the URL has no such parameter; setting it removes the parameter, so the URL of the page
   * as it opens stays bare. `undefined` by default.
   */
  readonly default?: Value;
  /**
   * `'replace'` (by default) writes over the current history entry, so that a filter typed letter by letter is one
   * step of the back button; `'push'` adds an entry per change, for a page number.
   */
  readonly history?: 'replace' | 'push';
  /**
   * `'preserve'` (by default) leaves the scroll position as it is; `'auto'` scrolls to the top as a navigation does.
   */
  readonly scroll?: 'auto' | 'preserve';
};

/**
 * A parameter of the query read as a signal and written as a state: see `queryParam`.
 */
export type QueryParam<Value> = {
  /**
   * Reads the value from the URL shown: in a template or an effect, it runs again when the value changes.
   */
  (): Value;
  /**
   * The parameters of the function, never the length of the value: `search().length`. An error as the one of any signal
   * (see `Uncalled` of `@xaendar/reactivity`, which this package does not depend on).
   */
  readonly length: (this: never) => 'call the signal to read its value';
  /**
   * The name of the function, never the one of the value: `filter().name`.
   */
  readonly name: (this: never) => 'call the signal to read its value';
  /**
   * Writes the value into the URL, in one navigation with the other parameters set in the same task, and with the ones
   * a navigation in progress still carries, which then answers `cancelled`. The writes replacing the entry navigate at
   * most once every 60 ms, with the last values.
   *
   * @param value - The value; the default, `null` or `undefined` removes the parameter.
   * @returns The outcome of that navigation, as `router.navigate` gives it.
   */
  set(value: Value | null | undefined): Promise<NavigationOutcome>;
  /**
   * Writes the value computed from the current one: the one set last, shown already or not, else the one of the URL.
   *
   * @param change - Gives the next value from the current one.
   * @returns The outcome of that navigation.
   */
  update(change: (value: Value) => Value | null | undefined): Promise<NavigationOutcome>;
};
