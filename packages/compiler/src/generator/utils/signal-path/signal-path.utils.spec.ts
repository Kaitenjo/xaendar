import { describe, expect, it } from 'vitest';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { collectGuardedPaths, findRepeatedReads, fromSignalConstant, getSignalPath, toSignalConstant } from './signal-path.utils';

const parse = (source: string) => validateExpression(source).node;

describe('getSignalPath', () => {
  it('returns the path a call without arguments calls, and the name it starts with', () => {
    const user = getSignalPath(parse('user()'))!;
    expect([user.text, user.head.text, user.call.getText()]).toEqual(['user', 'user', 'user()']);
    const member = getSignalPath(parse('store.users.current()'))!;
    expect([member.text, member.head.text]).toEqual(['store.users.current', 'store']);
  });

  it.each(['isOpen()', 'store.issue()', 'store.hash()', 'store.isOpen.value()'])('returns the path of %s, which asks nothing of an object', source => {
    expect(getSignalPath(parse(source))?.text).toBe(source.slice(0, -2));
  });

  it.each(['user', 'user(1)', 'user?.()', 'store?.user()', 'store.items[0].user()', 'store().user()', 'posts.hasValue()', 'store.session.isOpen()'])('returns nothing for %s', source => {
    expect(getSignalPath(parse(source))).toBeUndefined();
  });
});

describe('toSignalConstant', () => {
  it('writes a name of JavaScript the path is read back from', () => {
    expect(toSignalConstant('__if12', 'store.users.current')).toBe('__if12_store·users·current');
    expect(fromSignalConstant('store·users·current')).toBe('store.users.current');
    expect(() => new Function('const __if12_store·users = 1;')).not.toThrow();
  });
});

describe('collectGuardedPaths', () => {
  it('collects the paths a method is called on', () => {
    const guarded = new Set<string>();
    collectGuardedPaths(parse('posts.hasValue() && store.list.error() && f(item.a()[0].b())'), guarded);

    expect([...guarded]).toEqual(['posts', 'store.list', 'item']);
  });
});

describe('findRepeatedReads', () => {
  it.each([
    ['user() ? user().name : \'\'', ['user']],
    ['a ? user() : user().name', ['user']],
    ['!user() || user().name', ['user']],
    ['user()?.name ?? user()', ['user']],
    ['store.user() && f(store.user().name, count()) && count()', ['count']],
    ['a() && b() && a().c + b().d', ['a', 'b']],
    ['user() + user()', []],
    ['f(user() ? user().name : 1)', []],
    ['user() ? 1 : 2', []],
    ['user() ? user : null', []],
    ['posts.hasValue() && posts() ? posts()[0] : 1', []]
  ])('finds the signals several operands of %s call', (source, paths) => {
    expect(findRepeatedReads(parse(source)).map(({ text }) => text)).toEqual(paths);
  });
});
