import type { Token } from './token.type';

/**
 * The fields of a provider written as an object, read by what they hold, never by the names it has: the types forbid
 * the other kinds with `?: never`, which code without `exactOptionalPropertyTypes` can still write as `undefined` (a
 * `{ token, factory, value: undefined }` built by a helper). A `value` counts last, since it may be `undefined` itself.
 */
export type ProviderFields = {
  readonly value?: unknown;
  readonly class?: new () => unknown;
  readonly factory?: (owner: Node) => unknown;
  readonly existing?: Token<unknown>;
};
