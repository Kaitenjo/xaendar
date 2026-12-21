import type { BlockPosition } from '../block-position.type';
import type { Branch } from './branch.type';

/**
 * A block rendering one of its branches at a time: an `@if`, a `@switch` (see `BlockConfig`) or an `@await` (see
 * `AwaitBlock`), whose state lives in its container. A branch left out (`null`, or past the end) renders nothing when it is
 * selected: an `@await` declaring no `@loading` or no `@error` keeps the place of the one it lacks, so that the indexes
 * stay the same.
 */
export type Branches = BlockPosition & {
  /**
   * The branches, in order.
   */
  readonly branches: ReadonlyArray<Branch | null | undefined>;
};
