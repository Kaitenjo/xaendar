import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * The elements of the components hydrating right now: from the start of the connection adopting what the server rendered
 * until it ends, theirs and the ones of the components their render hydrates inside it, each with what runs again its
 * resources without params yet, if any (see {@link keepRetry}). Emptied at the end of each hydration, so it holds no
 * element for good.
 */
const hydrating = /* @__PURE__ */ new Map<object, NoArgsVoidFunction[] | undefined>();

/**
 * The element of the server the hydration going on adopted last, whose attributes it writes before it adopts another
 * one, `null` out of any hydration.
 */
let adopted: Element | null = null;

/**
 * Marks the element of a component hydrating (see `CustomElement`), until {@link endHydration}.
 *
 * @param element - The element.
 */
export function startHydration(element: object): void {
  hydrating.set(element, undefined);
}

/**
 * Ends the hydration of the element of a component (see {@link startHydration}), whether it rendered or threw.
 *
 * @param element - The element.
 */
export function endHydration(element: object): void {
  hydrating.delete(element);
  adopted = null;
}

/**
 * Tells whether an owner is a component hydrating what the server rendered: a resource it owns starts from the value the
 * server rendered it with (see `resource`), while one of a component created in the browser, or after its hydration,
 * loads its own.
 *
 * @param owner - The owner, if any.
 * @returns `true` while the owner is a component hydrating.
 */
export function isHydrating(owner: object | undefined): boolean {
  return owner !== undefined && hydrating.has(owner);
}

/**
 * Tells which element of the server a hydration adopts (see {@link isBeingAdopted}).
 *
 * @param element - The element, `null` once the hydration ends.
 */
export function setAdopted(element: Element | null): void {
  adopted = element;
}

/**
 * Tells whether the attributes of an element rendered on the server are being written for the first time in the browser:
 * by the template adopting it, or by the component it is, hydrating. Until then the user may have changed what the
 * element shows (see `writeAttributeText`).
 *
 * @param element - The element.
 * @returns `true` while it is.
 */
export function isBeingAdopted(element: Element): boolean {
  return element === adopted || hydrating.has(element);
}

/**
 * Keeps what runs again a resource of a component hydrating, whose first run found no params (see {@link runRetries}).
 *
 * @param owner - The component, hydrating.
 * @param retry - Runs the resource again, only if what its params read changed.
 */
export function keepRetry(owner: object, retry: NoArgsVoidFunction): void {
  const retries = hydrating.get(owner);
  retries ? retries.push(retry) : hydrating.set(owner, [retry]);
}

/**
 * Runs again the resources of a component hydrating which had no params, once its `onInit` returned: another resource of
 * the component, or its code, may have given them, and the component is about to adopt the HTML the server rendered with
 * their values.
 *
 * @param element - The element of the component.
 */
export function runRetries(element: object): void {
  const retries = hydrating.get(element);
  if (retries) {
    // As many rounds as the resources: the params of one may come from a resource run after it
    for (let i = 0; i < retries.length; i++) {
      for (let j = 0; j < retries.length; j++) {
        retries[j]();
      }
    }
  }
}
