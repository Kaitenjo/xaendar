// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { describeValue, readPath, toJson, toKey, toText } from './describe-value.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core/devtools');
const { computed, signal } = await import('@xaendar/reactivity');

class Cart {
  public readonly items = [1, 2];
  public get total(): number {
    throw new Error('never read');
  }
}

const describeAt = (value: unknown, ...expanded: string[][]) => describeValue(core, value, [], new Set(expanded.map(toKey)));

describe('describeValue()', () => {
  it('describes the values without members by their type', () => {
    expect([1, 'a', true, 2n, Symbol('s'), null, undefined, Math.max, () => 1].map(value => {
      const { type, text, expandable } = describeAt(value);
      return [type, text, expandable];
    })).toEqual([
      ['number', '1', false], ['string', '"a"', false], ['boolean', 'true', false], ['bigint', '2n', false], ['symbol', 'Symbol(s)', false],
      ['null', 'null', false], ['undefined', 'undefined', false], ['function', 'ƒ max()', false], ['function', 'ƒ ()', false]
    ]);
  });

  it('describes an object by its class and its first members', () => {
    expect([[1], new Map([[1, 2]]), new Set([1]), new Error('no'), new Date(0), new Date(NaN), document.createElement('p'), document, {}, Object.create(null), new Cart(), { a: 1, b: { c: 1 }, d: new Cart(), e: [], f: 1 }, signal(1)].map(value => toText(value, core)))
      .toEqual(['Array(1)', 'Map(1)', 'Set(1)', 'Error: no', '1970-01-01T00:00:00.000Z', 'Invalid Date', '<p>', '#document', '{}', '{}', 'Cart { items: Array(2) }', '{ a: 1, b: {…}, d: Cart, e: Array(0), … }', '(signal)']);
    expect(toText('a'.repeat(500), core)).toHaveLength(200);
  });

  it('gives the members of what is expanded alone, never calling a getter', () => {
    const value = { get late() { throw new Error('never read'); }, cart: new Cart() };
    expect(describeAt(value)).toEqual({ type: 'object', text: '{ late: (getter), cart: Cart }', expandable: true });
    expect(describeAt(value, [], ['cart'])).toMatchObject({
      more: 0,
      entries: [{ name: 'late', value: { type: 'function', text: '(getter)', expandable: false } }, { name: 'cart', value: { entries: [{ name: 'items', value: { text: 'Array(2)' } }] } }]
    });
    expect(describeAt(new Map<unknown, number>([['a', 1], [{}, 2]]), []).entries!.map(({ name }) => name)).toEqual(['a', '#1']);
    expect(describeAt(new Set(['a']), []).entries!.map(({ name }) => name)).toEqual(['0']);
    expect(describeAt(document.body, [])).toEqual({ type: 'object', text: '<body>', expandable: false });
  });

  it('cuts the names, however long, following each to its member', () => {
    const long = 'x'.repeat(100_000);
    const fn = Object.defineProperty(() => 1, 'name', { value: long });
    const LongMap = Object.defineProperty(class extends Map { }, 'name', { value: long });
    expect([fn, Symbol(long), new LongMap(), { [long]: 1 }].map(value => toText(value, core).length)).toEqual([200, 200, 200, 200]);

    const other = `${long}y`;
    for (const value of [new Map([['a', 0], [long, 1], [other, 2]]), { a: 0, [long]: 1, [other]: 2 }]) {
      const names = describeAt(value, []).entries!.map(({ name }) => name);
      expect(names).toEqual(['a', `${'x'.repeat(199)}… #1`, `${'x'.repeat(199)}… #2`]);
      expect(names.map(name => readPath(core, value, [name]))).toEqual([0, 1, 2]);
    }
  });

  it('sends a part of the members of a long list', () => {
    const { entries, more } = describeAt(Array.from({ length: 150 }, (_value, index) => index), []);
    expect([entries!.length, more]).toEqual([100, 50]);
  });

  it('reads only the members it sends of a value holding many', () => {
    const samples = new Float32Array(1_000_000);
    const read = vi.fn((list: readonly number[], index: string | symbol) => Reflect.get(list, index) as unknown);
    const list = new Proxy<readonly number[]>(Array(1000).fill(7), { get: read });
    const names = vi.spyOn(Object, 'getOwnPropertyDescriptor');
    expect(describeAt(samples)).toEqual({ type: 'object', text: 'Float32Array(1000000)', expandable: true });
    expect(describeAt(list)).toEqual({ type: 'object', text: 'Array(1000)', expandable: true });
    expect(read.mock.calls.filter(([, index]) => index !== 'length' && typeof index === 'string')).toEqual([]);
    expect(describeAt(Object.fromEntries(Array.from({ length: 500 }, (_value, index) => [`key${index}`, index]))).text).toBe('{ key0: 0, key1: 1, key2: 2, key3: 3, … }');
    expect(names).toHaveBeenCalledTimes(4);
    names.mockRestore();

    const { entries, more } = describeAt(samples, []);
    expect([entries!.length, entries![0], more]).toEqual([100, { name: '0', value: { type: 'number', text: '0', expandable: false } }, 999_900]);
    expect(describeAt(new Map(Array.from({ length: 150 }, (_value, index) => [index, index])), [])).toMatchObject({ text: 'Map(150)', more: 50 });
    expect(toText(new DataView(new ArrayBuffer(8)), core)).toBe('DataView {}');
    expect(readPath(core, samples, ['1'])).toBe(0);
  });

  it('describes a signal by what it holds, and a computed one that throws by its error', () => {
    expect(describeAt(signal(5))).toMatchObject({ type: 'number', text: '5' });
    expect(describeAt(signal(signal(5)))).toEqual({ type: 'signal', text: '(signal)', expandable: false });
    expect(describeAt(computed(() => { throw new Error('no'); }))).toEqual({ type: 'error', text: 'Error: no', expandable: false });
    expect(describeAt({ count: signal(5) }, []).entries).toMatchObject([{ name: 'count', value: { text: '5' } }]);
    expect(describeAt(new Error('no')).type).toBe('error');
  });

  it('does not fail on an object refusing to be read', () => {
    const refusing = new Proxy({}, { ownKeys: () => { throw new Error('no'); } });
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    for (const value of [refusing, revoked, signal(revoked)]) {
      expect(describeAt(value)).toEqual({ type: 'object', text: '(unreadable)', expandable: false });
      expect(toJson(() => value)).toBeUndefined();
    }

    expect(toText({ revoked }, core)).toBe('{ revoked: (unreadable) }');
    expect(toText(Object.create(Object.create(null) as object), core)).toBe('{}');
  });

  it('does not write as text what a proxy of a function gives as its name, which would call it', () => {
    const call = vi.fn();
    const remote: () => void = new Proxy(call, { get: () => remote });
    expect(describeAt(remote)).toEqual({ type: 'function', text: 'ƒ ()', expandable: false });
    expect(call).not.toHaveBeenCalled();
  });
});

describe('readPath()', () => {
  it('follows the members, through the signals', () => {
    expect(readPath(core, signal({ list: signal([{ a: 1 }]) }), ['list', '0', 'a'])).toBe(1);
    expect(readPath(core, { a: 1 }, ['a', 'b'])).toBeUndefined();
    expect(readPath(core, { a: 1 }, ['c'])).toBeUndefined();
  });
});

describe('toJson()', () => {
  it('gives nothing for a value holding a signal, which its text would replace with a value', () => {
    expect(toJson(() => ({ count: signal(1) }))).toBeUndefined();
  });

  it('gives the JSON of what goes through it unchanged alone', () => {
    const cycle: Record<string, unknown> = {};
    cycle['self'] = cycle;
    expect([1, 'a', true, null, [1, { a: [] }], Object.create(null)].map(value => toJson(() => value))).toEqual(['1', '"a"', 'true', 'null', '[1,{"a":[]}]', '{}']);
    expect([undefined, NaN, 1n, () => 1, new Cart(), new Date(), cycle, { get a() { return 1; } }, { a: undefined }, Array(200).fill(1)].map(value => toJson(() => value))).toEqual(Array(10).fill(undefined));
  });

  it('gives none for a value too long to be edited', () => {
    expect(toJson(() => 'a'.repeat(9_998))).toHaveLength(10_000);
    const row = Array(100).fill(1000);
    expect(['a'.repeat(9_999), 'a'.repeat(20_000), Array(30).fill(row), Array(100).fill(Array(100).fill(row)), new Uint8Array(2)].map(value => toJson(() => value))).toEqual(Array(5).fill(undefined));
  });
});
