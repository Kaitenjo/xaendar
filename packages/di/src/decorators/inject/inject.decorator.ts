import type { AccessorDecorator, ClassAccessorDecoratorValue } from '@xaendar/types';
import type { InjectOptions } from '../../types/inject-options.type';
import type { MergeInjectOptions } from '../../types/merge-inject-options.type';
import type { OptionalInjectOptions } from '../../types/optional-inject-options.type';
import type { Token } from '../../types/token.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { holdsForgotten, injectInto, isDetached, isForgotten, MERGE, toFlags } from '../../utils/injector/injector.utils';

/**
 * The value of an accessor `@Inject` has not looked up yet.
 */
const UNRESOLVED = Symbol('unresolved');

/**
 * Injects the value of a token into an accessor of an element, looked up the first time the accessor is read: from
 * the element, its own providers included, then from its ancestors, through the shadow roots up to their hosts, then
 * from the root of its document. Read it once the element is connected (`connectedCallback`, `onInit`, the template):
 * before, its providers are not above it. The value is kept until its provider disposes of it (see
 * `disposeProviders`), then looked up again at the next read while the element is connected: one disconnected, as in
 * its `onDestroy`, still reads it. The array merged is merged again once one of the values it holds is disposed
 * of. Only an object or a function is looked up again: a primitive a factory created stays. Assigning the
 * accessor replaces it, as an element moved under other providers does with `inject(this, token)`.
 *
 * @template Value - The type of the value.
 * @template Class - The class of the element.
 * @param token - The token.
 * @param options - `merge: true`, and how the value is looked up.
 * @returns The accessor decorator, whose value is an array, empty when no provider gives the token.
 *
 * @example
 * ```ts
 * \@Inject(THEME, { optional: true })
 * accessor theme!: Signal.State<Theme> | undefined;
 * ```
 */
export function Inject<Value extends readonly unknown[], Class extends Node = Node>(token: Token<Value>, options: MergeInjectOptions): AccessorDecorator<Class, Value>;
/**
 * Injects the value of a token into an accessor of an element, looked up the first time the accessor is read: from
 * the element, its own providers included, then from its ancestors, through the shadow roots up to their hosts, then
 * from the root of its document. Read it once the element is connected (`connectedCallback`, `onInit`, the template):
 * before, its providers are not above it. The value is kept until its provider disposes of it (see
 * `disposeProviders`), then looked up again at the next read while the element is connected: one disconnected, as in
 * its `onDestroy`, still reads it. Only an object or a function is looked up again: a primitive a factory created
 * stays. Assigning the accessor replaces it, as an element moved under other providers does with `inject(this, token)`.
 *
 * N.B. Deliberate, to save memory: the value lives in the storage of the accessor, the only cost per element, and the
 * `get` and `init` are created once per accessor declared, not per element. A value its provider disposed of is told
 * by the values the disposals forgot, kept weakly once per value (`isForgotten`), never by a mark per element. Do not
 * keep anything else per element.
 *
 * @template Value - The type of the value.
 * @template Class - The class of the element.
 * @param token - The token.
 * @param options - How the value is looked up.
 * @returns The accessor decorator.
 * @throws Reading the accessor, when the element is not connected or no provider gives the token.
 *
 * @example
 * ```ts
 * class CartBadge extends HTMLElement {
 *   \@Inject(CartService)
 *   accessor cart!: CartService;
 *
 *   connectedCallback(): void {
 *     this.textContent = String(this.cart.items.get().length);
 *   }
 * }
 * ```
 */
export function Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): AccessorDecorator<Class, Value>;
/**
 * Injects the value of a token into an accessor of an element, looked up the first time the accessor is read: from
 * the element, its own providers included, then from its ancestors, through the shadow roots up to their hosts, then
 * from the root of its document. Read it once the element is connected (`connectedCallback`, `onInit`, the template):
 * before, its providers are not above it. The value is kept until its provider disposes of it (see
 * `disposeProviders`), then looked up again at the next read while the element is connected: one disconnected, as in
 * its `onDestroy`, still reads it. Only an object or a function is looked up again: a primitive a factory created
 * stays. Assigning the accessor replaces it, as an element moved under other providers does with `inject(this, token)`.
 *
 * @template Value - The type of the value.
 * @template Class - The class of the element.
 * @param token - The token.
 * @param options - `optional: true`, or a condition, and how the value is looked up.
 * @returns The accessor decorator, whose value is `undefined` when no provider gives the token.
 *
 * @example
 * ```ts
 * \@Inject(THEME, { optional: true })
 * accessor theme!: Signal.State<Theme> | undefined;
 * ```
 */
export function Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: OptionalInjectOptions): AccessorDecorator<Class, Value | undefined>;
export function Inject<Value, Class extends Node>(token: Token<Value>, options?: InjectOptions): AccessorDecorator<Class, Value> {
  if (DEV_MODE && !token) {
    throw new TypeError('@Inject is given no token: it comes from a module not evaluated yet, when two modules import each other, as the one of a component and the one of a child of its template. Declare the token in a module of its own');
  }

  const flags = toFlags(options);
  // A merged array is made anew by each lookup: the values it holds tell whether one was disposed of
  const forgotten = (flags & MERGE ? holdsForgotten : isForgotten) as (value: unknown) => boolean;
  return target => ({
    get(this: Class): Value {
      const value = target.get.call(this);
      // A value its provider disposed of is looked up again once the element is connected, under its providers
      return value === UNRESOLVED || (forgotten(value) && !isDetached(this)) ? injectAccessor(this, target, token, flags) : value;
    },
    init: unresolved
  });
}

/**
 * Looks up the value of an accessor read for the first time, or again once its provider disposed of it, and keeps it in
 * its storage.
 *
 * @template Value - The type of the value.
 * @param node - The element.
 * @param target - The original getter and setter of the accessor.
 * @param token - The token.
 * @param flags - How the value is looked up.
 * @returns The value.
 * @throws When the element is not connected, or no provider gives a token that is not optional.
 */
function injectAccessor<Value>(node: Node, target: ClassAccessorDecoratorValue<Value>, token: Token<Value>, flags: number): Value {
  const value = injectInto(node, token, flags) as Value;
  target.set.call(node, value);
  return value;
}

/**
 * Gives the initial value of an accessor `@Inject` decorates: not looked up yet, whatever its initializer.
 *
 * @template Value - The type of the value.
 * @returns {@link UNRESOLVED}.
 */
function unresolved<Value>(): Value {
  return UNRESOLVED as Value;
}
