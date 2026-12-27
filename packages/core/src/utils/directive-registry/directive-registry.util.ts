import { isSameSource } from '@xaendar/internals';
import type { Constructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { StructuralDirective } from '../../models/structural-directive/structural-directive';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { SERVER } from '../server-flag/server-flag.util';

/**
 * Module-private registry mapping each directive selector to its class.
 * Directives are instantiated by the compiler-generated render code, which
 * only knows the selector used in the template (`@@selector`).
 */
const directives = new Map<string, Constructor<CustomDirective | StructuralDirective>>();

/**
 * Registers a directive class under its selector.
 * Invoked by the `@Directive` decorator.
 * A class of the file declaring the one registered under the selector replaces it: it is the same directive, defined
 * again by its module evaluated again, as the server rendering of the development server does when the module changes
 * (see `isSameSource`, compared in development and on the server alone: the bundle of the browser for production holds
 * no class evaluated again). Another class leaves the selector to the registered one, with a warning in development: two
 * libraries, or two versions of one, declare it, and the application applies the other through a scope (see
 * `createScope`).
 * @param selector - The selector identifying the directive in templates.
 * @param klass - The directive class.
 */
export function _defineDirective(selector: string, klass: Constructor<CustomDirective | StructuralDirective>): void {
  const registered = directives.get(selector);
  if (registered && registered !== klass && !((DEV_MODE || SERVER) && isSameSource(registered, klass))) {
    if (DEV_MODE) {
      console.warn(`Selector "${selector}" of directive ${klass.name} is already used by directive ${registered.name}: ${klass.name} is not registered globally, apply it through a scope (createScope)`);
    }

    return;
  }

  directives.set(selector, klass);
}

/**
 * Retrieves the directive class registered for a selector.
 *
 * @param selector - The selector identifying the directive in templates.
 * @returns The registered directive class, or `undefined` if none is registered.
 */
export function _getDirective(selector: string): Constructor<CustomDirective | StructuralDirective> | undefined {
  return directives.get(selector);
}