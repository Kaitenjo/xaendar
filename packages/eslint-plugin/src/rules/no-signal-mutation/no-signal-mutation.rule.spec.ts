import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-signal-mutation', code).messages.map(([text]) => text);

/**
 * Signals holding lists, for the code changing their items.
 */
const ITEMS = 'type Todo = { id: number; done: boolean; note?: string; tags: string[] }; const id = 1, todos = signal<Todo[]>([]), maybe = signal<Todo[] | undefined>(undefined), map = signal(new Map<number, Todo>()), user = signal({ list: [] as Todo[] }), grid = signal<number[][]>([]), cells = signal<{ on: boolean }[][]>([]); ';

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
    ['todos().find(todo => todo.id === id)!.done = true;', ['todos().find(todo => todo.id === id)!.done = true']],
    ['const todo = todos().find(todo => todo.id === id); if (todo) { todo.done = !todo.done; }', ['todo.done = !todo.done']],
    ['todos().findLast(todo => todo.done)!.tags.push(\'a\');', ['todos().findLast(todo => todo.done)!.tags.push(\'a\')']],
    ['todos().at(-1)!.done = true;', ['todos().at(-1)!.done = true']],
    ['map().get(id)!.done = true;', ['map().get(id)!.done = true']],
    ['todos().forEach(todo => { todo.done = true; });', ['todo.done = true']],
    ['todos().forEach(function (todo) { delete todo.note; });', ['delete todo.note']],
    ['for (const todo of todos()) { todo.done = true; }', ['todo.done = true']],
    ['for (const todo of maybe() ?? []) { todo.done = true; }', ['todo.done = true']],
    ['(maybe() || []).forEach(todo => { todo.done = true; });', ['todo.done = true']],
    ['todos.update(list => { list.find(todo => todo.done)!.done = false; return list; });', ['list.find(todo => todo.done)!.done = false']],
    ['todos.update(list => list.map(todo => { todo.done = true; return todo; }));', ['todo.done = true']],
    ['todos().filter(todo => todo.done).forEach(todo => todo.tags.push(\'a\'));', ['todo.tags.push(\'a\')']],
    ['const some = todos().filter(todo => todo.done); some.forEach(todo => { todo.done = false; });', ['todo.done = false']],
    ['const some = [...todos()]; some[0].done = true; todos.set(some);', ['some[0].done = true']],
    ['Object.assign(todos().find(todo => todo.done)!, { done: false });', ['Object.assign(todos().find(todo => todo.done)!, { done: false })']],
    ['user().list.find(todo => todo.done)!.done = false;', ['user().list.find(todo => todo.done)!.done = false']]
  ])('reports an item of the value changed in place: %s', (code, reported) => {
    expect(report(ITEMS + code)).toEqual(reported);
  });

  it.each([
    'todos().map(todo => ({ ...todo })).forEach(todo => { todo.done = true; });',
    'structuredClone(todos()).forEach(todo => { todo.done = true; });',
    'const some = [...todos()]; some.push({ id, done: true, tags: [] }); todos.set(some);',
    'const some = [...todos(), ...todos()]; some[0].done = true;',
    'const some = [todos()[0]]; some[0].done = true;',
    'todos().filter(todo => todo.done).sort((a, b) => a.id - b.id);',
    'todos().reduce((sum, todo) => { sum.n += todo.id; return sum; }, { n: 0 });',
    'todos.update(list => list.map(todo => ({ ...todo, done: true })));',
    'const next = todos().map(todo => todo.done ? { ...todo } : todo); next[0].done = true;',
    'todos.update(list => { const next = [...list]; next[0] = { ...next[0], done: true }; return next; });',
    'todos.update(list => list.map(todo => { todo = { ...todo }; todo.done = true; return todo; }));',
    'todos.update(list => { list = [...list]; list.push({ id, done: true, tags: [] }); return list; });',
    'const next = [...todos()]; next[0] = { ...next[0] }; next[0].done = true;',
    'const next = grid().slice(); next.splice(0, 1, [...next[0]]); next[0][0] = 1;',
    'const toggle = (todo: Todo) => { todo.done = true; }; toggle(todos()[0]);',
    'for (let todo of todos()) { todo.done = true; todo = todos()[0]; }',
    'for (const { tags } of todos()) { tags.push(\'a\'); }',
    'for (const key in todos()[0]) { (key as unknown as Todo).done = true; }',
    'for (const todo of new Set(todos())) { todo.done = true; }',
    'map().forEach(todo => { todo.done = true; });',
    'const own = { at: (i: number) => ({ done: i > 0 }) }; own.at(1).done = true;',
    'const own = { at: (i: number) => ({ done: i > 0 }) }, other = signal(own); other().at(1).done = true;',
    'todos().at().done = true;',
    'todos.set((list: Todo[]) => { list[0].done = true; });',
    'const name = \'forEach\' as string; todos()[name]((todo: Todo) => { todo.done = true; }); (todos()[name]() as Todo[])[0].done = true;',
    'const make = (): Todo[] => []; make()[0].done = true;',
    'const loop: Todo[] = [...loop]; loop[0].done = true;',
    'const name = \'push\' as string, next = [...todos()].map(todo => ({ ...todo })); next[name as \'push\'](); next[0].done = true;',
    'const loop = loop.find((todo: Todo) => todo.done); loop.done = true;',
    'for (const loop of [...loop]) { loop.done = true; }',
    'class Row { public done = false; } const rows = signal<Row[]>([]); rows().forEach(row => { row.done = true; });',
    'const elements = signal<HTMLElement[]>([]); elements().find(({ id }) => id)!.title = \'a\'; for (const element of elements()) { element.hidden = true; }'
  ])('leaves out a copy of the items, and what it cannot follow: %s', code => {
    expect(report(ITEMS + code)).toEqual([]);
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
    ['const date = signal(new Date()); date().setHours(1);', 'date.set(new Date(date()))'],
    [ITEMS + 'user().list.find(todo => todo.done)!.done = false;', 'user.set({ ...user(), list: value })']
  ])('tells how to write the new value of the signal: %s', (code, example) => {
    expect(lint('no-signal-mutation', code).messages[0][1]).toContain(`as in ${example}.`);
  });

  it.each([
    ['todos().find(todo => todo.done)!.done = false;', 'todos.set(todos().map(item => item === found ? { ...item, done: value } : item))'],
    ['todos().filter(todo => todo.done)[0].done = false;', 'todos.set(todos().map(item => item === found ? { ...item, done: value } : item))'],
    ['todos().toReversed().at(0)![\'done\'] = false;', 'todos.set(todos().map(item => item === found ? { ...item, [\'done\']: value } : item))'],
    ['Object.assign(todos().find(todo => todo.done)!, { done: false });', 'todos.set(todos().map(item => item === found ? changed : item))'],
    ['todos().at(-1)!.done = true;', 'todos.set(todos().with(-1, changed))'],
    ['todos().forEach(todo => { todo.done = true; });', 'todos.set(todos().map(item => ({ ...item, done: value })))'],
    ['map().get(id)!.done = true;', 'map.set(new Map(map()).set(id, changed))'],
    ['for (const row of grid()) { row[0] = 1; }', 'grid.set(grid().map(item => changed))'],
    ['grid().find(row => row.length)!.push(1);', 'grid.set(grid().map(item => item === found ? changed : item))'],
    ['cells().forEach(row => row.forEach(cell => { cell.on = true; }));', 'cells.set(cells().map(item => changed))']
  ])('tells that a new list needs a copy of the item, and how to write it: %s', (code, example) => {
    const [[, message]] = lint('no-signal-mutation', ITEMS + code).messages;
    expect(message).toContain('so its row of a @for stays as it was');
    expect(message).toContain(`as in ${example}.`);
  });

  it.each([
    'const items = computed(() => [1]); items().push(1);',
    ITEMS + 'const done = computed(() => todos().filter(todo => todo.done)); done()[0].done = false; ',
    ITEMS + 'const done = computed(() => todos().filter(todo => todo.done)); for (const todo of done()) { todo.done = false; }',
    'class Panel extends CustomElement { @Property() accessor items!: InputSignal<number[]>; public add() { this.items().push(1); } }'
  ])('gives no example of a write for a signal that cannot be written: %s', code => {
    const [[, message]] = lint('no-signal-mutation', code).messages;
    expect(message).toContain('Have the code writing that value write a new one.');
    expect(message).not.toContain('.set(');
  });
});
