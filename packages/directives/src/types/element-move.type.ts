import type { MoveOffset } from './move-offset.type';

/**
 * How a row of a `@for` moves to its new place (see `move` of `AnimationDirective`): the CSS classes, separated by
 * spaces, declaring the transition of its `translate`, or a function animating the element from where it was, returning
 * the Web Animation it started, cancelled when the row moves again meanwhile.
 *
 * @param element - The element, already in its new place.
 * @param offset - Where it was, from where it is.
 * @returns The animation started, nothing without one.
 */
export type ElementMove = string | ((element: HTMLElement, offset: MoveOffset) => Animation | void);
