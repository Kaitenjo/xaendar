/**
 * What tells whether an element is animated even when the user asked the system to reduce the motion: the directive
 * animating it, whose `ignoreReducedMotion` input is read only when the system asks so (see `reducesMotion`).
 */
export type MotionSource = {
  /**
   * Tells whether the element is animated even when the motion is to be reduced.
   *
   * @returns `true` to animate it anyway.
   */
  ignoreReducedMotion(): boolean;
};
