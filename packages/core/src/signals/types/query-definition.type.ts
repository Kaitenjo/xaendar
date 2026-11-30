import type { QueryMatcher } from './query-matcher.type';
import type { QueryScope } from './query-scope.type';

/**
 * What a query looks for, where, and what it holds: what an accessor decorated with `@Query` declares, the same for
 * every instance of its component (see `createQuerySignal`).
 *
 * N.B. Deliberate, to save memory: one object per accessor, resolved once, which the query of each instance refers to,
 * instead of a matcher, a function reading the DOM and a function mapping what it finds created for every instance. Do
 * not resolve the matcher per instance, nor give a query functions of its own.
 */
export type QueryDefinition = {
  /**
   * How the query finds what it looks for.
   */
  readonly matcher: QueryMatcher;
  /**
   * Whether the query holds every value the matcher finds, in document order, instead of the first one, or `null`.
   */
  readonly many: boolean;
  /**
   * Where the query looks.
   */
  readonly scope: QueryScope;
  /**
   * The head of the message of the error reading the query throws while it finds nothing, when it has to find
   * something: `undefined` for a query that may find nothing.
   */
  readonly required?: string;
};
