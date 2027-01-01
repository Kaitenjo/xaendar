import type { LiteralUnion } from '@xaendar/types';
import type { LayoutBranch } from './layout-branch.type';
import type { LayoutComment } from './layout-comment.type';

/**
 * A control-flow block: an `@if` with its `@else if` and `@else` branches, a `@for`, a `@switch` with its cases, a
 * `@hydrate`, a `@client` with its `@placeholder`, a `@try` with its `@catch`, or a `@defer` with its `@placeholder`,
 * `@loading` and `@error`, or a block of an extension with its branches.
 */
export type LayoutBlock<Body> = {
  /**
   * Discriminant identifying the node as a block.
   */
  readonly kind: 'block';
  /**
   * The keyword opening the block: `if`, `for`, `switch`, `hydrate`, `client`, `try`, `defer`, `await` or the one of a
   * block of an extension.
   */
  readonly keyword: LiteralUnion<'if' | 'for' | 'switch' | 'hydrate' | 'client' | 'try' | 'defer' | 'await'>;
  /**
   * The expression a `@switch` is on, or what is written between the parentheses of a block of an extension holding only
   * its branches, `undefined` for the other blocks.
   */
  readonly expression?: string;
  /**
   * The branches of the block, the first one included: the cases of a `@switch`, the branches of a block of an extension
   * holding only them.
   */
  readonly branches: LayoutBranch<Body>[];
  /**
   * The comments written after the last case of a `@switch` or branch of a block of an extension, before its `}`;
   * `undefined` when there are none.
   */
  readonly trailingComments?: LayoutComment[];
};
