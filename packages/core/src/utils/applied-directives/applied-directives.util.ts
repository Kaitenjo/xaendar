import type { AbstractConstructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';

/**
 * Module-private registry mapping each element to the custom directives a template applies to it (`@@selector`), in
 * the order they are applied. The host directives of a component are not here: the component holds them.
 *
 * N.B. Deliberate, to save memory: an element holding a single directive, nearly every one, maps to the directive
 * itself, and to an array only from the second, as the cleanups of a scope do, and the entry of an element is deleted
 * with its last directive. An array for a single directive cost each element 28 bytes, and an entry left to the garbage
 * collector keeps the room of its slot in the table for good, since a `WeakMap` shrinks only when its entries are
 * deleted. Do not keep an array for one directive, nor an empty one.
 */
const applied = new WeakMap<Element, CustomDirective | CustomDirective[]>();

/**
 * Registers a custom directive a template applies to an element, so that the queries looking for its class find it.
 *
 * @param element - The element the directive is applied to.
 * @param directive - The directive.
 */
export function _addAppliedDirective(element: Element, directive: CustomDirective): void {
  const current = applied.get(element);
  if (current === undefined) {
    applied.set(element, directive);
  } else if (Array.isArray(current)) {
    current.push(directive);
  } else {
    applied.set(element, [current, directive]);
  }
}

/**
 * Unregisters a custom directive once it is disposed: the entry of its element goes with its last directive.
 *
 * @param element - The element the directive is applied to.
 * @param directive - The directive, registered with {@link _addAppliedDirective}.
 */
export function _removeAppliedDirective(element: Element, directive: CustomDirective): void {
  const current = applied.get(element)!;
  if (current === directive) {
    applied.delete(element);
    return;
  }

  const directives = current as CustomDirective[];
  const index = directives.indexOf(directive);
  // The last directive left is kept as it is, as the first one is
  directives.length === 2 ? applied.set(element, directives[1 - index]) : directives.splice(index, 1);
}

/**
 * Finds the custom directives of a class applied to an element: its host directives first, when the element is a
 * component, then the ones its template applies, in order.
 *
 * @param element - The element.
 * @param Directive - The class of the directives, whose subclasses match too: `CustomDirective` for every directive.
 * @returns The directives, `undefined` when none is applied.
 */
export function _getAppliedDirectives<Directive extends CustomDirective>(element: Element, Directive: AbstractConstructor<Directive>): Directive[] | undefined {
  const retVal = new Array<Directive>;

  const hostDirectives = element instanceof CustomElement ? element.hostDirectives : undefined;
  if (hostDirectives?.size) {
    for (const directive of hostDirectives.values()) {
      addInstance(retVal, directive, Directive);
    }
  }

  const directives = applied.get(element);
  if (Array.isArray(directives)) {
    for (let i = 0; i < directives.length; i++) {
      addInstance(retVal, directives[i], Directive);
    }
  } else if (directives) {
    addInstance(retVal, directives, Directive);
  }

  return retVal.length === 0 ? undefined : retVal;
}

/**
 * Adds a directive to a list when it is an instance of a class.
 *
 * @param directives - The list.
 * @param directive - The directive.
 * @param Directive - The class, whose subclasses match too.
 */
function addInstance<Directive extends CustomDirective>(directives: Directive[], directive: CustomDirective, Directive: AbstractConstructor<Directive>): void {
  if (directive instanceof Directive) {
    directives.push(directive);
  }
}
