import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { resolveConstant } from '../../utils/constant/constant.utils';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { isFunction } from '../../utils/reactive-functions/reactive-functions.utils';
import { getRead, getSignalKey, getWrite, unwrap } from '../../utils/signal-types/signal-types.utils';
import { visitTrackedCode } from '../../utils/tracked-code/tracked-code.utils';

/**
 * Tells whether a part of a new value is the previous one.
 */
type PreviousTest = (part: TSESTree.Node) => boolean;

/**
 * Reports an effect adding to a signal it reads (`total.set(total() + price())`): it depends on the signal, so whoever
 * writes it makes the effect add once more, while its own write does not run it again. `update` reads the previous value
 * without depending on it.
 *
 * After an `await` nothing is tracked, so the effect depends on the signal only when it read it before: there its own write,
 * no more part of the run, starts it again, each time, and so does `update`.
 *
 * The value may come through constants of the effect (`const previous = total(); total.set(previous + 1)`): one filled outside
 * it, or in `untracked`, makes it depend on nothing.
 *
 * N.B. Deliberate: only a value built from the previous one is reported. Bringing a signal back into its limits
 * (`if (page() > last()) page.set(last())`, `Math.min(page(), last())`, `index() % count()`, `flags() & mask`) must depend on
 * it, and gives the same value again. So does a copy written only when a condition asks for it
 * (`if (state().page !== page()) state.set({ ...state(), page: page() })`). Nor is a write after an `await` when a condition read the signal before it
 * (`if (left() > 0) { await second(); left.set(left() - 1); }`): it can stop the effect.
 */
export const noSelfWrite = createRule({
  name: 'no-self-write',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow an effect writing a signal with a value built from the one it reads' },
    messages: {
      selfWrite: 'The effect reads {{signal}} to write it: any other change of the signal runs the effect, which changes it once more, while its own write does not. Write it with {{signal}}.update(…), which reads the previous value without depending on it.',
      throughConstant: 'The effect reads {{signal}} into a constant to write it: any other change of the signal runs the effect, which changes it once more, while its own write does not. Write it with {{signal}}.update(…) and without the constant, or read the constant in untracked(() => …).',
      endless: 'The effect reads {{signal}} before an await and writes it after: that write runs the effect again, which writes it once more, without end. Read it before the await in untracked(() => …), or load the data with a resource.',
      useUpdate: 'Write it with update().'
    },
    hasSuggestions: true,
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const { sourceCode } = context;
    const services: RuleServices = { sourceCode, types: getParserServices(context) };
    return visitTrackedCode(services, (node, { kind, awaited, read }) => {
      const write = kind === 'effect' ? getWrite(node, services) : undefined;
      const key = write && getSignalKey(write.signal, services);
      if (!write || key === undefined) {
        return;
      }

      const { method } = write;
      const { callee, arguments: [argument] } = node as TSESTree.CallExpression;
      const before = awaited === 'never' ? undefined : read.get(key);
      const endless = before !== undefined && !before.some(previous => isCondition(previous, node, services));
      if (!argument || !endless && (awaited === 'always' || method === 'update')) {
        return;
      }

      const update = method === 'update' && isFunction(argument) ? argument : undefined;
      const parameter = update?.params[0];
      const previous = parameter?.type === AST_NODE_TYPES.Identifier ? parameter.name : undefined;
      const given = update?.body ?? argument;
      const value = resolveConstant(given, services);
      const isWritten = ({ range }: TSESTree.Node): boolean => range[0] >= given.range[0] && range[1] <= given.range[1];
      const reads = getPreviousValues(value, part => {
        const signal = getRead(part, services);
        // A constant may hold what the signal was outside the effect, or what it was after an `await`
        return signal ? getSignalKey(signal, services) === key && (isWritten(part) || !!read.get(key)?.includes(part)) : part.type === AST_NODE_TYPES.Identifier && part.name === previous;
      }, services, new Set());
      if (!reads.length || isLimited(value, reads, services) || isCopy(value, reads, services) && read.get(key)?.some(previous => isCondition(previous, node, services))) {
        return;
      }

      const signal = sourceCode.getText(write.signal);
      if (endless) {
        context.report({ node, messageId: 'endless', data: { signal } });
        return;
      }

      const direct = reads.every(isWritten);
      const used = new Set(sourceCode.getTokens(given).map(token => token.value));
      context.report({
        node,
        messageId: direct ? 'selfWrite' : 'throughConstant',
        data: { signal },
        // The function given to `update` cannot wait, and with the constant the effect would still depend on the signal
        suggest: !direct || used.has('await') ? [] : [{
          messageId: 'useUpdate',
          fix(fixer) {
            const { property, computed } = callee as TSESTree.MemberExpression;
            const start = given.range[0];
            const name = getFreeName(used);
            const text = reads.reduceRight((code, { range }) => `${code.slice(0, range[0] - start)}${name}${code.slice(range[1] - start)}`, sourceCode.getText(given));
            return [
              fixer.replaceText(property, computed ? '\'update\'' : 'update'),
              // Without the parentheses an object would be the body of the function
              fixer.replaceText(given, `${name} => ${text.startsWith('{') ? `(${text})` : text}`)
            ];
          }
        }]
      });
    });
  }
});

/**
 * Finds the reads of a signal a new value is built from: the ones an operator, a text, an array or an object takes. One
 * given to a function is left out, as the function may give the same value again. The constants are followed.
 *
 * @param node - The new value.
 * @param isPrevious - Tells a read of the signal.
 * @param services - The source and the types.
 * @param visited - The parts looked at so far, each once for all the paths: a constant may name itself, or another many times.
 * @returns The reads, in the order they are written.
 */
function getPreviousValues(node: TSESTree.Node, isPrevious: PreviousTest, services: RuleServices, visited: Set<TSESTree.Node>): readonly TSESTree.Node[] {
  const value = unwrap(node);
  switch (value.type) {
    case AST_NODE_TYPES.BinaryExpression:
      return [value.left, value.right].flatMap(part => getParts(part, isPrevious, services, visited));
    case AST_NODE_TYPES.UnaryExpression:
      return getParts(value.argument, isPrevious, services, visited);
    case AST_NODE_TYPES.TemplateLiteral:
      return value.expressions.flatMap(part => getParts(part, isPrevious, services, visited));
    case AST_NODE_TYPES.ArrayExpression:
      return value.elements.flatMap(part => part ? getParts(part.type === AST_NODE_TYPES.SpreadElement ? part.argument : part, isPrevious, services, visited) : []);
    case AST_NODE_TYPES.ObjectExpression:
      return value.properties.flatMap(part => getParts(part.type === AST_NODE_TYPES.SpreadElement ? part.argument : part.value, isPrevious, services, visited));
    default:
      return [];
  }
}

/**
 * Gives the parameter of the function given to `update` a name the new value does not use for something else.
 *
 * @param used - The words of the code of the new value.
 * @returns `previous`, with a number after it when the value names one already.
 */
function getFreeName(used: ReadonlySet<string>): string {
  let name = 'previous';
  for (let i = 2; used.has(name); i++) {
    name = `previous${i}`;
  }

  return name;
}

/**
 * Tells whether a new value is the previous one brought back into its limits by an operator that gives the same value when
 * it is applied again: `index() % count()`, `flags() & mask`, `flags() | bit`. Only the whole value is: anything added to
 * it changes it each time.
 *
 * @param node - The new value.
 * @param reads - The reads of the signal in it.
 * @param services - The source and the types.
 * @returns `true` when the only read is a side of the operator, the left one for `%`.
 */
function isLimited(node: TSESTree.Node, [read, ...others]: readonly TSESTree.Node[], services: RuleServices): boolean {
  const value = unwrap(node);
  if (value.type !== AST_NODE_TYPES.BinaryExpression || others.length) {
    return false;
  }

  const { operator } = value;
  const left = unwrap(value.left);
  // The remainder that is never negative: `(index() % count() + count()) % count()`
  if (operator === '%' && left.type === AST_NODE_TYPES.BinaryExpression && left.operator === '+') {
    const inner = unwrap(left.left);
    const count = services.sourceCode.getText(value.right);
    return inner.type === AST_NODE_TYPES.BinaryExpression && [left.right, inner.right].every(part => services.sourceCode.getText(part) === count) && isLimited(inner, [read], services);
  }

  return /^[%&|]$/.test(operator) && resolveConstant(value.left, services) === read || /^[&|]$/.test(operator) && resolveConstant(value.right, services) === read;
}

/**
 * Tells whether a new value is a copy of the previous one with other properties, none of them built from it:
 * `{ ...state(), page: page() }` gives the same properties when it is applied again.
 *
 * @param node - The new value.
 * @param reads - The reads of the signal in it.
 * @param services - The source and the types.
 * @returns `true` for an object that spreads the previous value, and names it nowhere else.
 */
function isCopy(node: TSESTree.Node, [read, ...others]: readonly TSESTree.Node[], services: RuleServices): boolean {
  const value = unwrap(node);
  if (value.type !== AST_NODE_TYPES.ObjectExpression || others.length) {
    return false;
  }

  const getWords = (part: TSESTree.Node): string => ` ${services.sourceCode.getTokens(part).map(token => token.value).join(' ')} `;
  const copied = value.properties.find(part => part.type === AST_NODE_TYPES.SpreadElement && resolveConstant(part.argument, services) === read) as TSESTree.SpreadElement | undefined;
  return copied !== undefined && !value.properties.some(part => part !== copied && getWords(part).includes(getWords(copied.argument)));
}

/**
 * Finds the reads of a signal in a part of a new value.
 *
 * @param node - The part.
 * @param isPrevious - Tells a read of the signal.
 * @param services - The source and the types.
 * @param visited - The parts looked at so far, each once for all the paths: a constant may name itself, or another many times.
 * @returns The part itself when it reads the signal, the reads it is built from otherwise.
 */
function getParts(node: TSESTree.Node, isPrevious: PreviousTest, services: RuleServices, visited: Set<TSESTree.Node>): readonly TSESTree.Node[] {
  const part = resolveConstant(node, services);
  if (visited.has(part)) {
    return [];
  }

  visited.add(part);
  return isPrevious(part) ? [part] : getPreviousValues(part, isPrevious, services, visited);
}

/**
 * Tells whether a read decides what the code does next: it is in the condition of an `if`, of a loop or of a `switch`, or in
 * the value of a variable that is (`const running = left() > 0; if (!running) return;`).
 *
 * @param read - The read of a signal, or of a variable.
 * @param write - The write of the signal. The variable whose value contains it, as `const stop = effect(…)`, is not followed.
 * @param services - The source and the types.
 * @param followed - The variables followed so far, each once for all the paths: they may name one another many times.
 * @returns `true` in a condition.
 */
function isCondition(read: TSESTree.Node, write: TSESTree.Node, services: RuleServices, followed: Set<TSESTree.Node> = new Set()): boolean {
  for (let node: TSESTree.Node | undefined = read; node?.parent; node = node.parent) {
    const parent: TSESTree.Node = node.parent;
    if ('test' in parent && parent.test === node || 'discriminant' in parent && parent.discriminant === node) {
      return true;
    }

    const holdsWrite = parent.range[0] <= write.range[0] && write.range[1] <= parent.range[1];
    if (parent.type === AST_NODE_TYPES.VariableDeclarator && !holdsWrite && !followed.has(parent)) {
      followed.add(parent);
      const references = services.sourceCode.getDeclaredVariables!(parent).flatMap(variable => variable.references);
      if (references.some(({ identifier }) => isCondition(identifier, write, services, followed))) {
        return true;
      }
    }
  }

  return false;
}
