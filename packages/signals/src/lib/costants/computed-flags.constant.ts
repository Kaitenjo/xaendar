/**
 * The bits of the flags of a `Computed` holding its state, one of {@link CLEAN}, {@link CHECKED}, {@link DIRTY} and
 * {@link COMPUTING}: the staler its value, the greater the number.
 */
export const STATE_BITS = 0b11;

/**
 * The state `~clean~` of a `Computed`: its cached value is up to date.
 */
export const CLEAN = 0;

/**
 * The state `~checked~` of a `Computed`: a source of one of its sources changed, so its cached value may be stale or not.
 */
export const CHECKED = 1;

/**
 * The state `~dirty~` of a `Computed`: a source it read changed, or it was never evaluated.
 */
export const DIRTY = 2;

/**
 * The state `~computing~` of a `Computed`: its callback is running, so that reading it is a cycle.
 */
export const COMPUTING = 3;

/**
 * The flag of a `Computed` evaluated at least once: it holds the outcome of its last evaluation.
 */
export const EVALUATED = 1 << 2;

/**
 * The flag of a `Computed` whose last evaluation threw, in its callback or in its `equals`: its outcome is the exception.
 */
export const FAILED = 1 << 3;

/**
 * The flag of a stale `Computed` with a sink it did not tell that it is: the next change reaching it tells them all, as if
 * it left `~clean~` then.
 */
export const ARMED = 1 << 4;

/**
 * The flag of a `Computed` told of a change while it was computing, which it could not take.
 */
export const CHANGED_WHILE_COMPUTING = 1 << 5;

/**
 * The flag of a live `Computed` `~checked~` whose sources are being brought up to date, one after the other: it becomes
 * `~clean~` once they all are, not told by each of them, which would look through the others and go up a chain of
 * `Computed` again and again, on the stack too. A source having it is read by a read not over yet: a cycle.
 */
export const CHECKING = 1 << 6;

/**
 * The flag of a `Computed` whose last evaluation may have read a signal missing from its sources: the one closing a cycle,
 * the one whose read overflowed the stack, or one holding the exception of either. It is evaluated again by
 * the first read after any change.
 */
export const INCOMPLETE = 1 << 7;

/**
 * The flag of a `Computed` becoming live, whose sources are being told that it depends on them: one of them reading it
 * back is not to tell it in turn, again and again.
 */
export const LINKING = 1 << 8;

/**
 * The flag of a `Computed` computing that read, until now, the sources of its previous evaluation in the same order: the
 * list it holds is still that one, and the number of the ones read again is in the bits from {@link READ_SHIFT} on.
 */
export const SAME_SOURCES = 1 << 9;

/**
 * The position of the bits of the flags of a `Computed` counting the sources read again (see {@link SAME_SOURCES}), as few
 * as a `SmallSet` keeps in an array.
 */
export const READ_SHIFT = 10;

/**
 * What the flags of a `Computed` grow by when it reads a source again (see {@link SAME_SOURCES}).
 */
export const ONE_READ = 1 << READ_SHIFT;
