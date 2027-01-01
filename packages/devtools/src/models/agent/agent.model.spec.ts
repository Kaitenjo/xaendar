// @vitest-environment happy-dom
import { compile, type ContextCache } from '@xaendar/compiler';
import type { InputSignal, Output, QuerySignal } from '@xaendar/core';
import type { DevtoolsHook } from '@xaendar/core/devtools';
import { DIToken, inject, Provide, provideRoot, resetRoot } from '@xaendar/di';
import * as di from '@xaendar/di/devtools';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentHost } from '../../types/agent-host.type';
import type { AgentMessage } from '../../types/agent-message.type';
import type { InspectedNode } from '../../types/inspected-node.type';
import type { MismatchView } from '../../types/mismatch-view.type';
import type { PanelMessage } from '../../types/panel-message.type';
import { Agent } from './agent.model';

const { hook } = await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
  const hook = {} as DevtoolsHook;
  Object.assign(globalThis, { __XAENDAR_DEVTOOLS__: { hook } });
  return { hook };
});

const core = await import('@xaendar/core');
const runtime = await import('@xaendar/core/devtools');
const { computed, effect, resource, signal, writableComputed } = await import('@xaendar/reactivity');
const { CustomDirective, CustomElement, Event: EventDecorator, Property, Query, WebComponent, _enableHostDirectives } = core;
// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

const helpers: Record<string, unknown> = { ...core };
const cache = {
  getOrInsert: async () => ({ type: 'directive', properties: new Map() }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Compiles the template of a component and gives it to its class, as the build does.
 */
async function renderWith(klass: unknown, template: string, signals: string[]): Promise<void> {
  const code = await compile(template, { signals, cache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  core._defineRender(klass as never, new Function(...Object.keys(helpers), body)(...Object.values(helpers)));
}

/**
 * A service of the application.
 */
class Cart {
  public readonly items = signal(['apple']);
}

const theme = new DIToken<string>('theme');

/**
 * A directive the counter applies to itself.
 */
class Tracked extends CustomDirective {
  public readonly clicks = signal(3);
}

const total = signal(10);

/**
 * A component reading its own signals, one of a service and one of a module.
 */
@Provide([Cart, { token: theme, value: 'dark' }])
@WebComponent({ selector: 'x-agent-counter', hostDirectives: [Tracked] } as never)
class Counter extends CustomElement {
  @Property(1)
  public accessor step!: InputSignal<number>;
  @EventDecorator()
  public accessor changed!: Output<void>;
  public readonly count = signal(1);
  public readonly double = computed(() => this.count() * 2);
  public readonly cities = signal<Record<string, number>>({});
  public cart!: Cart;
  public readonly loaded = resource(() => 1, async () => 'ok', { owner: null });
  public readonly options = { deep: { list: [1] } };
  public readonly total = () => total();

  constructor() {
    super();
    this.effect(() => void this.count());
  }

  public onInit(): void {
    this.cart = inject(this, Cart);
  }
}

await renderWith(Counter, '<p>{double()}</p><b>{cart.items().length}</b><i>{total()}</i>@if (count() > 0) {<u>{count()}</u>}', ['step', 'count', 'double']);

/**
 * A component rendering a counter.
 */
@WebComponent({ selector: 'x-agent-shell' } as never)
class Shell extends CustomElement {
  @Query.all('x-plain')
  public accessor plain!: QuerySignal<HTMLElement[]>;

  constructor() {
    super();
    this.effect(() => void this.plain());
  }
}
await renderWith(Shell, '<x-agent-counter></x-agent-counter><x-plain></x-plain>', []);

const messages = new Array<AgentMessage>();
const host = {
  element: document.createElement('div'),
  post: vi.fn((message: AgentMessage) => void messages.push(structuredClone(message))),
  highlight: vi.fn(),
  pick: vi.fn()
} satisfies AgentHost;

const last = <Type extends AgentMessage['type']>(type: Type) => messages.findLast((message): message is Extract<AgentMessage, { type: Type }> => message.type === type);
const node = (): InspectedNode => last('inspected')!.node!;
const member = (name: string, owner = 0) => node().owners[owner].members.find(member => member.name === name);
const wait = (delay = 0) => new Promise<void>(resolve => setTimeout(resolve, delay));

const mismatches = new Array<MismatchView>();
let agent: Agent;
let shell: Shell;
let counter: Counter;

/**
 * Selects an element through the tree, as the panel does.
 */
function select(name: string): void {
  agent.receive({ type: 'select', id: last('tree')!.nodes.find(node => node.name === name)!.id });
}

beforeEach(async () => {
  shell = document.body.appendChild(document.createElement('x-agent-shell')) as Shell;
  counter = shell.shadowRoot!.querySelector('x-agent-counter') as Counter;
  await wait();
  agent = new Agent([runtime, di], host, hook, mismatches);
  agent.receive({ type: 'connect' });
});

afterEach(() => {
  agent.receive({ type: 'disconnect' });
  document.body.replaceChildren();
  resetRoot();
  messages.length = 0;
  vi.clearAllMocks();
});

describe('Agent', () => {
  it('sends what it shows when a panel connects, and again when another one does', () => {
    expect(messages.map(({ type }) => type)).toEqual(['tree', 'inspected', 'mismatches', 'recording']);
    expect(last('tree')).toMatchObject({
      more: 0,
      nodes: [
        { depth: 0, name: 'x-agent-shell', kind: 'component', state: 'rendered', directives: [] },
        { depth: 1, name: 'x-agent-counter', kind: 'component', state: 'rendered', directives: ['Tracked'] },
        { depth: 1, name: 'x-plain', kind: 'custom', directives: [] }
      ]
    });

    messages.length = 0;
    agent.receive({ type: 'connect' });
    expect(messages.map(({ type }) => type)).toEqual(['tree', 'inspected', 'mismatches', 'recording']);
  });

  it('describes the element selected: its members, what reads them, its effects and its providers', async () => {
    agent.nameModule('src/state.ts', { total, other: 1 });
    select('x-agent-counter');

    expect(node().owners.map(({ name, kind }) => [name, kind])).toEqual([['Counter', 'component'], ['Tracked', 'directive']]);
    expect(member('step')).toMatchObject({ kind: 'input', json: '1', value: { type: 'number', text: '1' } });
    expect(member('changed')).toEqual({ name: 'changed', kind: 'event', readers: [] });
    expect(member('double')).toMatchObject({ kind: 'computed', value: { text: '2' }, readers: ['<x-agent-counter> text'] });
    expect(member('double')!.json).toBeUndefined();
    expect(member('count')).toMatchObject({ readers: expect.arrayContaining(['Counter.double', '<x-agent-counter> () => void this.count()']) });
    expect(member('loaded')).toMatchObject({ kind: 'resource', value: { text: '{ status: "resolved", value: "ok" }' } });
    expect(member('clicks', 1)).toMatchObject({ value: { text: '3' }, readers: [] });

    const sources = node().effects.map(({ kind, label, sources }) => [kind, label, sources.map(({ name, value, sources }) => [name, value.text, sources.map(({ name }) => name)])]);
    expect(sources).toContainEqual(['binding', 'text', [['Counter.double', '2', ['Counter.count']]]]);
    expect(sources).toContainEqual(['binding', 'text', [['Cart.items', 'Array(1)', []]]]);
    expect(sources).toContainEqual(['binding', 'text', [['src/state.ts.total', '10', []]]]);

    expect(node().providers).toMatchObject([{ name: '<x-agent-counter>', providers: [{ token: 'Cart', kind: 'class', created: true, value: { text: 'Cart { items: (signal) }' } }, { token: 'theme', value: { text: '"dark"' } }] }]);
  });

  it('describes the first effects of an element with thousands, telling how many are left out', () => {
    for (let i = 0; i < 2_000; i++) {
      counter['effect'](() => void counter.count());
    }

    select('x-agent-counter');

    expect([node().effects.length, node().moreEffects]).toEqual([500, 1_506]);
    expect(member('count')!.readers.at(-1)).toBe('… 1904 more');
  });

  it('lists the names of a large object once in a reading, whatever shows it', async () => {
    const cities = Object.fromEntries(Array.from({ length: 1_000 }, (_value, index) => [`city${index}`, index]));
    counter.cities.set(cities);
    counter['effect'](() => void counter.cities());
    await wait();
    const list = vi.spyOn(Object, 'getOwnPropertyNames');

    select('x-agent-counter');

    expect(member('cities')).toMatchObject({ value: { expandable: true } });
    expect(list.mock.calls.filter(([value]) => value === cities)).toHaveLength(1);
    list.mockRestore();
  });

  it('leaves a signal nothing names without a name', () => {
    select('x-agent-counter');
    expect(node().effects.flatMap(({ sources }) => sources.map(({ name }) => name))).toContain('(signal)');
  });

  it('describes an element without a component, the root of the injectors, and an application without injectors', () => {
    void provideRoot([{ token: theme, value: 'light' }, { token: Cart, class: Cart }]);
    select('x-plain');
    expect(node()).toMatchObject({ name: 'x-plain', owners: [], effects: [], moreEffects: 0, providers: [{ name: 'root', providers: [{ token: 'theme', created: true }, { token: 'Cart', created: false }] }] });
    expect(node().providers![0].providers[1]).not.toHaveProperty('value');

    agent.receive({ type: 'disconnect' });
    agent = new Agent([runtime], host, hook, mismatches);
    agent.receive({ type: 'connect' });
    select('x-agent-counter');
    expect(node()).not.toHaveProperty('providers');
  });

  it('names the injectors out of the DOM after the element they are given to', async () => {
    const { createInjector, provideOn } = await import('@xaendar/di');
    const plain = shell.shadowRoot!.querySelector('x-plain')!;
    provideOn(plain, createInjector([{ token: theme, value: 'blue' }], document.body));
    select('x-plain');
    expect(node().providers).toMatchObject([{ name: 'injector of <x-plain>' }]);
  });

  it('sends what changed soon after an effect ran, once, and nothing when nothing did', async () => {
    select('x-agent-counter');
    messages.length = 0;
    counter.count.set(5);
    counter.step();
    await wait(5);
    counter.count.set(5);
    counter.cart.items.set(['apple']);
    await wait(150);

    expect(messages.map(({ type }) => type)).toEqual(['inspected']);
    expect(member('double')!.value!.text).toBe('10');
    expect(node().effects.filter(({ label }) => label === '@if')).toHaveLength(1);
    document.body.append(document.createElement('x-agent-shell'));
    await wait(150);
    expect(last('tree')!.nodes).toHaveLength(6);
  });

  it('follows the page while a panel is connected, forgetting the element selected once it left', async () => {
    vi.useFakeTimers();
    try {
      agent.receive({ type: 'disconnect' });
      agent.receive({ type: 'connect' });
      select('x-agent-counter');
      shell.remove();
      vi.advanceTimersByTime(1000);
      expect(last('tree')!.nodes).toEqual([]);
      expect(last('inspected')!.node).toBeUndefined();

      agent.receive({ type: 'disconnect' });
      messages.length = 0;
      document.body.append(shell);
      vi.advanceTimersByTime(5000);
      expect(messages).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps nothing of what it sent once no panel is connected', () => {
    select('x-agent-counter');
    expect(agent['_sent'].size).toBe(3);
    agent.receive({ type: 'disconnect' });
    expect(agent['_sent'].size).toBe(0);
  });

  it('shows and hides the members of a value', () => {
    select('x-agent-counter');
    agent.receive({ type: 'expand', path: ['0', 'options'], open: true });
    expect(member('options')!.value).toMatchObject({ expandable: true, entries: [{ name: 'deep', value: { expandable: true } }] });
    agent.receive({ type: 'expand', path: ['0', 'options'], open: false });
    expect(member('options')!.value).not.toHaveProperty('entries');

    agent.receive({ type: 'expand', path: ['providers', '0', '0'], open: true });
    expect(node().providers![0].providers[0].value!.entries).toMatchObject([{ name: 'items', value: { text: 'Array(1)' } }]);
  });

  it('writes the signals of the element selected', async () => {
    const write = (message: Omit<Extract<PanelMessage, { type: 'write' }>, 'type'>) => agent.receive({ type: 'write', ...message });
    write({ path: ['0', 'count'], json: '9' });
    expect(counter.count()).toBe(1);

    select('x-agent-counter');
    write({ path: ['0', 'count'], json: '9' });
    write({ path: ['0', 'step'], json: '7' });
    write({ path: ['0', 'double'], json: '1' });
    write({ path: ['0', 'nothing'], json: '1' });
    write({ path: ['9', 'nothing'], json: '1' });
    write({ path: ['1', 'clicks'] });
    expect([counter.count(), counter.double(), counter.step()]).toEqual([9, 18, 7]);
    await wait(150);
    expect(member('clicks', 1)!.value!.type).toBe('undefined');
  });

  it('shows and logs the error of a writable computed signal whose callback throws, and still writes it', async () => {
    const log = vi.spyOn(console, 'log').mockReturnValue();
    const error = new Error('no choice');
    Object.assign(counter, { choice: writableComputed(() => { throw error; }) });
    select('x-agent-counter');
    expect(member('choice')).toMatchObject({ kind: 'writable', value: { type: 'error', text: 'Error: no choice' } });
    expect(member('choice')!.json).toBeUndefined();
    agent.receive({ type: 'log', path: ['0', 'choice'] });
    expect(log).toHaveBeenLastCalledWith('$xd =', error);

    agent.receive({ type: 'write', path: ['0', 'choice'], json: '2' });
    await wait(150);
    expect(member('choice')).toMatchObject({ value: { text: '2' }, json: '2' });
  });

  it('logs the element and its values, keeping them as $xd', () => {
    const log = vi.spyOn(console, 'log').mockReturnValue();
    const logged = (path: string[]): unknown => {
      agent.receive({ type: 'log', path });
      return (globalThis as Record<string, unknown>)['$xd'];
    };
    agent.receive({ type: 'log', path: [] });
    expect(log).not.toHaveBeenCalled();

    select('x-agent-counter');
    expect(logged([])).toBe(counter);
    expect(logged(['0', 'count'])).toBe(1);
    expect(logged(['0', 'options', 'deep', 'list', '0'])).toBe(1);
    expect(logged(['0', 'options', 'none', 'list'])).toBeUndefined();
    expect(logged(['providers', '0', '0'])).toBe(counter.cart);
    expect(logged(['providers', '0', '0', 'items'])).toEqual(['apple']);
    expect(logged(['providers', '4', '0'])).toBeUndefined();
    expect(logged(['providers', '0', '9'])).toBeUndefined();
    expect(log).toHaveBeenLastCalledWith('$xd =', undefined);
  });

  it('highlights an element and lets the user choose one', () => {
    const { id } = last('tree')!.nodes[1];
    agent.receive({ type: 'highlight', id });
    expect(host.highlight).toHaveBeenLastCalledWith(counter);
    agent.receive({ type: 'highlight', id: undefined });
    expect(host.highlight).toHaveBeenLastCalledWith(undefined);

    agent.receive({ type: 'pick', active: true });
    expect(host.pick).toHaveBeenLastCalledWith(true);
    expect(last('picking')).toEqual({ type: 'picking', active: true });
  });

  it('selects the nearest element of the tree, through the shadow roots, and nothing out of them', () => {
    agent.select(counter.shadowRoot!.querySelector('p')!);
    expect(node().name).toBe('x-agent-counter');
    agent.select(document.body);
    expect(last('inspected')!.node).toBeUndefined();
  });

  it('selects from a form whose fields have the names of what it reads', () => {
    const form = counter.appendChild(document.createElement('form'));
    const field = form.appendChild(document.createElement('input'));
    for (const name of ['parentNode', 'isConnected', 'localName']) {
      Object.defineProperty(form, name, { configurable: true, value: field });
    }

    agent.select(field);
    expect(node().name).toBe('x-agent-counter');
    form.remove();
  });

  it('sends the differences the hydration found, and listens to the runtime only with a panel connected', async () => {
    mismatches.push({ host: 'x-a', detail: 'text' });
    await vi.waitFor(() => expect(last('mismatches')!.mismatches).toEqual([{ host: 'x-a', detail: 'text' }]), { timeout: 3000 });
    expect(hook).toEqual({ effect: expect.any(Function), connection: expect.any(Function) });

    agent.receive({ type: 'disconnect' });
    expect(hook).toEqual({ effect: undefined, connection: undefined });
    mismatches.length = 0;
  });

  it('records the updates while the panel asks for it', async () => {
    agent.receive({ type: 'record', active: true });
    expect(last('recording')).toEqual({ type: 'recording', active: true });
    counter.count.set(2);
    await wait(5);
    expect(last('update')!.update).toMatchObject({
      id: 1,
      causes: [{ name: 'Counter.count', previous: '1', next: '2' }],
      work: expect.arrayContaining([
        expect.objectContaining({ kind: 'effect', owner: '<x-agent-counter>', label: 'text' }),
        expect.objectContaining({ kind: 'effect', owner: '<x-agent-counter>', label: '() => void this.count()' })
      ]) as never
    });

    // An effect no component holds
    const stop = effect(() => void total());
    total.set(11);
    await wait(5);
    expect(last('update')!.update.work.find(({ owner }) => !owner)).toMatchObject({ kind: 'effect', label: '() => void total()' });
    stop();

    document.body.append(document.createElement('x-agent-shell'));
    await wait(5);
    const { work } = last('update')!.update;
    expect(work[0]).toMatchObject({ kind: 'render', owner: '<x-agent-shell>', depth: 0 });
    expect(work.find(({ kind, owner }) => kind === 'render' && owner === '<x-agent-counter>')).toMatchObject({ depth: 1 });
    expect(last('update')!.profile.find(({ owner }) => owner === '<x-agent-shell>')).toMatchObject({ renders: 1 });

    // A query whose elements changed, read by an effect
    shell.shadowRoot!.querySelector('x-plain')!.after(document.createElement('x-plain'));
    await wait(5);
    expect(last('update')!.update).toMatchObject({ causes: [{ name: 'Shell.plain', previous: 'Array(1)', next: 'Array(2)' }], work: [{ owner: '<x-agent-shell>', label: '() => void this.plain()' }] });

    agent.receive({ type: 'record', active: false });
    messages.length = 0;
    counter.count.set(3);
    await wait(5);
    expect(last('update')).toBeUndefined();
  });

  it('reads the application, and each value given by the injectors, once in a task for all the signals nothing names', async () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    void provideRoot([{ token: new DIToken<object>('settings'), value: new Proxy({}, { ownKeys }) }]);
    const inspectProviders = vi.fn(di.inspectProviders);
    agent.receive({ type: 'disconnect' });
    agent = new Agent([runtime, { ...di, inspectProviders }], host, hook, mismatches);
    agent.receive({ type: 'connect' });
    agent.receive({ type: 'record', active: true });
    const writeUnnamed = async () => {
      [1, 2, 3].forEach(value => signal(0).set(value));
      await wait(5);
    };

    await writeUnnamed();
    expect(last('update')!.update.causes.map(({ name }) => name)).toEqual(['(signal)', '(signal)', '(signal)']);
    expect(inspectProviders.mock.calls.filter(([element]) => element === shell)).toHaveLength(1);
    expect(ownKeys).toHaveBeenCalledOnce();

    await writeUnnamed();
    expect(inspectProviders.mock.calls.filter(([element]) => element === shell)).toHaveLength(2);
  });
});
