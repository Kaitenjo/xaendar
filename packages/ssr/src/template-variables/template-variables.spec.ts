// @vitest-environment happy-dom
import type { _Context } from '@xaendar/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/*
  The end-to-end specs of the variables of the templates (the ones of a @for, the @let, the parameters of a template),
  rendered in the browser: templates compiled by the compiler, rendered by the runtime of core, beside the end-to-end
  specs of the rendering on the server and of the hydration. The variables are values: a binding reading only them is
  not an effect, and runs again when its scope is refreshed.
*/
const core = await import('@xaendar/core');
const { signal } = await import('@xaendar/reactivity');
const { compile } = await import('@xaendar/compiler');
type ContextCache = import('@xaendar/compiler').ContextCache;
const { CustomElement, _defineRender } = core;

/**
 * The scopes a scope holds in its containers, groups of three slots from the one its layout (slot `LAYOUT`, 4) gives to
 * the end: the first one holds a scope, `null`, a branch rendered inline, or, for a `@for`, whose keys are in the
 * second one, the scopes of its rows.
 */
function childrenOf(context: _Context): _Context[] {
  const children = new Array<_Context>();
  for (let i = context[4].containers ?? context.length; i < context.length; i += 3) {
    const content = context[i] as _Context | _Context[] | null;
    if (Array.isArray(context[i + 1])) {
      children.push(...content as _Context[]);
    } else if (Array.isArray(content)) {
      children.push(content as _Context);
    }
  }

  return children;
}

/**
 * The branches rendered inline into a scope, which the first slot of the container of their block holds: an object,
 * where a scope or the rows of a `@for` are arrays.
 */
function inlineOf(context: _Context): object[] {
  const branches = new Array<object>();
  for (let i = context[4].containers ?? context.length; i < context.length; i += 3) {
    const content = context[i];
    if (content && !Array.isArray(content)) {
      branches.push(content);
    }
  }

  return branches;
}

/**
 * The nodes a scope tracks, the slots from the one its layout (slot `LAYOUT`, 4) gives to its first container.
 */
const nodesOf = (context: _Context): Node[] => context.slice(context[4].nodes, context[4].bindings ?? context[4].containers).filter(Boolean) as Node[];


/*
  happy-dom has no moveBefore: it moves the node as insertBefore does, in an element and in a shadow root
*/
const moveBefore = {
  moveBefore(this: Node, node: Node, child: Node | null) {
    Node.prototype.insertBefore.call(this, node, child);
  }
};
Object.assign(Element.prototype, moveBefore);
Object.assign(ShadowRoot.prototype, moveBefore);

const helpers: Record<string, unknown> = Object.assign({}, core);

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

const cache = {
  getOrInsert: async () => ({ type: 'directive', properties: new Map() }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Waits for the microtasks running the effects, and for the ones they schedule.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

let run = 0;

/**
 * The number of watchers created, one per effect.
 */
let watchers = 0;
const Watcher = Signal.subtle.Watcher;
Signal.subtle.Watcher = class extends Watcher {
  constructor(notify: () => void) {
    super(notify);
    watchers++;
  }
};

type Row = { id: number, name: string, [key: string]: unknown };

/**
 * Compiles a template, renders it in a component of a class extending `Base`, and returns the element, its shadow root
 * and the watchers its render created.
 */
async function mount<Component extends InstanceType<typeof CustomElement>>(template: string, Base: new () => Component, signals: string[]): Promise<{ element: Component, root: ShadowRoot, effects: number }> {
  const render = evaluate(await compile(template, { signals, cache }));
  const Klass = class extends (Base as unknown as typeof CustomElement) { };
  _defineRender(Klass, render as never);
  const tag = `x-variables-${run++}`;
  customElements.define(tag, Klass);
  const before = watchers;
  const element = document.createElement(tag) as unknown as Component;
  document.body.appendChild(element as unknown as Node);
  return { element, root: (element as unknown as HTMLElement).shadowRoot!, effects: watchers - before };
}

const texts = (root: ParentNode, selector: string) => Array.from(root.querySelectorAll(selector)).map(node => node.textContent);

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the variables of a template', () => {
  it('renders the bindings reading only variables without effects, and updates them when a row is reused for another item', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', kind: 'x' }, { id: 2, name: 'b', kind: 'y' }]);
    }
    const { element, root, effects } = await mount('@for (row of rows(); track row.id) {<p class="{row.kind}">{ row.name }</p>}', Rows, ['rows']);

    // The @for reads the signal: its rows read only their variables
    expect(effects).toBe(1);
    expect(texts(root, 'p')).toEqual(['a', 'b']);

    const before = watchers;
    element.rows.set([{ id: 1, name: 'c', kind: 'z' }, { id: 2, name: 'b', kind: 'y' }]);
    await flush();

    expect(texts(root, 'p')).toEqual(['c', 'b']);
    expect(root.querySelector('p')!.getAttribute('class')).toBe('z');
    expect(watchers).toBe(before);
  });

  it('renders the children of the elements of a row in the context of the row, updating their bindings when the row is reused for another item', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }, { id: 2, name: 'b' }]);
    }
    const { element, root } = await mount('<table><tbody>@for (row of rows(); track row.id) {<tr><td><span title="{row.name}">{ row.name }</span></td></tr>}</tbody></table>', Rows, ['rows']);
    const rendered = (element as unknown as { _xdContext: _Context })._xdContext;
    // The rows are the only contexts inside the root: the elements of a row open none
    expect(childrenOf(rendered)).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      expect(childrenOf(childrenOf(rendered)[i])).toHaveLength(0);
      expect(nodesOf(childrenOf(rendered)[i])).toHaveLength(1);
    }

    element.rows.set([{ id: 1, name: 'c' }, { id: 2, name: 'b' }]);
    await flush();

    expect(texts(root, 'span')).toEqual(['c', 'b']);
    expect(root.querySelector('span')!.getAttribute('title')).toBe('c');
  });

  it('updates a binding reading a variable and a signal of the component, when the row is reused and when the signal changes', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }]);
      public suffix = signal('!');
    }
    const { element, root, effects } = await mount('@for (row of rows(); track row.id) {<p>{ `${row.name}${suffix()}` }</p>}', Rows, ['rows', 'suffix']);
    expect(effects).toBe(2);

    element.suffix.set('?');
    await flush();
    expect(texts(root, 'p')).toEqual(['a?']);

    element.rows.set([{ id: 1, name: 'b' }]);
    await flush();
    expect(texts(root, 'p')).toEqual(['b?']);

    element.suffix.set('.');
    await flush();
    expect(texts(root, 'p')).toEqual(['b.']);
  });

  it('updates only the binding reading a signal of the component when it changes, without refreshing any scope', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }, { id: 2, name: 'b' }]);
      public flag = signal('on');
      public reads = 0;
      public seen(row: Row): number {
        this.reads++;
        return row.id;
      }
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) {<p>{ row.id === 2 ? flag() : row.name }</p><i>{ seen(row) }</i>}', Rows, ['rows', 'flag']);
    element.reads = 0;

    element.flag.set('off');
    await flush();

    expect(texts(root, 'p')).toEqual(['a', 'off']);
    // A refresh of a row would run again the binding reading only its variables
    expect(element.reads).toBe(0);
  });

  it('makes a binding an effect while a variable leads it to read a signal, and a plain binding again, without losing updates', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', live: false }]);
      public clock = signal(1);
    }
    const { element, root, effects } = await mount('@for (row of rows(); track row.id) {<p>{ row.live ? clock() : row.name }</p>}', Rows, ['rows', 'clock']);
    expect(effects).toBe(1);

    element.rows.set([{ id: 1, name: 'a', live: true }]);
    await flush();
    expect(texts(root, 'p')).toEqual(['1']);

    element.clock.set(2);
    await flush();
    expect(texts(root, 'p')).toEqual(['2']);

    element.rows.set([{ id: 1, name: 'b', live: false }]);
    await flush();
    expect(texts(root, 'p')).toEqual(['b']);

    element.clock.set(3);
    await flush();
    expect(texts(root, 'p')).toEqual(['b']);
  });

  it('selects again the branch of an @if and the case of a @switch, and reconciles a @for, reading a variable of the row', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', done: false, kind: 'a', tags: ['x', 'y'] }]);
    }
    const template = [
      '@for (row of rows(); track row.id) {',
      '@if (row.done) {<b>done</b>} @else {<i>todo</i>}',
      '@switch (row.kind) { @case (\'a\') {<u>A</u>} @default {<s>other</s>} }',
      '<ul>@for (tag of row.tags; track tag) {<li>{ `${tag}-${row.name}` }</li>}</ul>',
      '}'
    ].join('');
    const { element, root } = await mount(template, Rows, ['rows']);
    expect(texts(root, 'b, i, u, s')).toEqual(['todo', 'A']);
    expect(texts(root, 'li')).toEqual(['x-a', 'y-a']);

    const [x] = Array.from(root.querySelectorAll('li'));
    element.rows.set([{ id: 1, name: 'b', done: true, kind: 'c', tags: ['z', 'x'] }]);
    await flush();

    expect(texts(root, 'b, i, u, s')).toEqual(['done', 'other']);
    expect(texts(root, 'li')).toEqual(['z-b', 'x-b']);
    // The row of the tag kept is reused, updated with the variable of the enclosing row
    expect(root.querySelectorAll('li')[1]).toBe(x);
  });

  it('selects the case of a @switch whose values read a variable of the row or a member, again when they change', async () => {
    class Rows extends CustomElement {
      public items = signal(['x', 'y']);
      public selected = signal('y');
      public fallback = 'x';
    }
    const template = [
      '@for (item of items(); track item) {',
      '@switch (selected()) { @case (item) {<b>{ item }</b>} @case (fallback) {<u>{ item }</u>} @default {<i>{ item }</i>} }',
      '<p @switch (selected()) { @case (item) { title="on" } }></p>',
      '}'
    ].join('');
    const { element, root } = await mount(template, Rows, ['items', 'selected']);
    const cases = () => Array.from(root.querySelectorAll('b, u, i')).map(node => `${node.localName}:${node.textContent}`);
    expect(cases()).toEqual(['i:x', 'b:y']);
    expect(Array.from(root.querySelectorAll('p')).map(p => p.title)).toEqual(['', 'on']);

    element.items.set(['y', 'z']);
    await flush();
    expect(cases()).toEqual(['b:y', 'i:z']);
    expect(Array.from(root.querySelectorAll('p')).map(p => p.title)).toEqual(['on', '']);

    element.selected.set('x');
    await flush();
    expect(cases()).toEqual(['u:y', 'u:z']);
  });

  it('refreshes the content of a block reading a signal when the variable of the row it reads changes', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }]);
      public shown = signal(true);
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) {@if (shown()) {<p>{ row.name }</p>}}', Rows, ['rows', 'shown']);

    element.rows.set([{ id: 1, name: 'b' }]);
    await flush();
    expect(texts(root, 'p')).toEqual(['b']);

    element.shown.set(false);
    await flush();
    element.shown.set(true);
    await flush();
    expect(texts(root, 'p')).toEqual(['b']);
  });

  it('applies the branch of a conditional binding of a tag reading a variable of the row', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', active: false }]);
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) {<p @if (row.active) { class="on" } title="{row.name}">x</p>}', Rows, ['rows']);
    expect(root.querySelector('p')!.hasAttribute('class')).toBe(false);

    element.rows.set([{ id: 1, name: 'b', active: true }]);
    await flush();

    expect(root.querySelector('p')!.getAttribute('class')).toBe('on');
    expect(root.querySelector('p')!.getAttribute('title')).toBe('b');
  });

  it('computes a @let reading a signal, a @let reading a variable and a literal @let, and updates what reads them', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }]);
    }
    const template = [
      '@let count = rows().length;',
      '@let size = 3;',
      '@for (row of rows(); track row.id) {@let label = `${row.name}:${count}`;<p>{ label }</p>}',
      '<span>{ `${count}/${size}` }</span>'
    ].join('');
    const { element, root } = await mount(template, Rows, ['rows']);
    expect(texts(root, 'p, span')).toEqual(['a:1', '1/3']);

    element.rows.set([{ id: 1, name: 'b' }, { id: 2, name: 'c' }]);
    await flush();

    expect(texts(root, 'p, span')).toEqual(['b:2', 'c:2', '2/3']);
  });

  it('renders a template several times, updating the parameters of each instance', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }, { id: 2, name: 'b' }]);
      public heading = signal('t');
    }
    const template = [
      '<template item(value: string, mark: string = \'*\')><b>{ `${value}${mark}` }</b></template>',
      '@for (row of rows(); track row.id) {@render item(row.name)}',
      '@render item(heading(), \'!\')'
    ].join('');
    const { element, root } = await mount(template, Rows, ['rows', 'heading']);
    expect(texts(root, 'b')).toEqual(['a*', 'b*', 't!']);

    const [first] = Array.from(root.querySelectorAll('b'));
    element.rows.set([{ id: 1, name: 'c' }, { id: 2, name: 'b' }]);
    element.heading.set('u');
    await flush();

    expect(texts(root, 'b')).toEqual(['c*', 'b*', 'u!']);
    expect(root.querySelector('b')).toBe(first);
  });

  it('gives a parameter its default value while its argument is undefined, following the signals it reads only then', async () => {
    class Labels extends CustomElement {
      public label = signal<string | undefined>(undefined);
      public suffix = signal('!');
    }
    const template = '<template item(value: string, mark: string = \'*\' + suffix())><b>{ value }{ mark }</b></template>@render item(\'a\', label())';
    const { element, root } = await mount(template, Labels, ['label', 'suffix']);
    expect(texts(root, 'b')).toEqual(['a*!']);

    element.suffix.set('?');
    await flush();
    expect(texts(root, 'b')).toEqual(['a*?']);

    element.label.set('#');
    await flush();
    element.suffix.set('.');
    await flush();
    expect(texts(root, 'b')).toEqual(['a#']);

    element.label.set(undefined);
    await flush();
    expect(texts(root, 'b')).toEqual(['a*.']);
  });

  it.each([[1], [undefined]])('computes a default value before the content reading the same signal, first rendered with %s', async first => {
    class Sizes extends CustomElement {
      public size = signal<number | undefined>(first);
      public list = signal<number[] | null>([1]);
      public runs = new Array<string>();
      public initial(): number | undefined {
        this.runs.push('default');
        return this.list()?.length;
      }
      public describe(size: number | undefined): string {
        this.runs.push(`content ${size} ${JSON.stringify(this.list())}`);
        return size === undefined ? 'none' : `${this.list()![size - 1]}`;
      }
    }
    const { element, root } = await mount('<template t(size: number | undefined = initial())><b>{ describe(size) }</b></template>@render t(size())', Sizes, ['size', 'list']);

    for (const size of [undefined, 1, undefined]) {
      element.size.set(size);
      await flush();
    }

    element.runs.length = 0;
    element.list.set(null);
    await flush();

    expect(texts(root, 'b')).toEqual(['none']);
    expect(element.runs).toEqual(['default', 'content undefined null']);
  });

  it('reports the error of a binding queued along with a @let, and refreshes the ones after it all the same', async () => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Checker extends CustomElement {
      public count = signal(1);
      public user = signal<{ name: string } | null>({ name: 'Ada' });
    }
    const { element, root } = await mount('@let shown = count();<i>{ user()!.name }</i><b>{ shown }</b>', Checker, ['count', 'user']);

    element.count.set(2);
    element.user.set(null);
    await flush();
    expect(errors).toHaveLength(1);
    expect(root.querySelector('b')!.textContent).toBe('2');
  });

  it('gives the condition of a @defer all its new values at once, the ones of a row included', async () => {
    class Lister extends CustomElement {
      public list = signal([1, 2]);
      public limit = signal(1);
    }
    const { element, root } = await mount('@for (item of list(); track item) {<p>@defer (when $index > limit()) {late}</p>}', Lister, ['list', 'limit']);

    element.list.set([3, 1, 2]);
    element.limit.set(2);
    await flush();
    expect(root.textContent).toBe('');
  });

  it.each([
    ['a @let', '@let name = user()?.name;@if (user()) {<p>{ name!.trim() }{ user()!.name }</p>}'],
    ['the $count of a @for', '@for (item of list(); track item) {@if (user()) {<p>{ $count + user()!.name }</p>}}'],
    ['the $count of a @for, in a branch rendered inline', '@for (item of list(); track item) {@if (item) {@if (user()) {<p>{ $count + user()!.name }</p>}}}'],
    ['the $count of a @for, whose row has an attribute', '@for (item of list(); track item) {<p @if (user()) { title="{ $count + user()!.name }" }></p>}']
  ])('changes the block whose condition changed along with %s before it refreshes what the block holds, resuming too', async (_case, template) => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Greeter extends CustomElement {
      public user = signal<{ name: string } | null>({ name: 'Ada' });
      public list = signal([1]);
    }
    const { element, root } = await mount(template, Greeter, ['user', 'list']);
    const shown = root.innerHTML;
    expect(shown).toContain('Ada');

    element.list.set([1, 2]);
    element.user.set(null);
    await flush();
    expect(errors).toEqual([]);
    expect(root.innerHTML).not.toContain('Ada');

    element.user.set({ name: 'Ada' });
    element.list.set([1]);
    await flush();
    expect(root.innerHTML).toBe(shown);

    // Suspended while both change, then resumed
    element.remove();
    await flush();
    element.list.set([1, 2, 3]);
    element.user.set(null);
    document.body.append(element);
    await flush();
    expect(errors).toEqual([]);
    expect(root.innerHTML).not.toContain('Ada');
  });

  it('removes the instance of a template whose render throws halfway, which stops following the signals it read, and renders the next template given', async () => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Picker extends CustomElement {
      public which = signal('none');
      public count = signal(1);
      public user = signal<{ name: string } | null>(null);
      public marks = 0;

      public mark(value: number): number {
        this.marks++;
        return value;
      }
    }
    const template = [
      '<template ok()><b>ok</b></template><template bad()><i>{ mark(count()) }</i><u>{ user()!.name }</u></template>',
      '@let shown = which() === \'ok\' ? ok : which() === \'bad\' ? bad : null;',
      '<p>@render shown()</p>'
    ].join('');
    const { element, root } = await mount(template, Picker, ['which', 'count', 'user']);

    element.which.set('bad');
    await flush();
    expect(errors).toHaveLength(1);
    expect(root.querySelector('p')!.innerHTML).toBe('');

    element.count.set(2);
    await flush();
    expect(element.marks).toBe(1);

    element.which.set('ok');
    await flush();
    expect(root.querySelector('p')!.innerHTML).toBe('<b>ok</b>');
  });

  it('removes the branch of an @if whose render throws halfway, which stops following the signals it read, and renders it again once selected again', async () => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Toggle extends CustomElement {
      public show = signal(false);
      public count = signal(1);
      public user = signal<{ name: string } | null>(null);
      public marks = 0;

      public mark(value: number): number {
        this.marks++;
        return value;
      }
    }
    for (const branch of ['<i>{ mark(count()) }</i><u>{ user()!.name }</u>', '@let name = user()!.name;<i>{ mark(count()) }</i><u>{ name }</u>']) {
      const { element, root } = await mount(`<p>@if (show()) {${branch}}</p>`, Toggle, ['show', 'count', 'user']);
      errors.length = 0;

      element.show.set(true);
      await flush();
      expect(errors).toHaveLength(1);
      expect(root.querySelector('p')!.innerHTML).toBe('');

      element.count.set(2);
      await flush();
      expect(element.marks).toBe(branch.startsWith('@let') ? 0 : 1);

      element.user.set({ name: 'Ada' });
      element.show.set(false);
      await flush();
      element.show.set(true);
      await flush();
      expect(root.querySelector('p')!.innerHTML).toBe('<i>2</i><u>Ada</u>');
    }
  });

  it.each([
    ['@client', '@client {CONTENT}'],
    ['@hydrate', '@hydrate (interaction) {CONTENT}'],
    ['@catch', '@try {<b>{ missing() }</b>} @catch {CONTENT}']
  ])('removes the content of a %s whose render throws halfway in an update, which stops following the signals it read', async (_block, block) => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Toggle extends CustomElement {
      public show = signal(false);
      public count = signal(1);
      public user = signal<{ name: string } | null>(null);
      public marks = 0;

      public mark(value: number): number {
        this.marks++;
        return value;
      }

      public missing(): never {
        throw new Error('missing');
      }
    }
    const { element, root } = await mount(`<p>@if (show()) {@let zero = 0;${block.replace('CONTENT', '<i>{ mark(count()) }</i><u>{ user()!.name }</u>')}}</p>`, Toggle, ['show', 'count', 'user']);

    element.show.set(true);
    await flush();
    expect(errors).toHaveLength(1);
    expect(root.querySelector('p')!.innerHTML).toBe('');

    element.count.set(2);
    await flush();
    expect(element.marks).toBe(1);

    element.user.set({ name: 'Ada' });
    element.show.set(false);
    await flush();
    element.show.set(true);
    await flush();
    expect(texts(root, 'i, u')).toEqual(['2', 'Ada']);
  });

  it('removes the rows a @for of a branch rendered before one threw, with the branch, rendering them once when it is selected again', async () => {
    const errors = new Array<unknown>();
    const queue = globalThis.queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    class Rows extends CustomElement {
      public show = signal(false);
      public suffix = signal('');
      public failing = true;
      public reads = 0;

      public check(value: number): string {
        this.reads++;
        if (value === 2 && this.failing) {
          throw new Error('row failed');
        }

        return this.suffix();
      }
    }
    const { element, root } = await mount('<p>@if (show()) {<b>head</b>@for (x of [1, 2]; track x) {<i>{ x }{ check(x) }</i>}}</p>', Rows, ['show']);

    element.show.set(true);
    await flush();
    expect(errors).toEqual([new Error('row failed')]);
    expect(root.querySelector('p')!.innerHTML).toBe('');

    // The row rendered no longer follows the signals it read
    const reads = element.reads;
    element.suffix.set('!');
    await flush();
    expect(element.reads).toBe(reads);

    element.failing = false;
    element.show.set(false);
    await flush();
    element.show.set(true);
    await flush();
    expect(root.querySelector('p')!.textContent).toBe('head1!2!');
  });

  it('gives an event handler the current value of a variable, after the row is reused', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }]);
      public picked = new Array<string>();

      public pick(name: string): void {
        this.picked.push(name);
      }
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) {<button (click)="pick(row.name)">x</button>}', Rows, ['rows']);

    element.rows.set([{ id: 1, name: 'b' }]);
    await flush();
    root.querySelector('button')!.click();

    expect(element.picked).toEqual(['b']);
  });

  it('fires a @defer whose when reads a variable of the row, once the row is reused with a truthy value', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', ready: false }]);
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) {@defer (when row.ready) {<b>{ row.name }</b>} @placeholder {<i>wait</i>}}', Rows, ['rows']);
    await flush();
    expect(texts(root, 'b, i')).toEqual(['wait']);

    element.rows.set([{ id: 1, name: 'b', ready: true }]);
    await flush();

    expect(texts(root, 'b, i')).toEqual(['b']);
  });
});

describe('the scopes of a template', () => {
  /**
   * Compiles a template and renders it without a component, into a fresh element standing for its shadow root.
   */
  async function renderAlone(template: string, component: Record<string, unknown> = {}): Promise<() => unknown> {
    const render = evaluate<(this: unknown) => unknown>(await compile(template, { signals: [], cache }));
    // Without a strategy the root scope creates its nodes, as with CREATE_NODES
    return () => render.call(Object.assign({ _xdRoot: document.createElement('div') }, component));
  }

  it('reads each variable from the nearest scope declaring it, a variable of an inner scope shadowing the one of an outer scope named alike', async () => {
    class Grid extends CustomElement {
      public outer = signal(['a', 'b']);
      public inner = signal(['x']);
    }
    const { root } = await mount('@for (item of outer(); track item) { <p>@for (item of inner(); track item) { <i>{ item }</i> }<b>{ item }</b></p> }', Grid, ['outer', 'inner']);

    expect(texts(root, 'i')).toEqual(['x', 'x']);
    expect(texts(root, 'b')).toEqual(['a', 'b']);
  });

  it('throws when a @let is read before its declaration is rendered, naming it', async () => {
    const render = await renderAlone('<p>{ total }</p>@let total = 1;');

    expect(render).toThrow(new ReferenceError('@let "total" is read before its declaration is rendered'));
  });

  it('throws when an element ref is read before its element is rendered, naming it', async () => {
    const render = await renderAlone('<p>{ field.value }</p><input #field />');

    expect(render).toThrow(new ReferenceError('Element ref "field" is read before the element it names is rendered'));
  });

  it('renders a template far from its declaration, its content reading the variables of the scope declaring it, not the ones named alike where it is rendered', async () => {
    class Page extends CustomElement {
      public show = signal(true);
      public items = signal(['a', 'b']);
    }
    const { element, root } = await mount([
      '<template row(label: string)><span>{ title } { label }</span></template>',
      '@let title = \'T\';',
      '@if (show()) { @for (title of items(); track title) { <div>@render row(title)</div> } }'
    ].join(''), Page, ['show', 'items']);

    expect(texts(root, 'span')).toEqual(['T a', 'T b']);

    element.items.set(['b', 'c']);
    await flush();

    expect(texts(root, 'span')).toEqual(['T b', 'T c']);
  });

  it('refreshes the nested @for with the index of the outer one, read through its alias, when the rows move', async () => {
    class Grid extends CustomElement {
      public rows = signal(['r', 's']);
      public cells = signal(['x', 'y']);
    }
    const { element, root } = await mount('@for (row of rows(); track row; r = $index) { <p>@for (cell of cells(); track cell) { <i>{ row }{ r }{ cell }{ $index }</i> }</p> }', Grid, ['rows', 'cells']);

    expect(texts(root, 'i')).toEqual(['r0x0', 'r0y1', 's1x0', 's1y1']);

    element.rows.set(['s', 'r']);
    await flush();

    expect(texts(root, 'i')).toEqual(['s0x0', 's0y1', 'r1x0', 'r1y1']);
  });

  it('reads the index of a nested @for by its own name beside its alias, never the one of the outer list, tracked by either', async () => {
    class Grid extends CustomElement {
      public cells = signal(['x', 'y']);
    }
    const { element, root } = await mount('@for (2; track $index) { @for (cell of cells(); track key(cell, $index, i); i = $index) { <i>{ cell }{ $index }{ i }</i><b>{ $index }</b> } }', class extends Grid {
      public key = (...parts: unknown[]) => parts.join();
    }, ['cells']);

    expect(texts(root, 'i')).toEqual(['x00', 'y11', 'x00', 'y11']);

    element.cells.set(['z', 'x', 'y']);
    await flush();

    expect(texts(root, 'i')).toEqual(['z00', 'x11', 'y22', 'z00', 'x11', 'y22']);
    expect(texts(root, 'b')).toEqual(['0', '1', '2', '0', '1', '2']);
  });

  it('computes a @let reading another @let again when the first one changes, by a signal or by a variable of a reused row', async () => {
    class Rows extends CustomElement {
      public count = signal(1);
      public rows = signal<Row[]>([{ id: 1, name: 'a' }, { id: 2, name: 'b' }]);
    }
    const { element, root } = await mount([
      '@let double = count() * 2;@let next = double + 1;<p>{ next }</p>',
      '@for (row of rows(); track row.id) { @let name = row.name;@let label = name + \'!\';<b>{ label }</b> }'
    ].join(''), Rows, ['count', 'rows']);

    expect(texts(root, 'p')).toEqual(['3']);
    expect(texts(root, 'b')).toEqual(['a!', 'b!']);

    element.count.set(5);
    element.rows.set([{ id: 2, name: 'c' }, { id: 1, name: 'a' }]);
    await flush();

    expect(texts(root, 'p')).toEqual(['11']);
    expect(texts(root, 'b')).toEqual(['c!', 'a!']);
  });

  it('gives the new value of a @let nested in an element to what the blocks after the element render in the same update', async () => {
    class Rows extends CustomElement {
      public rows = signal([{ id: 1, name: 'Ada', cells: ['x', 'y'] }]);
    }
    const { element, root } = await mount([
      '@for (row of rows(); track row.id) {',
      '<template line(cell: string)><i>{ name }: { cell }</i></template>',
      '<h2>@let name = row.name + \'!\';{ name }</h2>',
      '@for (cell of row.cells; track cell) {<p>{ name }: { cell }</p>}',
      '@if (row.cells.length > 2) {<b>{ name }</b>}',
      '@render line(row.cells[0])',
      '}'
    ].join(''), Rows, ['rows']);

    element.rows.set([{ id: 1, name: 'Bob', cells: ['z', 'x', 'y'] }]);
    await flush();

    expect(texts(root, 'h2')).toEqual(['Bob!']);
    expect(texts(root, 'p')).toEqual(['Bob!: z', 'Bob!: x', 'Bob!: y']);
    expect(texts(root, 'b')).toEqual(['Bob!']);
    expect(texts(root, 'i')).toEqual(['Bob!: z']);
  });

  it('updates every binding reading a @let computed from one nested in an element, wherever they are in the template', async () => {
    class Rows extends CustomElement {
      public count = signal(1);
      public rows = signal<Row[]>([{ id: 1, name: 'a', value: 1 }]);
    }
    const { element, root } = await mount([
      '@let a = count();<div>@let b = a + 1;</div>@let c = b * 2;<p title="{ `${c}` }">{ c }</p>@if (c > 5) {<i>{ c }</i>}',
      '@for (row of rows(); track row.id) {@let d = row.value;<div>@let e = d + 1;</div>@let f = e * 2;<b title="{ `${f}` }">{ f }</b>}'
    ].join(''), Rows, ['count', 'rows']);

    element.count.set(10);
    element.rows.set([{ id: 1, name: 'a', value: 10 }]);
    await flush();

    expect(root.querySelector('p')!.outerHTML).toBe('<p title="22">22</p>');
    expect(texts(root, 'i')).toEqual(['22']);
    expect(root.querySelector('b')!.outerHTML).toBe('<b title="22">22</b>');
  });

  it('refreshes the reused rows of a @for in place, keeping their nodes and the blocks they hold, which follow the new values', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', done: false }, { id: 2, name: 'b', done: true }]);
    }
    const { element, root } = await mount('@for (row of rows(); track row.id) { <p>{ $index }:{ row.name }</p>@if (row.done) { <i>{ row.name }</i> } }', Rows, ['rows']);
    const [first, second] = Array.from(root.querySelectorAll('p'));

    element.rows.set([{ id: 2, name: 'b', done: false }, { id: 1, name: 'z', done: true }]);
    await flush();

    expect(Array.from(root.querySelectorAll('p'))).toEqual([second, first]);
    expect(texts(root, 'p')).toEqual(['0:b', '1:z']);
    expect(texts(root, 'i')).toEqual(['z']);
    // The nodes of each row stay together: its <p>, then the content of its @if before the anchor of the @if; the @for, last, has none
    expect(Array.from(root.childNodes).map(node => node.nodeName === '#comment' ? (node as Comment).data : node.textContent)).toEqual(['0:b', 'if', '1:z', 'z', 'if']);
  });
});

describe('the containers of the blocks', () => {
  /**
   * The scope of the render of a component.
   */
  const scopeOf = (element: unknown): _Context => (element as { _xdContext: _Context })._xdContext;

  /**
   * A list of rows, each one an <li> with its id.
   */
  class List extends CustomElement {
    public rows = signal<Row[]>([]);
  }

  const listTemplate = '<ul>@for (row of rows(); track row.name) {<li>{ row.id }</li>}</ul>';

  /**
   * Rows with the names given, numbered in order.
   */
  const rowsOf = (...names: string[]): Row[] => names.map((name, id) => ({ id, name }));

  it('gives each occurrence of a key repeated its own row, reusing the rows of the occurrences kept in their order, the first and the last ones where they are', async () => {
    const { element, root } = await mount(listTemplate, List, ['rows']);
    element.rows.set(rowsOf('a', 'b', 'a'));
    await flush();
    const [firstA, b, secondA] = Array.from(root.querySelectorAll('li'));

    element.rows.set(rowsOf('a', 'a', 'b', 'a'));
    await flush();

    expect(texts(root, 'li')).toEqual(['0', '1', '2', '3']);
    const rows = Array.from(root.querySelectorAll('li'));
    expect(rows.toSpliced(1, 1)).toEqual([firstA, b, secondA]);
    expect(childrenOf(scopeOf(element))).toHaveLength(4);

    element.rows.set(rowsOf('b', 'a'));
    await flush();

    expect(Array.from(root.querySelectorAll('li'))).toEqual([b, secondA]);
    expect(childrenOf(scopeOf(element))).toHaveLength(2);
  });

  it('moves the rows reordered, removes half of them, empties the list and fills it again', async () => {
    const { element, root } = await mount(listTemplate, List, ['rows']);
    const names = Array.from({ length: 10 }, (_name, index) => `n${index}`);
    element.rows.set(rowsOf(...names));
    await flush();
    const nodes = Array.from(root.querySelectorAll('li'));

    element.rows.set(rowsOf(...names.toReversed()));
    await flush();
    expect(Array.from(root.querySelectorAll('li'))).toEqual(nodes.toReversed());

    element.rows.set(rowsOf(...names.filter((_name, index) => index % 2 === 0)));
    await flush();
    expect(Array.from(root.querySelectorAll('li'))).toEqual(nodes.filter((_node, index) => index % 2 === 0));
    expect(texts(root, 'li')).toEqual(['0', '1', '2', '3', '4']);
    expect(childrenOf(scopeOf(element))).toHaveLength(5);

    element.rows.set([]);
    await flush();
    expect(root.querySelectorAll('li')).toHaveLength(0);
    expect(childrenOf(scopeOf(element))).toHaveLength(0);

    element.rows.set(rowsOf('x', 'y'));
    await flush();
    expect(texts(root, 'li')).toEqual(['0', '1']);
    expect(childrenOf(scopeOf(element))).toHaveLength(2);
  });

  it('changes the branch of an @if in a row while the row is refreshed, and the case of a @switch', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', done: false }]);
      public mode = signal('one');
    }
    const { element, root } = await mount([
      '@for (row of rows(); track row.id) {<p>@if (row.done) {<b>{ row.name }</b>} @else {<i>{ row.name }</i>}</p>}',
      '@switch (mode()) { @case (\'one\') {<s>1</s>} @default {<u>other</u>} }'
    ].join(''), Rows, ['rows', 'mode']);
    const row = root.querySelector('p');

    element.rows.set([{ id: 1, name: 'z', done: true }]);
    element.mode.set('two');
    await flush();

    expect(root.querySelector('p')).toBe(row);
    expect(texts(root, 'p > *')).toEqual(['z']);
    expect(root.querySelector('p > b')).not.toBeNull();
    expect(texts(root, 's, u')).toEqual(['other']);
    // The root holds the row of the @for and, inline, the case of the @switch, the row the branch of its @if, inline
    expect(childrenOf(scopeOf(element))).toHaveLength(1);
    expect(inlineOf(scopeOf(element))).toHaveLength(1);
    expect(childrenOf(childrenOf(scopeOf(element))[0])).toHaveLength(0);
    expect(inlineOf(childrenOf(scopeOf(element))[0])).toHaveLength(1);
  });

  it('shows the content of a @defer in place of its @placeholder, in the container of the block', async () => {
    class Lazy extends CustomElement {
      public ready = signal(false);
    }
    const { element, root } = await mount('<div>@defer (when ready()) {<b>content</b>} @placeholder {<i>wait</i>}</div>', Lazy, ['ready']);
    await flush();
    expect(texts(root, 'b, i')).toEqual(['wait']);
    const [placeholder] = childrenOf(scopeOf(element));

    element.ready.set(true);
    await flush();

    expect(texts(root, 'b, i')).toEqual(['content']);
    expect(childrenOf(scopeOf(element))).not.toContain(placeholder);
    expect(childrenOf(scopeOf(element))).toHaveLength(1);
  });

  it('holds the @catch of a @try whose content throws at its first render, clearing what the content created', async () => {
    class Risky extends CustomElement {
      public label = signal('a');

      public boom(): string {
        throw new Error('boom');
      }
    }
    const { element, root } = await mount('@try {<b>{ label() }</b>@if (label()) {<s>{ boom() }</s>}} @catch (error) {<i>{ error.message }</i>}', Risky, ['label']);

    expect(texts(root, 'b, s, i')).toEqual(['boom']);
    expect(childrenOf(scopeOf(element))).toHaveLength(1);

    element.label.set('b');
    await flush();

    expect(texts(root, 'b, s, i')).toEqual(['boom']);
  });

  it('removes the instance of a template with the block rendering it, which stops following its arguments', async () => {
    class Page extends CustomElement {
      public show = signal(true);
      public label = signal('a');
    }
    const { element, root } = await mount('<template row(text: string)><span>{ text }</span></template>@if (show()) {@render row(label())}', Page, ['show', 'label']);
    expect(texts(root, 'span')).toEqual(['a']);
    const [branch] = childrenOf(scopeOf(element));
    expect(childrenOf(branch)).toHaveLength(1);

    element.show.set(false);
    await flush();
    element.label.set('b');
    await flush();

    expect(root.querySelector('span')).toBeNull();
    expect(childrenOf(scopeOf(element))).toEqual([]);
  });
});

describe('the branches rendered inline', () => {
  /**
   * The context of the render of a component.
   */
  const scopeOf = (element: unknown): _Context => (element as { _xdContext: _Context })._xdContext;

  it('renders a branch declaring nothing without a context, and empties its slots at each change of branch, leaving no node, effect or listener behind', async () => {
    class Toggle extends CustomElement {
      public on = signal(true);
      public label = signal('a');
      public reads = 0;
      public clicks = 0;
      public text(): string {
        this.reads++;
        return this.label();
      }
      public hit(): void {
        this.clicks++;
      }
    }
    const { element, root } = await mount('<div>@if (on()) {<b (click)="hit()">{ text() }</b>} @else {<i title="{ label() }">{ text() }</i>}</div>', Toggle, ['on', 'label']);
    const [shown] = inlineOf(scopeOf(element));
    const removed = new Array<Element>();
    for (let i = 0; i < 4; i++) {
      removed.push(root.querySelector('b, i')!);
      element.on.set(!element.on());
      await flush();
    }

    // Back to the first branch: the same description, a node of its own, no context
    expect(root.querySelector('div')!.innerHTML).toBe('<b>a</b>');
    expect(inlineOf(scopeOf(element))).toEqual([shown]);
    expect(childrenOf(scopeOf(element))).toEqual([]);

    // Only the binding of the branch shown runs, only its listener fires
    element.reads = 0;
    element.label.set('z');
    await flush();
    expect(element.reads).toBe(1);
    expect(texts(root, 'b')).toEqual(['z']);
    for (let i = 0; i < removed.length; i++) {
      (removed[i] as HTMLElement).click();
    }
    expect(element.clicks).toBe(0);
    (root.querySelector('b') as HTMLElement).click();
    expect(element.clicks).toBe(1);
  });

  it('renders a branch inline in a row reused and moved, its nodes moving with the row', async () => {
    class Rows extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a', done: true }, { id: 2, name: 'b', done: false }, { id: 3, name: 'c', done: true }]);
    }
    const { element, root } = await mount('<div>@for (row of rows(); track row.id) {@if (row.done) {<b>{ row.name }</b>} @else {<i>{ row.name }</i>}<hr />}</div>', Rows, ['rows']);
    const before = Array.from(root.querySelectorAll('b, i'));
    expect(root.querySelector('div')!.innerHTML).toBe('<b>a</b><!--if--><hr><i>b</i><!--if--><hr><b>c</b><!--if--><hr>');

    // The rows move, the first one shows the other branch
    element.rows.set([{ id: 3, name: 'c', done: true }, { id: 1, name: 'x', done: false }, { id: 2, name: 'b', done: false }]);
    await flush();

    expect(root.querySelector('div')!.innerHTML).toBe('<b>c</b><!--if--><hr><i>x</i><!--if--><hr><i>b</i><!--if--><hr>');
    expect(root.querySelectorAll('b')[0]).toBe(before[2]);
    expect(root.querySelectorAll('i')[1]).toBe(before[1]);
    const rows = childrenOf(scopeOf(element));
    for (let i = 0; i < rows.length; i++) {
      expect(childrenOf(rows[i])).toEqual([]);
      expect(inlineOf(rows[i])).toHaveLength(1);
    }
  });

  it('reads in a branch rendered inline the item and the index of the @for holding it, through the scope holding the block', async () => {
    class Grid extends CustomElement {
      public rows = signal<Row[]>([{ id: 1, name: 'a' }, { id: 2, name: 'b' }]);
      public cols = signal(['x', 'y']);
    }
    const { element, root } = await mount('<ul>@for (row of rows(); track row.id; r = $index) {<li>@for (col of cols(); track col) {@if (col) {<span>{ r }{ row.name }{ col }{ $index }</span>}}</li>}</ul>', Grid, ['rows', 'cols']);
    // Each cell: the index of the row, its name, the column and the index of the column
    expect(texts(root, 'li')).toEqual(['0ax00ay1', '1bx01by1']);

    // The rows move and the first one takes another item: the cells of the reused rows follow both
    element.rows.set([{ id: 2, name: 'b' }, { id: 1, name: 'c' }]);
    await flush();

    expect(texts(root, 'li')).toEqual(['0bx00by1', '1cx01cy1']);
  });

  it('renders the cases of a @switch inline or in a context of their own, as each one declares names or not', async () => {
    class Modes extends CustomElement {
      public mode = signal('a');
      public label = signal('l');
    }
    const { element, root } = await mount('@switch (mode()) { @case (\'a\') {<b>a</b>} @case (\'b\') {@let value = label();<i>{ value }</i>} @default {<u>{ label() }</u>} }', Modes, ['mode', 'label']);
    const shapes = new Array<string>();
    const shape = () => `${texts(root, 'b, i, u').join()} ${childrenOf(scopeOf(element)).length} ${inlineOf(scopeOf(element)).length}`;
    shapes.push(shape());
    const modes = ['b', 'c', 'b', 'a'];
    for (let i = 0; i < modes.length; i++) {
      element.mode.set(modes[i]);
      await flush();
      shapes.push(shape());
    }

    expect(shapes).toEqual(['a 0 1', 'l 1 0', 'l 0 1', 'l 1 0', 'a 0 1']);
    element.label.set('m');
    element.mode.set('c');
    await flush();
    expect(texts(root, 'u')).toEqual(['m']);
  });

  it('watches the elements a branch of the @placeholder of a @defer renders inline, which the interaction fires it through', async () => {
    class Lazy extends CustomElement {
      public ready = signal(true);
    }
    const { root } = await mount('<div>@defer (interaction) {<b>content</b>} @placeholder {@if (ready()) {<button>load</button>}}</div>', Lazy, ['ready']);
    await flush();
    // Without an element to watch, the interaction would become idle, which fires on its own
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(texts(root, 'b, button')).toEqual(['load']);

    root.querySelector('button')!.click();
    await flush();
    await flush();

    expect(texts(root, 'b, button')).toEqual(['content']);
  });
});

describe('a component its own content takes out of the page', () => {
  /**
   * The bindings run, by name.
   */
  let ran: string[] = [];

  /**
   * A component taken out of the page by a binding of its content, `leave(out())`, the first time `out` is written or a
   * block renders it.
   */
  class Leaving extends CustomElement {
    public show = signal(false);
    public list = signal<number[]>([1, 2]);
    public out = signal(false);
    public tick = signal(0);
    public way: 'destroy' | 'remove' = 'destroy';
    public leave(out = true): string {
      if (out && this.isConnected) {
        this.way === 'destroy' ? core._removeNode(this.parentNode!, this) : this.remove();
      }

      return '';
    }
    public ran(name: string, tick: number): string {
      ran.push(name);
      return `${name}${tick}`;
    }
  }

  const signals = ['show', 'list', 'out', 'tick'];
  const after = (name: string) => `<i title="{ ran('${name}', tick()) }"></i>`;
  const LEAVE = '<b title="{ leave() }"></b>';
  /**
   * The templates, each one rendering `LEAVE` once `show`, or `list`, is written.
   */
  const templates: Readonly<Record<string, string>> = {
    'an @if': `@if (show()) {${LEAVE}${after('after')}}`,
    'an @if with a @let': `@if (show()) {@let a = tick();${LEAVE}${after('after')}<u>{ a }</u>}`,
    'a nested @if': `@if (show()) {@if (ran('cond', tick())) {${LEAVE}${after('nested')}}}`,
    'the new rows of a @for': `@for (item of list(); track item) {<b title="{ leave(item === 3) }"></b>${after('row')}}`,
    'an @empty': `@for (item of show() ? [] : list(); track item) {<u></u>} @empty {${LEAVE}${after('empty')}}`,
    'a @render of an expression': `<template row()>${LEAVE}${after('template')}</template>@let shown = show() ? row : null;@render shown()`,
    'a @defer': `@defer (when show()) {${LEAVE}${after('deferred')}} @placeholder {<u></u>}`,
    'a refresh of a @let': `@let a = show();<b title="{ leave(a) }"></b><u>{ a }</u>@if (a) {${after('after')}}`
  };

  beforeEach(() => {
    ran = [];
  });

  it('suspends each directive once when an effect removes the component resuming it', async () => {
    const calls = new Array<string>();
    core._defineDirective('tracked', class extends core.CustomDirective {
      public onDisconnect(): void {
        calls.push('-');
      }
      public onConnect(): void {
        calls.push('+');
      }
    });
    const { element } = await mount('<p @@tracked></p><b title="{ leave(out()) }"></b><p @@tracked></p>', Leaving, signals);
    element.way = 'remove';
    element.remove();
    element.out.set(true);
    calls.length = 0;

    document.body.appendChild(element as unknown as Node);
    await flush();

    expect(element.isConnected).toBe(false);
    expect(calls).toEqual(['+', '+', '-', '-']);
  });

  for (const way of ['destroy', 'remove'] as const) {
    for (const [name, template] of Object.entries(templates)) {
      it(`${way === 'destroy' ? 'leaves no binding alive' : 'suspends every binding'} after ${name} that ${way === 'destroy' ? 'destroys the component' : 'removes the component with the DOM APIs'}`, async () => {
        const { element } = await mount(template, Leaving, signals);
        element.way = way;
        element.show.set(true);
        element.list.set([1, 3, 2]);
        await flush();
        expect(element.isConnected).toBe(false);
        const rendered = ran.length;

        element.tick.set(1);
        await flush();
        expect(ran.slice(rendered)).toEqual([]);

        if (way === 'remove' && rendered) {
          document.body.appendChild(element as unknown as Node);
          await flush();
          expect(ran.length).toBeGreaterThan(rendered);
          expect(element.shadowRoot!.querySelector('i')!.getAttribute('title')).toMatch(/1$/);
        }
      });
    }
  }
});
