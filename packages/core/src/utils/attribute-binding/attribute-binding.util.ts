import { COMPONENT } from '../../costants';
import { CustomElement } from '../../models/custom-element/custom-element';
import { _bindSite } from '../../signals/binding/binding';
import type { SharedAttributes } from '../../types/attributes/shared-attributes.type';
import type { BindingHost } from '../../types/binding-host.type';
import type { _Context } from '../../types/context.type';
import type { RenderElementAttribute } from '../../types/render-element-attribute.type';
import type { RenderElementConditionalBinding } from '../../types/render-element-conditional-binding.type';
import type { RenderElementDirective } from '../../types/render-element-directive.type';
import type { RenderElement } from '../../types/render-element.type';
import type { TemplateExpression } from '../../types/template-expression.type';
import { ensureAttributeState, mergeAllAttributes, removeSharedAttribute, writeSharedAttribute } from '../attribute-state/attribute-state.util';
import { classOf } from '../class-of/class-of.util';
import { _hostAttributeNames } from '../host-attributes/host-attributes.util';
import { isBeingAdopted } from '../hydrating-components/hydrating-components.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { _findDirective, _resolveDirective, CUSTOM_DIRECTIVE_KIND } from '../resolve-directive/resolve-directive.util';
import { isUndefinedCustomElement } from '../undefined-element/undefined-element.util';
import { _attributeValue, writeAttribute, writeAttributeText } from '../write-attribute/write-attribute.util';

/**
 * The functions writing and removing the attributes of the templates once some are merged (see {@link sharedAttributes}).
 */
const SHARED_ATTRIBUTES: SharedAttributes = { write: writeSharedAttribute, remove: removeSharedAttribute };

/**
 * Writes the static value of an attribute written with `attr.` (`attr.title="Close"`), once: always the attribute of the
 * element, never an input of its component, whatever its name.
 *
 * @param _context - The current template execution scope.
 * @param target - The element.
 * @param attribute - The attribute, whose value is the literal.
 */
export function _setAttribute(_context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  writeTemplateAttribute(target as Element, attribute, attribute.value);
}

/**
 * Writes an attribute written with `attr.` (see {@link _setAttribute}) by the value of an expression reading nothing that
 * can change, once: a literal, or any expression on the server, which reads every value once. It is the callback of the
 * binding of {@link _setReactiveAttribute} too.
 *
 * @param context - The current template execution scope, which the expression reads.
 * @param target - The element.
 * @param attribute - The attribute, whose value is the expression.
 */
export function _setExpressionAttribute(context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  writeTemplateAttribute(target as Element, attribute, (attribute.value as TemplateExpression<unknown>).call(context[COMPONENT], context));
}

/**
 * Writes an attribute written with `attr.` (see {@link _setAttribute}) by the value of an expression, again whenever a
 * signal or a variable of the template it reads changes (see `_bindSite`), its callback being
 * {@link _setExpressionAttribute}. E.g., `<app-dialog attr.title="{ hint() }"></app-dialog>`.
 *
 * @param context - The current template execution scope, which the expression reads and which disposes the binding.
 * @param target - The element.
 * @param attribute - The attribute, whose value is the expression, and whose `reads` lists the variables of the template
 *   it reads, if any.
 */
export function _setReactiveAttribute(context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  _bindSite(context, attribute, target, _setExpressionAttribute);
}

/**
 * What writes and removes the attributes a template binds once some of them are merged with the other levels writing
 * them (see `writeSharedAttribute`, `removeSharedAttribute`): set by the first element preparing its shared attributes
 * (see {@link _prepareAttributes}) or merging all of them (see {@link _mergeAttributes}), `undefined` until then.
 *
 * N.B. Deliberate, for the size of the bundles: the merge of the attributes is linked only by what may need it, so the
 * attributes of an application whose templates share none are written directly. Never reference it from here otherwise.
 */
let sharedAttributes: SharedAttributes | undefined;

/**
 * Writes the value a template binds to an attribute of an element: directly (see `writeAttribute`), unless some
 * attributes are merged with the directives and the component writing them (see {@link sharedAttributes}), or the one
 * the server wrote stays (see {@link keepsServerValue}). An attribute holding a URL the compiler flags has its value checked first by the function it gives (`RenderElementAttribute.url`,
 * `_checkUrl`), told whether it loads a resource (`RenderElementAttribute.resource`).
 *
 * @param element - The element.
 * @param attribute - The attribute.
 * @param bound - The value bound to it.
 */
export function writeTemplateAttribute(element: Element, attribute: RenderElementAttribute, bound: unknown): void {
  const { name, url } = attribute;
  const value = url ? url(name, bound, attribute.resource) : bound;
  if (sharedAttributes) {
    sharedAttributes.write(element, attribute, value);
  } else if (!HYDRATION || !attribute.shared || !keepsServerValue(element, name, value)) {
    writeAttribute(element, name, value);
  }
}

/**
 * Tells whether an attribute the server wrote stays though the template adopting the element gives it no value: the one
 * of a component whose class is not defined yet, and may never be (`hydrate: 'never'`), may be a host attribute of it.
 *
 * @param element - The element.
 * @param name - The name of the attribute.
 * @param value - The value the template gives.
 * @returns `true` when it stays.
 */
function keepsServerValue(element: Element, name: string, value: unknown): boolean {
  return _attributeValue(name, value) === null && isBeingAdopted(element) && isUndefinedCustomElement(element);
}

/**
 * Removes the value a template bound to an attribute of an element, when the branch binding it is no longer selected:
 * the state of the attribute writes again the value of the sources below, if it is merged, otherwise the attribute is
 * removed.
 *
 * @param element - The element.
 * @param attribute - The attribute.
 */
export function removeTemplateAttribute(element: Element, attribute: RenderElementAttribute): void {
  sharedAttributes ? sharedAttributes.remove(element, attribute) : writeAttributeText(element, attribute.name, null);
}

/**
 * Merges every attribute of an element written through the runtime, whatever writes it: the state of an attribute is
 * created when a second level writes it, the values the template bound kept until then (see `ElementSources.template`).
 * The server writes so the elements of the components and of the directives, whose template, directives and component
 * it applies once each, in an order that is not the one of the precedence.
 *
 * @param element - The element.
 */
export function _mergeAttributes(element: Element): void {
  sharedAttributes = SHARED_ATTRIBUTES;
  mergeAllAttributes(element);
}

/**
 * Creates, before the bindings of an element are applied, the states merging the sources of the attributes its template
 * writes, other than `class` and `style`, that the component it is or the directives it applies write too, or may write
 * later (see `RenderElement.shared`): the ones the classes of the component and of the directives, the ones the branches
 * of its conditional bindings apply included, declare as host attributes (see `_hostAttributeNames`), and every one of
 * them on a custom element whose class is not defined yet, or when a branch applies a directive not registered yet.
 *
 * N.B. Deliberate, to save memory: the state is created when the element is rendered, for the attributes a second level
 * declares, because the value the template binds to an attribute is kept nowhere else, and the directives of the
 * branches are resolved then, so that an attribute no host attribute declares gets no state. Do not create the state of
 * every attribute flagged as shared, nor create it lazily for the template.
 *
 * @param element - The element.
 * @param config - The element as the template describes it, whose `shared` is set.
 * @param context - The context rendering the element, whose component may be in a scope holding the directives.
 * @throws When no custom directive is registered for the selector of a directive of the element.
 */
export function _prepareAttributes(element: Element, config: RenderElement, context: _Context): void {
  sharedAttributes = SHARED_ATTRIBUTES;
  const names = config.shared!;
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    if (declaresHostAttribute(element, name, config.directives, context) || (config.sharedAlways && branchDeclares(config.conditionalBindings, name, context))) {
      ensureAttributeState(element, name);
    }
  }
}

/**
 * Tells whether the component an element is, or a directive it applies, writes an attribute with a host attribute: any
 * attribute for a custom element whose class is not defined yet, which may become a component declaring it.
 *
 * @param element - The element.
 * @param name - The name of the attribute.
 * @param directives - The custom directives the element applies.
 * @param context - The context applying them.
 * @returns `true` when one may write it.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function declaresHostAttribute(element: Element, name: string, directives: readonly RenderElementDirective[] | undefined, context: _Context): boolean {
  if (element instanceof CustomElement) {
    if (_hostAttributeNames(classOf(element))?.includes(name)) {
      return true;
    }
  } else if (isUndefinedCustomElement(element)) {
    return true;
  }

  if (directives?.length) {
    for (let i = 0; i < directives.length; i++) {
      if (_hostAttributeNames(_resolveDirective(directives[i], CUSTOM_DIRECTIVE_KIND, context))?.includes(name)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Tells whether a directive the branches of conditional bindings apply, nested ones included, writes an attribute with a
 * host attribute: any attribute for a directive not registered yet, which the branch resolves only once selected.
 *
 * @param conditionalBindings - The conditional bindings.
 * @param name - The name of the attribute.
 * @param context - The context applying them.
 * @returns `true` when one may write it.
 */
function branchDeclares(conditionalBindings: readonly RenderElementConditionalBinding[] | undefined, name: string, context: _Context): boolean {
  if (conditionalBindings?.length) {
    for (let i = 0; i < conditionalBindings.length; i++) {
      const { branches } = conditionalBindings[i];
      for (let j = 0; j < branches.length; j++) {
        const { directives, conditionalBindings: nested } = branches[j];
        if (directivesDeclare(directives, name, context) || branchDeclares(nested, name, context)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Tells whether directives write an attribute with a host attribute: any attribute for a directive not registered yet.
 *
 * @param directives - The directives.
 * @param name - The name of the attribute.
 * @param context - The context applying them.
 * @returns `true` when one may write it.
 */
function directivesDeclare(directives: readonly RenderElementDirective[] | undefined, name: string, context: _Context): boolean {
  if (directives?.length) {
    for (let i = 0; i < directives.length; i++) {
      const Directive = _findDirective(directives[i], context);
      if (!Directive || _hostAttributeNames(Directive)?.includes(name)) {
        return true;
      }
    }
  }

  return false;
}
