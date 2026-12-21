/**
 * The elements of the components hydrating right now: from the start of the connection adopting what the server rendered
 * until it ends, theirs and the ones of the components their render hydrates inside it. Emptied at the end of each
 * hydration, so it holds no element for good.
 */
const hydrating = /* @__PURE__ */ new Set<object>();

/**
 * Marks the element of a component hydrating (see `CustomElement`), until {@link endHydration}.
 *
 * @param element - The element.
 */
export function startHydration(element: object): void {
  hydrating.add(element);
}

/**
 * Ends the hydration of the element of a component (see {@link startHydration}), whether it rendered or threw.
 *
 * @param element - The element.
 */
export function endHydration(element: object): void {
  hydrating.delete(element);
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
