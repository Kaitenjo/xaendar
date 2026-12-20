import { keys } from '@xaendar/common';
import type { Constructor, NoArgsVoidFunction } from '@xaendar/types';
import type { Signal } from '../../signals/types/signal.type';
import type { FixtureInputs } from '../../types/component-fixture/fixture-inputs.type';
import type { WhenStableOptions } from '../../types/when-stable/when-stable-options.type';
import { getDirective } from '../../utils/get-directive/get-directive.util';
import { whenStable } from '../../utils/when-stable/when-stable.util';
import type { CustomDirective } from '../custom-directive/custom-directive';
import type { CustomElement } from '../custom-element/custom-element';

/**
 * A component mounted by `createFixture` for a test: its element, the inputs the test changes, the queries into its
 * shadow root, the wait for its updates and its destruction.
 *
 * @template Component - The component mounted.
 */
export class ComponentFixture<Component extends CustomElement> {
  /**
   * Creates the fixture of a component already mounted.
   *
   * @param element - The element of the component.
   * @param _inputs - The signals the inputs of the component are bound to, by the name they were given with; `null` for a
   *   component no template binds, which read its inputs elsewhere (a component hydrated from the HTML of the server).
   * @param _destroy - Destroys the component and what the fixture created to mount it.
   */
  constructor(
    public readonly element: Component,
    private readonly _inputs: ReadonlyMap<string, Signal<unknown>> | null,
    private readonly _destroy: NoArgsVoidFunction
  ) { }

  /**
   * Finds the first element matching a selector in the shadow root of the component, or among its children when it has
   * no template, as `querySelector` does: nested shadow roots are not searched.
   *
   * @template Name - The tag the selector names.
   * @param selector - The selector.
   * @returns The element, `null` when none matches.
   */
  public query<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name] | null;
  /**
   * Finds the first element matching a selector in the shadow root of the component, or among its children when it has
   * no template, as `querySelector` does: nested shadow roots are not searched.
   *
   * @template Found - The type of the element found, which the test asserts.
   * @param selector - The selector.
   * @returns The element, `null` when none matches.
   */
  public query<Found extends Element = Element>(selector: string): Found | null;
  public query(selector: string): Element | null {
    return (this.element.shadowRoot ?? this.element).querySelector(selector);
  }

  /**
   * Finds the elements matching a selector in the shadow root of the component, or among its children when it has no
   * template, in the order of the document, as `querySelectorAll` does: nested shadow roots are not searched.
   *
   * @template Name - The tag the selector names.
   * @param selector - The selector.
   * @returns The elements, empty when none matches.
   */
  public queryAll<Name extends keyof HTMLElementTagNameMap>(selector: Name): HTMLElementTagNameMap[Name][];
  /**
   * Finds the elements matching a selector in the shadow root of the component, or among its children when it has no
   * template, in the order of the document, as `querySelectorAll` does: nested shadow roots are not searched.
   *
   * @template Found - The type of the elements found, which the test asserts.
   * @param selector - The selector.
   * @returns The elements, empty when none matches.
   */
  public queryAll<Found extends Element = Element>(selector: string): Found[];
  public queryAll(selector: string): Element[] {
    return Array.from((this.element.shadowRoot ?? this.element).querySelectorAll(selector));
  }

  /**
   * Finds the first custom directive of a class applied to the first element matching a selector in the shadow root of
   * the component, as {@link query} finds the element: a host directive of the element when it is a component, else one
   * its template applies (see the `getDirective` of `@xaendar/core/testing`, which reads the directives of the component
   * itself: `getDirective(fixture.element, Directive)`).
   *
   * @template D - The class of the directive.
   * @param selector - The selector of the element.
   * @param Directive - The class of the directive, whose subclasses match too.
   * @returns The directive, `undefined` when no element matches or none of that class is applied to it.
   */
  public directive<D extends CustomDirective>(selector: string, Directive: Constructor<D>): D | undefined {
    const element = this.query(selector);
    return element ? getDirective(element, Directive) : undefined;
  }

  /**
   * Changes inputs of the component, as a parent binding them to signals would: the component sees them once its
   * effects run, so call {@link whenStable} before reading the DOM.
   *
   * @param values - The new values, by the name the inputs were given to `createFixture` with.
   * @throws When an input was not given to `createFixture`: it is not bound, so it could not change. For a fixture
   *   `createFixture` did not create (one of `hydrateFixture` of `@xaendar/ssr/testing`), whose inputs no signal binds.
   */
  public setInputs(values: FixtureInputs<Component>): void {
    if (!this._inputs) {
      throw new Error(`${this.element.localName} was not mounted by createFixture, so no signal binds its inputs: set them by assigning its properties, as code outside Xaendar does`);
    }

    const names = keys(values);
    for (let i = 0; i < names.length; i++) {
      const name = names[i] as string;
      const input = this._inputs.get(name);
      if (!input) {
        throw new Error(`Input "${name}" was not given to createFixture: give it its first value in the inputs of the options`);
      }

      input.set(values[name as keyof typeof values]);
    }
  }

  /**
   * Waits for the effects, the template updates and the queries the changes made so far scheduled, then for the
   * resources loading (see the `whenStable` of `@xaendar/core/testing`).
   *
   * @param options - Whether to wait for the resources loading.
   * @returns Resolves once they ran.
   */
  public whenStable(options?: WhenStableOptions): Promise<void> {
    return whenStable(options);
  }

  /**
   * Destroys the component: unbinds its inputs and its events, removes its element, and the `<div>` the fixture
   * appended when no target was given. Calling it again does nothing.
   */
  public destroy(): void {
    this._destroy();
  }

  /**
   * Destroys the component when the fixture is declared with `using`, at the end of its block.
   */
  public [Symbol.dispose](): void {
    this._destroy();
  }
}
