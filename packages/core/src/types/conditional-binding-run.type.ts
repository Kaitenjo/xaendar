import type { _Context } from './context.type';
import type { RenderConditionalBinding } from './render-conditional-binding.type';
import type { ScopeHolder } from './scope-holder.type';

/**
 * A conditional binding of a tag while it is applied (see `bindConditionalBindings` of `_renderElement`): its branches,
 * what they bind, the context holding the bindings of the selected one, and that branch, held by its binding as the
 * argument of its callback, and by the context holding the conditional binding among its cleanups, as the holder of the
 * context of the branch (see `ScopeHolder`), which it clears and refreshes with itself.
 *
 * N.B. Deliberate, to save memory: the state of a conditional binding lives in this object, passed to a function declared
 * once at module level, and what its branches bind is applied by another one (`bind`), receiving the target, instead of
 * local variables captured by arrows created per conditional binding, which would cost a closure and its context for
 * each one, on every element of a large table. Do not move it back into a closure.
 *
 * @template Target - What the branches bind: the element being rendered (see `ElementBinding`), a directive, or the
 *   collector of the structural directives of an element.
 * @template Bindings - The bindings held by each branch.
 */
export type ConditionalBindingRun<Target, Bindings extends { readonly conditionalBindings?: ReadonlyArray<RenderConditionalBinding<Bindings>> }> = ScopeHolder & {
  /**
   * The conditional binding, a constant of the module of the template.
   */
  readonly conditionalBinding: RenderConditionalBinding<Bindings>;
  /**
   * What the branches bind.
   */
  readonly target: Target;
  /**
   * Applies the bindings of a branch to the target, registering their cleanup in the given context: a function of the
   * module of the runtime, shared by every conditional binding of the same kind.
   *
   * @param target - What the branch binds.
   * @param context - The context of the branch.
   * @param branch - The branch.
   */
  readonly bind: (target: Target, context: _Context, branch: Bindings) => void;
  /**
   * The branch applied, `undefined` while none is selected, `null` once the one selected threw while it was applied, so
   * that the next run applies it again.
   */
  current: Bindings | undefined | null;
};
