import type { MessageBranch } from './message-branch.type';

/**
 * The plural or select of a message, `{count, plural, one {…} other {…}}`: the message of a `@plural` or a `@select`.
 */
export type MessageChoice = {
  /**
   * Discriminant identifying the part as a plural or a select, which is what it is.
   */
  readonly kind: 'plural' | 'select';
  /**
   * The name the choice selects on, the one before the first comma.
   */
  readonly selector: string;
  /**
   * The branches, in the order they are written.
   */
  readonly branches: readonly MessageBranch[];
  /**
   * The column of its `{` in the message, from 1.
   */
  readonly column: number;
};
