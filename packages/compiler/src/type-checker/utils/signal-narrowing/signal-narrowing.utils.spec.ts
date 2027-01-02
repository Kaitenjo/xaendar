import { describe, expect, it } from 'vitest';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { TypeCheckContext } from '../../models/context/context';
import { declareNarrowedSignals, narrowSignals } from './signal-narrowing.utils';

/**
 * Narrows the signals of some conditions in a chain enclosed in `context`, whose branches read `reads`.
 */
const narrow = (conditions: string[], context: TypeCheckContext, isSwitch = false, reads: string[] = []) => {
  const chainContext = new TypeCheckContext(context);
  narrowSignals(conditions.map(condition => validateExpression(condition).node), '__if0', context, chainContext, isSwitch);
  // What the branches read
  reads.forEach(name => chainContext.getNarrowedSignal(name));
  const lines = declareNarrowedSignals(chainContext);
  return { lines: lines.map(({ text, mappings }) => [text, mappings]), chainContext };
};

describe('narrowSignals', () => {
  it('declares a constant, without mappings, for each signal the conditions call without arguments, once', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');
    context.addUnresolvableIdentifier('row', 'signal');

    const { lines, chainContext } = narrow(['user()?.name && row()', '!user()!'], context);

    expect(lines).toEqual([
      ['const __if0_user = root.user();', undefined],
      ['const __if0_row = row();', undefined]
    ]);
    expect(chainContext.getNarrowedSignal('user')).toBe('__if0_user');
    expect(chainContext.getNarrowedSignal('row')).toBe('__if0_row');
    expect(context.getNarrowedSignal('user')).toBeUndefined();
  });

  it('leaves out the calls of values, the calls with arguments and the signals read without being called', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');
    context.addUnresolvableIdentifier('field');

    expect(narrow(['isOpen() && field() && user(1) && take(user) && Date()'], context).lines).toEqual([]);
  });

  it('keeps the constant of a signal an enclosing chain narrows', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');
    context.addNarrowedSignal('user', { value: '__if5_user', reads: 0, lines: [] });

    const { lines, chainContext } = narrow(['user().active'], context);

    expect(lines).toEqual([]);
    expect(chainContext.getNarrowedSignal('user')).toBe('__if5_user');
  });

  it('declares a constant for the signal of an object, or for a member not known to be one, only when it is read again', () => {
    const store = '(root.store as Extract<typeof root.store, { user?: unknown }>).user()';

    expect(narrow(['store.user()'], new TypeCheckContext()).lines).toEqual([]);
    expect(narrow(['store.user()'], new TypeCheckContext(), false, ['store.user']).lines).toEqual([['// @ts-ignore', undefined], [`const __if0_store·user = ${store};`, undefined]]);
    expect(narrow(['store.user()', 'alias() || store.user().name'], new TypeCheckContext(), false, ['alias']).lines.map(([text]) => text)).toEqual([
      '// @ts-ignore', `const __if0_store·user = ${store};`,
      '// @ts-ignore', 'const __if0_alias = root.alias();'
    ]);
  });

  it('declares none for a path the conditions call a method of, but for a signal of the component in an @if', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');

    expect(narrow(['store.posts.hasValue() && store.posts()'], context, false, ['store.posts']).lines).toEqual([]);
    expect(narrow(['user.status() && user()'], context, false, ['user']).lines).toEqual([['const __if0_user = root.user();', undefined]]);
    expect(narrow(['user.status() && user()'], context, true, ['user']).lines).toEqual([]);
  });

  it('declares one for a signal of the component a @switch calls only when it is read again', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');

    expect(narrow(['user().kind'], context, true).lines).toEqual([]);
    expect(narrow(['user().kind'], context, true, ['user']).lines.map(([text]) => text)).toEqual(['// @ts-ignore', 'const __if0_user = root.user();']);
  });

  it('declares one for what a variable of the template or an import holds, none for a global', () => {
    const context = new TypeCheckContext();
    context.addUnresolvableIdentifier('row');
    context.addImportedIdentifier('store', 'store');

    expect(narrow(['row.user() && store.user() && Date.now()'], context, false, ['row.user', 'store.user', 'Date.now']).lines.map(([text]) => `${text}`).filter(text => text.startsWith('const'))).toEqual([
      'const __if0_row·user = (row as Extract<typeof row, { user?: unknown }>).user();',
      'const __if0_store·user = (store as Extract<typeof store, { user?: unknown }>).user();'
    ]);
  });
});
