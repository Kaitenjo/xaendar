import type { Identifier } from 'typescript';
import { describe, expect, it } from 'vitest';
import { validateExpression } from '../../parser/utils/expression-validator/expression-validator';
import { getRuntimeExpression, setRuntimeExpression } from './runtime-expression.utils';

describe('getRuntimeExpression', () => {
  it('gives what an identifier stands for, and nothing for another one written alike', () => {
    const [identifier, other] = [validateExpression('__0').node as Identifier, validateExpression('__0').node as Identifier];
    const held = { expression: validateExpression('a + b').node, deferred: true };
    setRuntimeExpression(identifier, held);

    expect(getRuntimeExpression(identifier)).toBe(held);
    expect(getRuntimeExpression(other)).toBeUndefined();
  });
});
