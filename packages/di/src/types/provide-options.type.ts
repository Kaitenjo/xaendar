/**
 * The options of `@Provide`.
 */
export type ProvideOptions = {
  /**
   * Whether the elements of the class connect once their injectors are over: their initializers, and the ones of the
   * injectors above them, the root included. Their `connectedCallback` runs then, and for a Xaendar component its
   * `onInit` and its render; on the server the component is rendered then. They never connect when one failed. `false`
   * by default: the elements connect at once, whatever their initializers.
   */
  readonly waitForConnection?: boolean;
};
