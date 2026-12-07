import type { ProvideOptions } from '../../types/provide-options.type';
import type { ProvidersOf } from '../../types/providers-of.type';
import { defineClassProviders } from '../../utils/injector/injector.utils';

/**
 * Declares the providers of the elements of a class: each element gives their values to itself and to the nodes below
 * it, the ones of its shadow root included, creating each one the first time its token is injected. A subclass has the
 * providers of its parent classes, then its own; the provider given last wins for the same token.
 *
 * The providers belong to the class: an element holds nothing until a value of its providers is injected. A value
 * depending on the element is created by a `factory`, which receives it. The initializers among them (see
 * `provideInitializer`) are called as each element is connected, before the `connectedCallback` of the class: a
 * subclass overriding it calls `super.connectedCallback()`. Without decorators, call the decorator on the class before
 * defining it or any subclass of it: `Provide([...])(MyElement)`, then `customElements.define(...)`. The browser reads
 * the callbacks of a class when it is defined: the initializers given to a class after a subclass of it was defined
 * never run for the elements of that subclass, which nothing can tell.
 *
 * With `waitForConnection`, an element connects once its initializers, and the ones of the injectors above it, are
 * over: its `connectedCallback`, and for a Xaendar component its `onInit` and its render, run then, never when one
 * failed; removed meanwhile, it is neither connected nor disconnected. On the server the component is rendered then.
 *
 * @template Values - The types of the values, in the order of the providers, inferred from their tokens.
 * @param providers - The providers: classes, objects naming a `token` with one of `value`, `class`, `factory` and
 *   `existing`, and initializers (see `provideInitializer`).
 * @param options - `waitForConnection: true` to connect the elements once their injectors are over.
 * @returns The class decorator.
 * @throws A `TypeError` for a class holding initializers, or waiting for them, already defined as a custom element,
 *   once applied.
 *
 * @example
 * ```ts
 * \@Provide([
 *   CartService,
 *   { token: API_URL, value: '/api' },
 *   { token: Logger, class: ConsoleLogger },
 *   { token: THEME, factory: () => new Signal.State<Theme>('dark') },
 *   { token: STORE, existing: CartService }
 * ])
 * class ShopPage extends HTMLElement {}
 *
 * // Rendered once the settings are loaded
 * \@Provide([SettingsService, provideInitializer(() => inject(SettingsService).load())], { waitForConnection: true })
 * class SettingsPage extends HTMLElement {}
 * ```
 */
export function Provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>, options?: ProvideOptions): (target: CustomElementConstructor) => void {
  return target => defineClassProviders(target, providers, options);
}
