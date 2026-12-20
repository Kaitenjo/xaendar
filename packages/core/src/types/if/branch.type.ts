import type { Function } from '@xaendar/types';
import type { _Context } from '../context.type';
import type { InlineBranch } from '../inline-branch.type';
import type { NodeStrategy } from '../node-strategy.type';

/**
 * A branch of an `@if`, a `@switch` (see `BlockConfig`) or an `@await` block (see `AwaitBlock`), beside what selects
 * it: what renders its content, and, for a branch rendered inline, the slots it fills (see `InlineBranch`).
 */
export type Branch = Partial<InlineBranch> & {
  /**
   * Renders the branch before the anchor, getting its nodes with the given strategy: a function of the module of the
   * template, called as it is. It returns the context owning them, or, rendered inline, renders them into the context
   * holding the block, returning nothing. The `@error` of an `@await` receives the error too, which it declares as a
   * variable when its content reads it.
   */
  readonly block: Function<[HTMLElement, _Context, Node | null, NodeStrategy, unknown?], _Context | undefined>;
};
