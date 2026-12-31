/**
 * How long the CSS animations and transitions of an element run, in milliseconds (see `readAnimationTimes`).
 */
export type AnimationTimes = {
  /**
   * The longest run of an animation (all of its iterations) or of a transition, without its delay: the `elapsedTime`
   * of the event ending it.
   */
  readonly duration: number;
  /**
   * The time the last animation or transition ends at, from now, delays included: `0` when none runs.
   */
  readonly end: number;
  /**
   * The names of the animations that run (`animation-name`) and the properties of the transitions that run
   * (`transition-property`, `all` included): a cancel of another one, as the animation of a class removed, ends nothing.
   */
  readonly names: ReadonlySet<string>;
  /**
   * The animations and transitions that run, as the browser lists them: `undefined` when only the computed style tells
   * them, in the DOM of the tests.
   */
  readonly animations?: readonly Animation[];
  /**
   * Whether one of them is an animation, not a transition.
   */
  readonly animates: boolean;
};
