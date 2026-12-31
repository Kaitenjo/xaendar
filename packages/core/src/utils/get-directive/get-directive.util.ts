import type { Constructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { _getAppliedDirectives } from '../applied-directives/applied-directives.util';

/**
 * Finds the first custom directive of a class applied to an element: a host directive of the component the element is,
 * else one a template, `createComponent` or `createFixture` applied to it, as the queries looking for a directive find
 * it. A test reads the directive without a host component declaring a query for it.
 *
 * @example
 * ```ts
 * const fixture = createFixture(SignupComponent);
 * // <input name="email" required @@formField />
 * const email = fixture.query<HTMLInputElement>('input[name=email]')!;
 *
 * typeText(email, 'ada');
 * clearText(email);
 * await fixture.whenStable();
 * expect(getDirective(email, FormFieldDirective)!.errors().map(error => error.name)).toEqual(['valueMissing']);
 * ```
 *
 * @template D - The class of the directive.
 * @param element - The element the directive is applied to.
 * @param Directive - The class of the directive, whose subclasses match too.
 * @returns The directive, `undefined` when none of that class is applied.
 */
export function getDirective<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D | undefined {
  return _getAppliedDirectives(element, Directive)?.[0];
}

/**
 * Finds every custom directive of a class applied to an element: the host directives of the component the element is,
 * in the order it declares them, then the ones a template, `createComponent` or `createFixture` applied to it, in the
 * order they were applied.
 *
 * @template D - The class of the directives.
 * @param element - The element the directives are applied to.
 * @param Directive - The class of the directives, whose subclasses match too.
 * @returns The directives, empty when none of that class is applied.
 */
export function getDirectives<D extends CustomDirective>(element: Element, Directive: Constructor<D>): D[] {
  return _getAppliedDirectives(element, Directive) ?? [];
}
