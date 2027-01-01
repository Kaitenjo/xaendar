import { keys } from '@xaendar/common';
import type { Signal } from '@xaendar/reactivity';
import { signal } from '@xaendar/reactivity';
import type { Constructor, NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { BEFORE_MOUNT } from '../../costants';
import { ComponentFixture } from '../../models/component-fixture/component-fixture';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { FixtureOptions } from '../../types/component-fixture/fixture-options.type';
import type { ComponentRef } from '../../types/create-component/component-ref.type';
import type { CreateComponentOptions } from '../../types/create-component/create-component-options.type';
import { createComponent } from '../component-creation/component-creation.util';
import { _createFixtureProviders } from '../fixture-providers/fixture-providers.util';

/**
 * The fixtures not destroyed yet, which {@link destroyFixtures} destroys.
 */
const fixtures = new Set<ComponentFixture<CustomElement>>();

/**
 * Mounts a component for a test, as a parent template would: the inputs given are bound to signals, which `setInputs`
 * of the fixture writes, and set before the element is mounted, so that its `onInit` reads them; the listeners given
 * listen to its events. The component is appended to the target given, else to a `<div>` appended to `document.body`.
 * The first render is synchronous: the DOM can be read at once; after a change, wait for `whenStable()`.
 *
 * Destroy the fixture once the test is over, or every fixture at once with {@link destroyFixtures} in an `afterEach`.
 *
 * @example
 * ```ts
 * const changed = vi.fn();
 * const fixture = createFixture(CounterComponent, { inputs: { start: 5 }, events: { changed } });
 *
 * fixture.query('button')!.click();
 * await fixture.whenStable();
 * expect(fixture.query('output')!.textContent).toBe('6');
 * expect(changed).toHaveBeenCalledOnce();
 *
 * fixture.setInputs({ start: 10 });
 * await fixture.whenStable();
 * ```
 *
 * Services of `@xaendar/di` are replaced with `providers`, for the component and everything below it:
 *
 * ```ts
 * const fixture = createFixture(ShopComponent, { providers: [{ token: CartService, class: FakeCart }] });
 * ```
 *
 * @template Component - The component to mount.
 * @template Directives - The custom directives applied to the component, one per item of `directives`.
 * @template Values - The types of the values of `providers`, in their order.
 * @param component - The class of the component, decorated with `@WebComponent`, with its type arguments when it is
 *   generic: `PickerComponent<Row, number>`.
 * @param options - The target, the first values of the inputs, the listeners of the events, the providers
 *   replaced, the directives applied to the component, its scope and its content.
 * @returns The fixture of the component.
 * @throws What `createComponent` throws: when the class is not a component, a required input is not given, or a name
 *   is not an input of the component nor one its host directives expose. When `providers` is given in a build for
 *   production, or while `@xaendar/di` is not loaded.
 */
export function createFixture<Component extends CustomElement, const Directives extends readonly CustomDirective[] = [], const Values extends readonly unknown[] = []>(component: Constructor<Component>, options: FixtureOptions<Component, Directives, Values> = {}): ComponentFixture<Component> {
  const { target: givenTarget, inputs: values, events, directives, scope, content } = options;
  const providers = _createFixtureProviders(options.providers);
  const target = givenTarget ?? document.body.appendChild(document.createElement('div'));
  const inputs = new Map<string, Signal<unknown>>();
  // Each input is bound to its signal, whose getter is the getter of the binding
  const properties: Record<string, NoArgsFunction<unknown>> = {};
  if (values) {
    const names = keys(values);
    for (let i = 0; i < names.length; i++) {
      const name = names[i] as string;
      const input = signal<unknown>(values[name as keyof typeof values]);
      inputs.set(name, input);
      properties[name] = input;
    }
  }

  let ref: ComponentRef<Component>;
  try {
    ref = createComponent(component, Object.assign({
      target,
      properties: [properties],
      events: events ? [events] : undefined,
      directives,
      scope,
      content
    } as CreateComponentOptions<Component, Directives>, { [BEFORE_MOUNT]: (element: Element) => providers?.give(element) }));
  } catch (error) {
    if (!givenTarget) {
      target.remove();
    }

    providers?.dispose();
    throw error;
  }

  const fixture: ComponentFixture<Component> = new ComponentFixture(ref.element, inputs, () => {
    fixtures.delete(fixture);
    // A node throwing as it is removed (happy-dom throws the error of a reaction to the code removing the element) stops
    // the destruction halfway: the element is out, so destroying it again disposes the rest. Nor is the <div> left behind
    try {
      ref.destroy();
    } catch (error) {
      ref.destroy();
      throw error;
    } finally {
      if (!givenTarget) {
        target.remove();
      }

      // Last: the component may use them as it is destroyed
      providers?.dispose();
    }
  });

  fixtures.add(fixture);
  return fixture;
}

/**
 * Registers the fixture of a component mounted by other code than `createFixture`, such as `hydrateFixture` of
 * `@xaendar/ssr/testing`, so that {@link destroyFixtures} destroys it too. No signal binds its inputs: `setInputs` of
 * the fixture throws.
 *
 * @template Component - The component mounted.
 * @param element - The element of the component.
 * @param destroy - Destroys the component and what was created to mount it, called once: calling `destroy` of the
 *   fixture again does nothing.
 * @returns The fixture of the component.
 */
export function _registerFixture<Component extends CustomElement>(element: Component, destroy: NoArgsVoidFunction): ComponentFixture<Component> {
  let destroyed = false;
  const fixture: ComponentFixture<Component> = new ComponentFixture(element, null, () => {
    if (destroyed) {
      return;
    }

    destroyed = true;
    fixtures.delete(fixture);
    destroy();
  });

  fixtures.add(fixture);
  return fixture;
}

/**
 * Destroys every fixture `createFixture` (or another helper of the tests, such as `hydrateFixture` of
 * `@xaendar/ssr/testing`) created and no test destroyed yet: what an `afterEach` calls, so that no
 * component of a test is left in the document, nor its effects running, when the next one starts.
 *
 * @example
 * ```ts
 * afterEach(() => destroyFixtures());
 * ```
 */
export function destroyFixtures(): void {
  // One fixture throwing as it is destroyed leaves none of the others to the next tests
  let failure: { readonly error: unknown } | undefined;
  for (const fixture of Array.from(fixtures)) {
    try {
      fixture.destroy();
    } catch (error) {
      failure ??= { error };
    }
  }

  if (failure) {
    throw failure.error;
  }
}
