import type { AbstractConstructor, Constructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { StructuralDirective } from '../../models/structural-directive/structural-directive';
import { DIRECTIVE_CONNECT } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { RenderElementDirective } from '../../types/render-element-directive.type';
import { _getDirective } from '../directive-registry/directive-registry.util';
import { _componentScope } from '../element-scope/element-scope.util';

/**
 * Stands for `CustomDirective` as the kind `_resolveDirective` checks, telling its subclasses by the members of its
 * prototype: the code every application bundles checks the directives of a template without importing the class, which
 * brings the host directives (see `INSTALL_HOST_DIRECTIVES`).
 */
export const CUSTOM_DIRECTIVE_KIND = {
  name: 'CustomDirective',
  [Symbol.hasInstance]: (prototype: object): boolean => DIRECTIVE_CONNECT in prototype
} as unknown as AbstractConstructor<CustomDirective>;

/**
 * Retrieves the directive class a template applies, or the class given in its place, ensuring it is of the expected
 * kind (see {@link _findDirective}).
 *
 * @param directive - The selector identifying the directive in templates, or the class of the directive, applied
 *   without a selector by `createComponent`, along with the scope the selector names, if any.
 * @param kind - The base class the directive is expected to extend.
 * @param context - The context applying the directive, whose component may be in a scope.
 * @returns The directive class registered for the selector, or the given class.
 * @throws When no directive is registered for the selector, or when the directive does not extend `kind`.
 */
export function _resolveDirective<T extends CustomDirective | StructuralDirective>(directive: Pick<RenderElementDirective, 'selector' | 'scope'>, kind: AbstractConstructor<T>, context: _Context | undefined): Constructor<T> {
  const { selector, scope } = directive;
  const isSelector = typeof selector === 'string';
  const Directive = _findDirective(directive, context);
  if (!Directive) {
    throw new Error(scope ? `No directive registered for selector "${selector}" in scope "${scope.name}"` : `No directive registered for selector "${selector}"`);
  }

  const isDirectiveKind = (Directive: Constructor<CustomDirective | StructuralDirective>): Directive is Constructor<T> => Directive.prototype instanceof kind;
  if (!isDirectiveKind(Directive)) {
    throw new Error(isSelector
      ? `Directive ${Directive.name} registered for selector "${selector}" is not a ${kind.name}`
      : `Directive ${Directive.name} is not a ${kind.name}`);
  }

  return Directive;
}

/**
 * Finds the directive class a template applies: the one of the scope its selector names (`@@legacy:tooltip`), else the
 * one of the scope of the component rendering the element when the scope holds the selector, else the one registered
 * globally; or the class given in place of a selector.
 *
 * @param directive - The selector, or the class, along with the scope the selector names, if any.
 * @param context - The context applying the directive.
 * @returns The class, `undefined` when none is registered for the selector.
 */
export function _findDirective(directive: Pick<RenderElementDirective, 'selector' | 'scope'>, context: _Context | undefined): Constructor<CustomDirective | StructuralDirective> | undefined {
  const { selector, scope } = directive;
  if (typeof selector !== 'string') {
    return selector;
  }

  if (scope) {
    return scope.directives?.get(selector);
  }

  return (context && _componentScope(context)?.directives?.get(selector)) ?? _getDirective(selector);
}
