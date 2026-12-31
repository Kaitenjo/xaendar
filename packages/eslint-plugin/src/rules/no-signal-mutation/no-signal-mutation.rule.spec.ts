import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-signal-mutation', code).messages.map(([text]) => text);

describe('no-signal-mutation', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['items().push(1);', ['items().push(1)']],
    ['items.get().sort();', ['items.get().sort()']],
    ['items()[\'reverse\']();', ['items()[\'reverse\']()']],
    ['items()[0] = 1;', ['items()[0] = 1']],
    ['items()[0]++;', ['items()[0]++']],
    ['user().name = \'a\';', ['user().name = \'a\'']],
    ['user()!.address.city += \'b\';', ['user()!.address.city += \'b\'']],
    ['delete (user() as { name?: string }).name;', ['delete (user() as { name?: string }).name']],
    ['user().tags.pop();', ['user().tags.pop()']],
    ['Object.assign(user(), { name: \'a\' });', ['Object.assign(user(), { name: \'a\' })']],
    ['const map = signal(new Map<string, number>()); map().set(\'a\', 1);', ['map().set(\'a\', 1)']],
    ['const set = signal(new Set<number>()); set().add(1);', ['set().add(1)']],
    ['const date = signal(new Date()); date().setFullYear(1);', ['date().setFullYear(1)']],
    ['const pair = signal<[number, number]>([1, 2]); pair()[0] = 2;', ['pair()[0] = 2']],
    ['const list = items(); list.push(1);', ['list.push(1)']],
    ['const { length } = items(), city = user().address; city.city = \'\';', ['city.city = \'\'']],
    ['items.update(list => { list.push(1); return list; });', ['list.push(1)']],
    ['items.update(function (list) { return list.sort(); });', ['list.sort()']]
  ])('reports the value changed in place: %s', (code, reported) => {
    expect(report('const items = signal<number[]>([]); const user = signal({ name: \'\', tags: [\'a\'], address: { city: \'\' } }); ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['[...items()].sort();', []],
    ['items().slice().sort();', []],
    ['items().map(String);', []],
    ['items.set([1]);', []],
    ['let list = items(); list.push(1); list = [];', []],
    ['const { tags } = user(); tags.push(\'a\');', []],
    ['const add = (list: number[]) => list.push(1); add(items());', []],
    ['items().forEach(function (item, index, list) { list.push(1); });', []],
    ['let count = 0; count = 1; count++;', []],
    ['Object.assign({}, user());', []],
    ['Object.assign();', []],
    ['Object.keys(user());', []],
    ['items.update((list, ...rest: number[]) => { rest.push(1); return list; });', []],
    ['undeclared.push(1);', []],
    ['const list: number[] = list; list.push(1);', []],
    ['const list: number[] = other, other: number[] = list; list.push(1);', []],
    ['const store = { set: (list: number[]) => list }; store.set(items());', []],
    ['const own = { set(fn: (list: number[]) => unknown) { fn([]); } }; own.set(list => list.push(1));', []],
    ['items.set(((list: number[]) => list.concat(1))([]));', []],
    ['items();', []]
  ])('leaves out what changes nothing the signal holds: %s', (code, reported) => {
    expect(report('const items = signal<number[]>([]); const user = signal({ name: \'\', tags: [\'a\'], address: { city: \'\' } }); ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['const element = signal(document.body); element().title = \'a\';', []],
    ['class Store { public count = 0; } const store = signal(new Store()); store().count = 1;', []],
    ['const chart = signal({ options: { title: \'\' }, draw() { /**/ } }); chart().options.title = \'a\';', []]
  ])('leaves out what has a state of its own: %s', (code, reported) => {
    expect(report('' + code)).toEqual(reported);
  });

  it.each([
    ['const items = signal<number[]>([]); items().push(1);', 'items.set([...items(), item])'],
    ['const items = signal<number[]>([]); items()[0] = 1;', 'items.set(items().with(0, changed))'],
    ['const todos = signal([{ done: false }]), i = 0; todos()[i].done = true;', 'todos.set(todos().with(i, changed))'],
    ['const todos = signal([{ done: false }]); todos.update(list => { list[0].done = true; return list; });', 'todos.set(todos().with(0, changed))'],
    ['const user = signal({ name: \'\' }); user().name = \'a\';', 'user.set({ ...user(), name: value })'],
    ['const user = signal({ first: \'\' }); user()[\'first\'] = \'a\';', 'user.set({ ...user(), [\'first\']: value })'],
    ['const user = signal({ name: \'\' }); Object.assign(user(), { name: \'a\' });', 'user.set({ ...user(), name: value })'],
    ['const user = signal({ tags: [\'a\'] }); user().tags.push(\'b\');', 'user.set({ ...user(), tags: value })'],
    ['const user = signal({ address: { city: \'\' } }), { address } = user(), own = user().address; own.city = address.city;', 'user.set({ ...user(), address: value })'],
    ['const map = signal(new Map<string, number>()); map().set(\'a\', 1);', 'map.set(new Map(map()).set(key, value))'],
    ['const set = signal<Set<number> | undefined>(new Set()); set()!.add(1);', 'set.set(new Set(set()).add(item))'],
    ['const date = signal(new Date()); date().setHours(1);', 'date.set(new Date(date()))']
  ])('tells how to write the new value of the signal: %s', (code, example) => {
    expect(lint('no-signal-mutation', code).messages[0][1]).toContain(`as in ${example}.`);
  });

  it.each([
    'const items = computed(() => [1]); items().push(1);',
    'class Panel extends CustomElement { @Property() accessor items!: InputSignal<number[]>; public add() { this.items().push(1); } }'
  ])('gives no example of a write for a signal that cannot be written: %s', code => {
    const [[, message]] = lint('no-signal-mutation', code).messages;
    expect(message).toContain('Have the code writing that value write a new one.');
    expect(message).not.toContain('.set(');
  });
});
