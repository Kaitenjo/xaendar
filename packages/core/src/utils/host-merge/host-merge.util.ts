import { untracked } from '@xaendar/reactivity';
import type { _Context } from '../../types/context.type';
import type { HostMerge } from '../../types/host/host-merge.type';
import type { WaitingElement } from '../../types/host/waiting-element.type';
import type { RenderElementAttribute } from '../../types/render-element-attribute.type';
import type { RenderElement } from '../../types/render-element.type';
import type { _RenderStyling } from '../../types/styling/render-styling.type';
import { isUndefinedCustomElement } from '../undefined-element/undefined-element.util';

/**
 * What merges the attributes of a template (`shared`) and its styling (`styling`) with the host attributes of the
 * components and of the directives, by the member of `RenderElement` asking for it: installed by the first class declaring a host attribute of
 * that kind (see {@link installHostMerge}).
 *
 * N.B. Deliberate, for the size of the bundles: a component receiving a `class` or an attribute from a template, or an
 * element applying a directive beside them, needs the merge only when a class writes them too, so the decorators link it,
 * never the function rendering the element.
 */
const merges: { shared?: HostMerge; styling?: HostMerge } = {};

/**
 * The custom elements rendered before their class was defined, while a merge they ask for was not installed.
 */
const waitingElements = new WeakMap<Element, WaitingElement>();

/**
 * Installs what merges the attributes, or the styling, of the templates with the host attributes of the classes: called by the decorators declaring one, before the class they decorate is defined.
 *
 * @param member - The member of `RenderElement` asking for the merge.
 * @param merge - The merge.
 */
export function installHostMerge(member: 'shared' | 'styling', merge: HostMerge): void {
  merges[member] = merge;
}

/**
 * Prepares an element, before its bindings are applied, to merge them with the host attributes of the component it is and
 * of the directives it applies: nothing while no class declares any. The element of a class not defined yet, which may declare the first ones
 * of the application (two components importing each other, a component loaded later), is kept, and prepared once its
 * host attributes are bound (see {@link prepareWaitingElement}).
 *
 * @param element - The element.
 * @param config - The element as the template describes it.
 * @param context - The scope rendering the element.
 */
export function prepareHostMerge(element: Element, config: RenderElement, context: _Context): void {
  const { shared, styling } = config;
  if (((shared && !merges.shared) || (styling && !merges.styling)) && isUndefinedCustomElement(element)) {
    waitingElements.set(element, { config, context });
  }

  if (shared) {
    merges.shared?.(element, config, context);
  }

  if (styling) {
    merges.styling?.(element, config, context);
  }
}

/**
 * Prepares an element rendered before its class was defined (see {@link prepareHostMerge}), before the first host
 * attributes of the class are bound on it: the attributes and the styling its template wrote directly are written again,
 * as a source the host attributes merge with.
 *
 * @param element - The element the host attributes are bound on.
 */
export function prepareWaitingElement(element: Element): void {
  const waiting = waitingElements.get(element);
  if (!waiting) {
    return;
  }

  waitingElements.delete(element);
  const { config, context } = waiting;
  prepareHostMerge(element, config, context);
  // The render function of a component may be running
  untracked(() => {
    for (const binding of config.attributes!) {
      // Its inputs are no attribute of the element
      if ((binding as RenderElementAttribute).shared || isStyling(binding as _RenderStyling)) {
        ((binding.update ?? binding.setter) as _RenderStyling['setter'])(context, element, binding as _RenderStyling);
      }
    }
  });
}

/**
 * Tells whether a binding of an element writes its `class`, its `style` or its `part`, and is not an input with one of
 * these names, whose descriptor has a value.
 *
 * @param binding - The binding.
 * @returns `true` for a binding of the styling.
 */
export function isStyling(binding: _RenderStyling): boolean {
  return !('value' in binding);
}
