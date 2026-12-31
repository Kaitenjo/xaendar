import { membersOf } from '@xaendar/internals/dom';
import { _HYDRATE_ATTRIBUTE, INTERNAL_HOST_ATTRIBUTES } from '../../costants';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { _Context } from '../../types/context.type';
import type { RenderElementConditionalBinding } from '../../types/render-element-conditional-binding.type';
import type { RenderElementDirective } from '../../types/render-element-directive.type';
import type { RenderElement } from '../../types/render-element.type';
import type { _RenderStyling } from '../../types/styling/render-styling.type';
import type { StylingAttribute } from '../../types/styling/styling-attribute.type';
import { getWebComponentMetadata } from '../get-metadata/get-metadata.util';
import { isStyling } from '../host-merge/host-merge.util';
import { _findDirective } from '../resolve-directive/resolve-directive.util';
import { STALE_REMOVAL, staleKeys } from '../stale-keys/stale-keys.util';
import { _STYLE_PROPERTIES, stalePropertyNames } from '../style-properties/style-properties.util';
import { directiveFlags, hostFlags } from '../styling-binding/styling-binding.util';
import { enableStyleProperties, heldKeys, removeKey } from '../styling-state/styling-state.util';
import { isUndefinedCustomElement } from '../undefined-element/undefined-element.util';
import { writeAttributeText } from '../write-attribute/write-attribute.util';

/**
 * The attributes merged key by key, by their flag (see `RenderElement.styling`).
 */
const STYLING_ATTRIBUTES: ReadonlyArray<readonly [flag: number, attribute: StylingAttribute]> = [[1, 'class'], [2, 'style'], [4, 'part']];

/**
 * Installs {@link trackStale} and {@link removeStale} (see `STALE_REMOVAL`), and what removes a property.
 */
export function enableStaleRemoval(): void {
  STALE_REMOVAL.track = trackStale;
  STALE_REMOVAL.remove = removeStale;
  enableStyleProperties(_STYLE_PROPERTIES);
}

/**
 * Notes, before the bindings of an element adopted from the HTML of the server are applied, what its template and the
 * host attributes may have written on it on the server and may not write any more, the state having changed while the
 * element waited for its hydration: what the bindings write is taken out of it (see `staleKeys`), and
 * {@link removeStale} removes the rest.
 * - Of `class`, `style` and `part` the names bound one by one, or every name the element holds when a string gives them,
 *   or a directive or the component writes them: the browser cannot tell which ones came from the old value.
 * - Of the other attributes the ones several levels write, and the ones of the directives its conditional bindings apply.
 *
 * What the branches of its conditional bindings name is left to `removeServerBranches`, whenever the element is adopted.
 *
 * A name written before the hydration by code outside of Xaendar goes too when a string gives the attribute, but on the
 * element of another library, which adds its own as it is defined (`hydrated` of Ionic): there only the names bound one
 * by one are noted. So nothing is noted on a component waiting for its own trigger with directives on it, whose code
 * already ran.
 *
 * @param element - The element.
 * @param config - The element as the template describes it.
 * @param context - The context rendering the element.
 */
function trackStale(element: Element, config: RenderElement, context: _Context): void {
  const { attributes, conditionalBindings, directives, shared } = config;
  if ((directives || conditionalBindings) && membersOf(element).hasAttribute(_HYDRATE_ATTRIBUTE)) {
    return;
  }

  const keys = new Set<string>(shared);
  const flags = hostFlags(element) | directiveFlags(directives, context) | noteBindings(keys, attributes) | noteBranches(keys, conditionalBindings, context);
  if (flags && !isForeign(element)) {
    for (const [flag, attribute] of STYLING_ATTRIBUTES) {
      if (flags & flag) {
        heldKeys(element, attribute).forEach(name => keys.add(`${attribute} ${name}`));
      }
    }
  }

  if (keys.size) {
    staleKeys.set(element, keys);
  }
}

/**
 * Removes what the server wrote on an element that nothing writes any more (see {@link trackStale}), just before the
 * component the element is hydrates and its directives are applied, whose code adds again what it adds. An element
 * waiting for its own trigger shows until then what the server wrote.
 *
 * @param element - The element.
 */
function removeStale(element: Element): void {
  const keys = staleKeys.get(element);
  if (!keys) {
    return;
  }

  staleKeys.delete(element);
  for (const key of keys) {
    const [attribute, name] = key.split(' ');
    name === undefined ? writeAttributeText(element, attribute, null) : removeKey(element, attribute as StylingAttribute, name);
  }
}

/**
 * Notes the names of `class`, `style` and `part` the bindings of an element bind one by one.
 *
 * @param keys - What is noted.
 * @param bindings - The bindings.
 * @returns The flags of the attributes a string that may change gives (see {@link stringFlags}).
 */
function noteBindings(keys: Set<string>, bindings: RenderElement['attributes']): number {
  for (const binding of bindings ?? []) {
    if (isStyling(binding as _RenderStyling)) {
      const { name, keys: bound } = binding as _RenderStyling;
      bound?.forEach(key => (name === 'style' ? stalePropertyNames(key) : [`${name} ${key}`]).forEach(noted => keys.add(noted)));
    }
  }

  return stringFlags(bindings);
}

/**
 * Gives the attributes merged key by key whose string is an expression in some bindings.
 *
 * @param bindings - The bindings of an element, or of a branch.
 * @returns The flags: `1` for `class`, `2` for `style`, `4` for `part`.
 */
function stringFlags(bindings: RenderElement['attributes']): number {
  let flags = 0;
  for (const binding of bindings ?? []) {
    if ((binding as _RenderStyling).string) {
      flags |= STYLING_ATTRIBUTES.find(([, attribute]) => attribute === binding.name)![0];
    }
  }

  return flags;
}

/**
 * Notes the host attributes of the directives the branches of conditional bindings apply, nested ones included.
 *
 * @param keys - What is noted.
 * @param conditionalBindings - The conditional bindings.
 * @param context - The context applying them.
 * @returns The flags of the attributes a string that may change (see {@link stringFlags}), or a directive, gives.
 */
function noteBranches(keys: Set<string>, conditionalBindings: readonly RenderElementConditionalBinding[] | undefined, context: _Context): number {
  let flags = 0;
  for (const { branches } of conditionalBindings ?? []) {
    for (const { attributes, directives, conditionalBindings: nested } of branches) {
      flags |= stringFlags(attributes) | directiveFlags(directives, context) | noteBranches(keys, nested, context);
      directives?.forEach(directive => noteHostAttributes(keys, directive, context));
    }
  }

  return flags;
}

/**
 * Notes the host attributes a directive declares, other than `class`, `style` and `part`.
 *
 * @param keys - What is noted.
 * @param directive - The directive.
 * @param context - The context applying it.
 */
function noteHostAttributes(keys: Set<string>, directive: RenderElementDirective, context: _Context): void {
  const Directive = _findDirective(directive, context);
  for (const { kind, name } of Directive && getWebComponentMetadata(Directive)?.[INTERNAL_HOST_ATTRIBUTES] || []) {
    if (kind === 'attribute') {
      keys.add(name);
    }
  }
}

/**
 * Tells whether an element is one of another library, already defined.
 *
 * @param element - The element.
 * @returns `true` when it is.
 */
function isForeign(element: Element): boolean {
  const members = membersOf(element);
  return (members.localName.includes('-') || members.hasAttribute('is')) && !(element instanceof CustomElement) && !isUndefinedCustomElement(element);
}
