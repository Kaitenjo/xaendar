import { AST_NODE_TYPES, type TSESLint, type TSESTree } from '@typescript-eslint/utils';
import type { ReactiveFunction } from '../../types/reactive-function.type';
import type { RuleServices } from '../../types/rule-services.type';
import type { TrackedCode } from '../../types/tracked-code.type';
import { getReactiveFunctions, isFunction } from '../reactive-functions/reactive-functions.utils';
import { getRead, getSignalKey } from '../signal-types/signal-types.utils';
import { getSynchronousRun } from '../synchronous-code/synchronous-code.utils';

/**
 * A piece of the code of a function that runs from its first statement to the last one, as ESLint gives it.
 */
type Segment = TSESLint.CodePathSegment;

/**
 * What is known of a function while its code is visited.
 */
type Frame = {
  /**
   * The function around this one, `null` at the top of the file.
   */
  readonly outer: Frame | null;
  /**
   * What the function is for, `undefined` when its reads are not tracked.
   */
  readonly kind: ReactiveFunction['kind'] | undefined;
  /**
   * Whether the code calling the function on the spot runs after an `await`, `'never'` for a function called later.
   */
  readonly late: TrackedCode['awaited'];
  /**
   * Whether the function whose reads are tracked is a generator, whose body runs once it has returned.
   */
  readonly generator: boolean;
  /**
   * The segments being visited.
   */
  readonly current: Set<Segment>;
  /**
   * The segments that run after an `await` on some of the paths leading to them.
   */
  readonly maybeAwaited: Set<Segment>;
  /**
   * The segments that run after an `await` on every path leading to them.
   */
  readonly alwaysAwaited: Set<Segment>;
  /**
   * The reads before any `await`, by signal: these are dependencies already.
   */
  readonly read: Map<string | undefined, readonly TSESTree.Node[]>;
};

/**
 * Visits the calls and the assignments a function whose reads are tracked runs at once (an effect, a `computed`, the source
 * of a `watch`), each after what it holds, as it runs. The paths of the code tell what comes after an `await`, where the
 * reads are not tracked any more.
 *
 * @param services - The source and the types.
 * @param visitor - Called with each node, and where it is in the run.
 * @returns The listener of a rule.
 */
export function visitTrackedCode(services: RuleServices, visitor: (node: TSESTree.CallExpression | TSESTree.AssignmentExpression, code: TrackedCode) => void): TSESLint.RuleListener {
  let frame: Frame | null = null;

  /**
   * Marks the code being visited as running after an `await`, and what follows it.
   */
  const markAwaited = (): void => frame!.current.forEach(segment => {
    frame!.maybeAwaited.add(segment);
    frame!.alwaysAwaited.add(segment);
  });

  /**
   * Takes for awaited what runs when a `try` with an `await` fails: only what throws before the `await` leads there with
   * the reads tracked, which the function that loads something, being asynchronous, does not.
   */
  const markFailed = (): void => frame!.current.forEach(segment => {
    if (frame!.maybeAwaited.has(segment)) {
      frame!.alwaysAwaited.add(segment);
    }
  });

  /**
   * Tells whether the code being visited runs after an `await` of its function.
   *
   * @returns On which of the paths leading there.
   */
  const getAwaited = (): TrackedCode['awaited'] => {
    const segments = Array.from(frame!.current);
    if (frame!.generator || frame!.late === 'always' || segments.every(segment => frame!.alwaysAwaited.has(segment))) {
      return 'always';
    }

    return frame!.late === 'maybe' || segments.some(segment => frame!.maybeAwaited.has(segment)) ? 'maybe' : 'never';
  };

  /**
   * Calls the visitor when the reads of the function being visited are tracked, and remembers the signal a node reads.
   *
   * @param node - The node.
   */
  const visit = (node: TSESTree.CallExpression | TSESTree.AssignmentExpression): void => {
    const { kind, generator, read, current } = frame!;
    // The code nothing reaches has no segment
    if (!kind || !current.size) {
      return;
    }

    const awaited = getAwaited();
    visitor(node, { kind, awaited, generator, read });
    const signal = awaited === 'never' ? getRead(node, services) : undefined;
    if (signal) {
      const key = getSignalKey(signal, services);
      read.set(key, [...read.get(key) ?? [], node]);
    }
  };

  return {
    onCodePathStart(_path: TSESLint.CodePath, node: TSESTree.Node) {
      const run = frame && getSynchronousRun(node, services);
      // The sources of a `watch` are in an array
      const call = node.parent?.type === AST_NODE_TYPES.ArrayExpression ? node.parent.parent : node.parent;
      const reactive = !run && call?.type === AST_NODE_TYPES.CallExpression && isFunction(node) ? getReactiveFunctions(call, services).find(({ fn }) => fn === node) : undefined;
      frame = {
        outer: frame,
        // A function called on the spot has the reads tracked of the code calling it
        kind: run === 'tracked' ? frame!.kind : reactive?.kind,
        late: run ? getAwaited() : 'never',
        generator: run ? frame!.generator : reactive?.fn.generator === true,
        current: new Set(),
        maybeAwaited: new Set(),
        alwaysAwaited: new Set(),
        read: run ? frame!.read : new Map()
      };
    },
    onCodePathEnd() {
      frame = frame!.outer;
    },
    onCodePathSegmentStart(segment: Segment) {
      const { current, maybeAwaited, alwaysAwaited } = frame!;
      current.add(segment);
      if (segment.prevSegments.some(previous => maybeAwaited.has(previous))) {
        maybeAwaited.add(segment);
        if (segment.prevSegments.every(previous => alwaysAwaited.has(previous))) {
          alwaysAwaited.add(segment);
        }
      }
    },
    onCodePathSegmentEnd(segment: Segment) {
      frame!.current.delete(segment);
    },
    'AwaitExpression:exit': markAwaited,
    'ForOfStatement[await=true] > .body': markAwaited,
    'ForOfStatement[await=true]:exit': markAwaited,
    CatchClause: markFailed,
    'TryStatement > .finalizer': markFailed,
    'CallExpression:exit': visit,
    'AssignmentExpression:exit': visit
    // N.B. ESLint gives the listeners of the code paths other arguments than a node, which the type does not say
  } as unknown as TSESLint.RuleListener;
}
