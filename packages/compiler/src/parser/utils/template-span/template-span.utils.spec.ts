import type { BinaryExpression } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { validateExpression } from '../expression-validator/expression-validator';
import { getTemplateSpan } from './template-span.utils';

describe('getTemplateSpan()', () => {
  it('locates any node of an expression validated with its offset', () => {
    const { node } = validateExpression('user.name + 1', 10);

    expect(getTemplateSpan(node)).toEqual({ start: 10, end: 23 });
    expect(getTemplateSpan((node as BinaryExpression).left)).toEqual({ start: 10, end: 19 });
  });

  it('does not locate an expression validated without offset', () => {
    expect(getTemplateSpan(validateExpression('user').node)).toBeUndefined();
  });

  it('gives the span of a node another copy of the compiler validated, as the one of the language server for an extension', async () => {
    vi.resetModules();
    const copy = await import('./template-span.utils');

    expect(copy.getTemplateSpan).not.toBe(getTemplateSpan);
    expect(copy.getTemplateSpan(validateExpression('user', 10).node)).toEqual({ start: 10, end: 14 });
  });
});
