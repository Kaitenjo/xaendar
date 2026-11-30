/**
 * An update queued among the effects (see `queueUpdate`): a function of a module, called with the argument it was
 * queued with.
 *
 * @template Argument - The type of the argument.
 */
export type QueuedUpdate<Argument> = (argument: Argument) => void;
