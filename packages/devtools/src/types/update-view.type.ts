/**
 * An update of the application: what ran together, up to the end of a task.
 */
export type UpdateView = {
  /**
   * Its number, from the start of the recording.
   */
  readonly id: number;
  /**
   * When it began, in milliseconds from the load of the page.
   */
  readonly at: number;
  /**
   * How long the effects and the renders took together, in milliseconds.
   */
  readonly duration: number;
  /**
   * The signals written, in order.
   */
  readonly causes: readonly CauseView[];
  /**
   * What ran, in the order it began.
   */
  readonly work: readonly WorkView[];
  /**
   * How many runs are left out of {@link work}, all counted in the {@link ProfileView}.
   */
  readonly more: number;
};

/**
 * A write that changed a signal.
 */
export type CauseView = {
  /**
   * The name of the signal.
   */
  readonly name: string;
  /**
   * What it held, `undefined` for a signal whose value was replaced before the write was seen, such as a resource.
   */
  readonly previous?: string;
  /**
   * What it holds.
   */
  readonly next: string;
};

/**
 * The run of an effect, or the first render of a component.
 */
export type WorkView = {
  /**
   * Whether a component was created and rendered, or an effect ran.
   */
  readonly kind: 'render' | 'effect';
  /**
   * The component.
   */
  readonly owner: string;
  /**
   * What the effect updates, empty for a render.
   */
  readonly label: string;
  /**
   * How many other runs hold it.
   */
  readonly depth: number;
  /**
   * How long it took, in milliseconds, what it holds included.
   */
  readonly total: number;
  /**
   * How long it took without what it holds.
   */
  readonly self: number;
};

/**
 * What a component cost while the panel was recording.
 */
export type ProfileView = {
  /**
   * The component.
   */
  readonly owner: string;
  /**
   * How many of its elements were rendered.
   */
  readonly renders: number;
  /**
   * How many times its effects ran.
   */
  readonly runs: number;
  /**
   * How long they took, in milliseconds, without the components they rendered.
   */
  readonly time: number;
};
