/**
 * What gives the value of each interpolation of a message, by the name of its placeholder: called only for the ones the text
 * shown writes, as the content of a branch not selected is never evaluated.
 */
export type MessageValues = Readonly<Record<string, () => unknown>>;
