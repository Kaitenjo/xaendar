import { describe, expect, it } from 'vitest';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { resolveCaseValues } from './case-values.utils';

/**
 * Gives the spans of values written one after the other, separated by a comma and a space, from the offset 10.
 */
function spansOf(values: string[]): Array<{ start: number, end: number }> {
  let start = 10;
  return values.map(value => {
    const span = { start, end: start + value.length };
    start = span.end + 2;
    return span;
  });
}

describe('resolveCaseValues()', () => {
  it('keeps the literals as they are written, as a constant array reading no variable', () => {
    const values = ['1', '\'a\'', '-2'];

    expect(resolveCaseValues(values, spansOf(values), new GeneratorContext({} as ContextCache))).toEqual({ values: '[1, \'a\', -2]', constant: true, variables: undefined });
  });

  it('drops from the literals their TypeScript and their comments, which written as is would be in the code', () => {
    const values = ['\'a\'!', '1 // done\n', '/* first */ 2'];

    expect(resolveCaseValues(values, spansOf(values), new GeneratorContext({} as ContextCache))).toEqual({ values: '[\'a\', 1, 2]', constant: true, variables: undefined });
  });

  it('resolves the values reading names as any expression of the scope, with the variables they read', () => {
    const context = new GeneratorContext({} as ContextCache);
    context.addIdentifier('item', 'variable');
    context.addImportedIdentifier('Status', '__import_Status');
    const values = ['Status.Done', 'item', 'limit', '2'];

    expect(resolveCaseValues(values, spansOf(values), context)).toEqual({ values: '[__import_Status.Done, _read(context, 0, 5), this.limit, 2]', constant: false, variables: [0] });
  });

  it('resolves the values with the options given, the ones of the server', () => {
    const values = ['innerWidth'];

    expect(resolveCaseValues(values, spansOf(values), new GeneratorContext({} as ContextCache), { browserGlobals: 'globalThis' }).values).toBe('[globalThis.innerWidth]');
  });
});
