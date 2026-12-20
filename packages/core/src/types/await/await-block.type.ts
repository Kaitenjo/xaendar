import type { ReadonlyResource } from '../../signals/types/resource.type';
import type { BindingSite } from '../binding-site.type';
import type { BlockPosition } from '../block-position.type';
import type { Branch } from '../if/branch.type';
import type { TemplateExpression } from '../template-expression.type';
import type { AwaitBranch } from './await-branch.type';

/**
 * An `@await` block, as `_await` renders it: a constant of the module of the template, which the runtime never writes,
 * whose binding selects a branch from where the resources it lists stand, and its state, as the one of an `@if`, in its
 * container (see `CONTAINER_SLOTS`).
 *
 * @example
 * // @await (user, posts) { … } @error (error) { … }
 * const await0$await = {
 *   resources: [await0$resource0, await0$resource1],
 *   update: _runAwait,
 *   effect: 0,
 *   branches: [{ block: await0 }, null, { block: error0, variable: 5, id: 0 }]
 * };
 */
export type AwaitBlock = BindingSite & BlockPosition & {
  /**
   * The resources the block waits for, in order: one function of the module per resource listed, called with the
   * component as `this` and the context.
   */
  readonly resources: readonly TemplateExpression<ReadonlyResource<unknown>>[];
  /**
   * The content, the `@loading` and the `@error`, at these positions whatever the order they are written in: a block
   * declaring no `@loading` or no `@error` holds `null` in its place, or ends before it.
   */
  readonly branches: readonly [content: Branch, loading?: Branch | null, error?: AwaitBranch | null];
};
