import { AST_NODE_TYPES, type TSESLint, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getReactiveFunctions, isFunction } from '../../utils/reactive-functions/reactive-functions.utils';
import { getRead, getSignalKey } from '../../utils/signal-types/signal-types.utils';
import { getSynchronousRun } from '../../utils/synchronous-code/synchronous-code.utils';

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
   * Whether the reads of the function are tracked, until it waits.
   */
  readonly tracked: boolean;
  /**
   * Whether the function is called on the spot by code running after an `await`.
   */
  readonly late: boolean;
  /**
   * The segments being visited.
   */
  readonly current: Set<Segment>;
  /**
   * The segments that may run after an `await`.
   */
  readonly awaited: Set<Segment>;
  /**
   * The signals read before any `await`, which are dependencies already.
   */
  readonly read: Set<string | undefined>;
};

/**
 * Reports the signals an asynchronous effect reads after an `await`: the run is over by then, and they are not tracked.
 */
export const noReadAfterAwait = createRule({
  name: 'no-read-after-await',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow reading a signal after an await in an effect or a computed, which does not track it' },
    messages: {
      untracked: '{{signal}} is read after an await, where nothing tracks it: its changes do not run this function again. Read it before the first await, or in untracked(() => …) when only its value now is needed.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    let frame: Frame | null = null;

    /**
     * Marks the code being visited as running after an `await`, and what follows it.
     */
    const markAwaited = (): void => frame!.current.forEach(segment => frame!.awaited.add(segment));

    /**
     * Tells whether the code being visited may run after an `await` of its function.
     *
     * @returns `true` after one.
     */
    const isAwaited = (): boolean => frame!.late || Array.from(frame!.current).some(segment => frame!.awaited.has(segment));

    return {
      onCodePathStart(_path: TSESLint.CodePath, node: TSESTree.Node) {
        const run = frame && getSynchronousRun(node, services);
        // The sources of a `watch` are in an array
        const call = node.parent?.type === AST_NODE_TYPES.ArrayExpression ? node.parent.parent : node.parent;
        frame = {
          outer: frame,
          // A function called on the spot has the reads tracked of the code calling it
          tracked: run ? frame!.tracked && run === 'tracked'
            : call?.type === AST_NODE_TYPES.CallExpression && isFunction(node) && getReactiveFunctions(call, services).some(({ fn }) => fn === node),
          late: run !== null && run !== undefined && isAwaited(),
          current: new Set(),
          awaited: new Set(),
          read: run ? frame!.read : new Set()
        };
      },
      onCodePathEnd() {
        frame = frame!.outer;
      },
      onCodePathSegmentStart(segment: Segment) {
        frame!.current.add(segment);
        if (segment.prevSegments.some(previous => frame!.awaited.has(previous))) {
          frame!.awaited.add(segment);
        }
      },
      onCodePathSegmentEnd(segment: Segment) {
        frame!.current.delete(segment);
      },
      'AwaitExpression:exit': markAwaited,
      'ForOfStatement[await=true] > .body': markAwaited,
      'CallExpression:exit'(node: TSESTree.CallExpression) {
        const signal = frame!.tracked ? getRead(node, services) : undefined;
        if (!signal) {
          return;
        }

        const key = getSignalKey(signal, services);
        if (!isAwaited()) {
          frame!.read.add(key);
        } else if (key === undefined || !frame!.read.has(key)) {
          context.report({ node, messageId: 'untracked', data: { signal: context.sourceCode.getText(node) } });
        }
      }
      // N.B. ESLint gives the listeners of the code paths other arguments than a node, which the type does not say
    } as unknown as TSESLint.RuleListener;
  }
});
