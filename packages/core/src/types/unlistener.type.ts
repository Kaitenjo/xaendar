import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * What a context runs when it is cleared: a function, called, or an object, disposed with its `dispose()`, as an effect,
 * which is registered so without a closure calling it.
 *
 * N.B. Deliberate, to save memory: every binding of a template registers its effect here, so accepting the effect
 * itself, instead of only functions, saves a `() => effect.dispose()` per binding, tens of thousands in a large
 * template. Do not narrow it back to functions. The public `effect()` still returns a function. A function is never
 * suspended: the listeners of the nodes of the component stay, as the nodes do.
 */
export type Unlistener = NoArgsVoidFunction | Disposable;

/**
 * An object a context disposes when it is cleared, and suspends and resumes with it when it holds something reachable
 * from outside the component (a watched effect, a listener of the window): a component removed with the DOM APIs is
 * suspended (see `suspendScope`), and nothing outside of it may hold it then.
 */
type Disposable = {
  /**
   * Disposes the object, for good.
   */
  dispose(): void;
  /**
   * Lets go of what holds the object from outside the component, which resumes it when it is inserted again.
   */
  suspend?(): void;
  /**
   * Takes back what {@link suspend} let go of.
   */
  resume?(): void;
  /**
   * Does at once what a signal changed asks of the object, instead of at its turn in the queue of the effects: called
   * before a refresh enters what the object decides to keep (see `refreshScope`). Declared by an effect and by an
   * element structural directives are applied to.
   */
  settle?(): void;
};
