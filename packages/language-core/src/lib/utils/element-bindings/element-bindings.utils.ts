import type { ConditionalBindingBranchNode, ElementNode } from '@xaendar/compiler';

/**
 * What an element, or a branch of one of its conditional bindings, holds.
 */
type Bindings = Pick<ElementNode | ConditionalBindingBranchNode, 'attributes' | 'events' | 'directives' | 'structuralDirectives' | 'conditionalBindings'>;

/**
 * What a template writes on an element, whatever branch of its conditional bindings it is in.
 */
export type ElementBindings = Pick<ElementNode, 'attributes' | 'events'> & {
  /**
   * Whether a directive is applied to the element, which may write and listen to anything.
   */
  directives: boolean;
};

/**
 * Collects what a template writes on an element, the branches of its conditional bindings included.
 *
 * @param bindings - The element, or a branch.
 * @param found - Collects what is found.
 * @returns The attributes, the events and whether the element has a directive.
 */
export function collectElementBindings({ attributes, events, directives, structuralDirectives, conditionalBindings }: Bindings, found: ElementBindings = { attributes: [], events: [], directives: false }): ElementBindings {
  found.attributes.push(...attributes);
  found.events.push(...events);
  found.directives ||= directives.length + structuralDirectives.length > 0;
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      collectElementBindings(branches[j], found);
    }
  }

  return found;
}
