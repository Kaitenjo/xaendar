// @vitest-environment happy-dom
import type { _Effect as Effect } from '@xaendar/reactivity';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTAINER_SLOTS, HEADER } from '../costants';
import type { CustomElement as CustomElementType } from '../models/custom-element/custom-element';
import type { DevtoolsHook } from '../types/devtools/devtools-hook.type';
import type { NodeStrategy } from '../types/node-strategy.type';
import { _enableHostDirectives } from '../utils/enable-host-directives/enable-host-directives.util';

// The devtools give the page what they listen to before the runtime is evaluated
const { hook } = await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
  const hook = {} as DevtoolsHook;
  Object.assign(globalThis, { __XAENDAR_DEVTOOLS__: { hook } });
  return { hook };
});

const { computed, fromExternal, resource, signal, writableComputed } = await import('@xaendar/reactivity');
const { CustomDirective, CustomElement, Event: EventDecorator, HostAttribute, Model, Property, Query } = await import('../public-api');
_enableHostDirectives();
const { _scope, addCleanup } = await import('../utils/context/context.util');
const { _defineRender } = await import('../utils/render-registry/render-registry.util');
const { _bindEffect, _bindSite } = await import('../signals/binding/binding');
const { _if } = await import('../utils/if/if.util');
const { createQuerySignal, ROOT_SCOPE, toMatcher } = await import('../signals/query/query');
const { queryContentTemplate } = await import('../decorators/query/query.decorator');
const { bindWhen } = await import('../utils/when-binding/when-binding.util');
const { createComponent } = await import('../utils/component-creation/component-creation.util');
const { createFixture, destroyFixtures } = await import('../utils/component-fixture/component-fixture.util');
const { _createEffect: createEffect } = await import('@xaendar/reactivity');
const { claimShadowRoot } = await import('../utils/claim-nodes/claim-nodes.util');
const { describeEffect, getAppliedDirectives, getEffects, getLifecycleState, getReader, getSignalKind, getSignalNode, getSources, inspectMembers, isComponent, isEffect, isWritableSignal, readSignal, readWritten, writeSignal } = await import('./index');

type Class = abstract new (...args: never[]) => object;

/**
 * Applies the decorators of accessors to a class, as the ones of its body would, reading each accessor through its getter.
 */
const decorate = (klass: Class, metadata: object, accessors: Record<string, (...args: never[]) => unknown>): void => {
  for (const [name, decorator] of Object.entries(accessors)) {
    const store = new WeakMap<object, unknown>();
    const target = { get(this: object) { return store.get(this); }, set(this: object, value: unknown) { store.set(this, value); } };
    const context = { kind: 'accessor', name, static: false, private: false, metadata, addInitializer: () => undefined, access: {} };
    const result = (decorator as unknown as (target: object, context: object) => PropertyDescriptor)(target, context);
    Object.defineProperty(klass.prototype, name, { configurable: true, get: result.get ?? target.get, set: result.set ?? target.set });
  }
};

class Mark extends CustomDirective { }

/**
 * Component with a member of each kind, whose template renders a text, an `@if` and a block waiting for its `when`.
 */
class Counter extends CustomElement {
  public count = signal(1);
  public double = computed(() => this.count() * 2);
  public label = 'a';
  declare public size: ReturnType<typeof signal<number>>;
  declare public items: () => Element[];

  constructor() {
    super();
    this.effect(() => {
      this.count();
    });
  }
}

const metadata: Record<string, unknown> = { selector: 'x-devtools-counter', hostDirectives: [Mark] };
decorate(Counter, metadata, {
  step: Property(2, { alias: 'by' }) as never,
  size: Model(3) as never,
  items: Query.all('b') as never,
  first: Query('b') as never,
  done: EventDecorator() as never
});
(HostAttribute('title') as unknown as (value: undefined, context: object) => void)(undefined, { kind: 'field', name: 'count', metadata, static: false, private: false, addInitializer: () => undefined, access: { get: (owner: Counter) => owner.count } });
(HostAttribute('class') as unknown as (value: undefined, context: object) => void)(undefined, { kind: 'field', name: 'label', metadata, static: false, private: false, addInitializer: () => undefined, access: { get: (owner: Counter) => () => `n${owner.count()}` } });
Object.defineProperty(Counter, Symbol.for('Symbol.metadata'), { value: metadata });

const _updateText = (scope: unknown, node: Text): void => {
  node.data = String((scope as [never, never, Counter])[2].count());
};
const indexed = { update: (scope: unknown) => void (scope as [never, never, Counter])[2].count(), effect: 2, target: 3, indexed: true as const, name: 'value' };
const site = { update: _updateText, effect: 0, target: 1 };
const silent = { update: () => undefined, effect: 4 };
_defineRender(Counter, function (this: CustomElementType, nodeStrategy: NodeStrategy) {
  // The nodes, then the slots of the bindings, then the container of the @if
  const bindings = HEADER + 1;
  const inline = bindings + 5;
  const context = _scope(null, { size: inline + 2 + 6, nodes: HEADER, bindings, sites: [site, indexed, silent], containers: inline + 2 } as never, nodeStrategy, this);
  const root = this.shadowRoot as unknown as HTMLElement;
  const text = root.appendChild(document.createTextNode(''));
  _bindSite(context, site as never, text);
  _bindSite(context, indexed as never, root.appendChild(document.createElement('b')));
  _bindSite(context, silent as never);
  const condition = () => (this as Counter).count() > 0;
  // A branch rendered in the scope of its block, one of its bindings in a slot and one in the cleanups of the branch
  const inlineSite = { update: _updateText, effect: 0 };
  const inlineBranch = {
    base: inline, size: 2, nodes: [], sites: [inlineSite], cleanup: 1,
    block: () => {
      _bindSite(context, inlineSite as never, text);
      _bindEffect(context, function inBranch() { count(); }, context, text, { name: 'inline' });
    }
  };
  _if(root, context, null, { branches: [{ ...inlineBranch, condition }] } as never);
  // A branch with a scope of its own
  const block = (_parent: unknown, parent: never) => {
    const child = _scope(parent, { size: HEADER, nodes: HEADER } as never);
    _bindEffect(child, function inScope() { count(); }, child, text, { name: 'scoped' });
    return child;
  };
  _if(root, context, null, { expression: condition, branches: [{ block, condition: [true] }], container: 1 } as never);
  // What another directive holds: a scope kept by its cleanup
  const held = _scope(context, { size: HEADER, nodes: HEADER } as never);
  _bindEffect(held, function inHeld() { count(); }, held, text, { name: 'held' });
  addCleanup(context, { scope: held } as never);
  addCleanup(context, () => undefined);
  // A binding also reading a variable of the template, and the `when` of a block
  _bindEffect(context, function _runLet() { count(); }, context, undefined, undefined, [7]);
  _bindEffect(context, () => undefined, context, undefined, undefined, [7]);
  bindWhen(context, function checkWhen() { count(); }, { parentContext: context }, undefined);
  return context;
});
customElements.define('x-devtools-counter', Counter);
const count = signal(0);

/**
 * Component without members, directives nor bindings.
 */
class Bare extends CustomElement { }
Object.defineProperty(Bare, Symbol.for('Symbol.metadata'), { value: { selector: 'x-devtools-bare' } });
_defineRender(Bare, () => _scope(null, { size: HEADER, nodes: HEADER } as never));
customElements.define('x-devtools-bare', Bare);

const names = (effects: Effect[]): string[] => effects.map(effect => describeEffect(effect).label);

const NO_HOOK: DevtoolsHook = { effect: undefined, connection: undefined, mismatch: undefined };

afterEach(() => {
  Object.assign(hook, NO_HOOK);
  destroyFixtures();
});

describe('@xaendar/core/devtools', () => {
  it('lists the members of a component', () => {
    const { element } = createFixture(Counter as never) as unknown as { element: Counter };

    expect(inspectMembers(element as never).map(({ name, kind, alias }) => [name, kind, alias])).toEqual([
      ['step', 'input', 'by'],
      ['size', 'model', undefined],
      ['items', 'query', undefined],
      ['first', 'query', undefined],
      ['count', 'signal', undefined],
      ['double', 'computed', undefined],
      ['label', 'field', undefined],
      ['sizeChange', 'event', undefined],
      ['done', 'event', undefined]
    ]);
    expect(inspectMembers(new Mark() as never)).toEqual([]);
  });

  it('tells what created a signal, and reads, writes and finds its node', () => {
    const { element } = createFixture(Counter as never) as unknown as { element: Counter & Record<string, () => unknown> };
    const writable = writableComputed(() => count());
    const state = new Signal.State(1);
    const derived = new Signal.Computed(() => state.get() + 1);
    const loading = resource(() => undefined, { loader: async () => 1 } as never, { owner: null }) as unknown as () => unknown;

    expect([element.count, element.double, writable, element['step'], element.size, element['items'], loading, state, derived, () => 1, {}, null].map(getSignalKind))
      .toEqual(['signal', 'computed', 'writable', 'input', 'model', 'query', 'resource', 'state', 'derived', undefined, undefined, undefined]);
    expect([element.count, element.double, writable, element['step'], element.size, element['items'], loading, state, derived, 1].map(isWritableSignal))
      .toEqual([true, false, true, true, true, false, false, true, false, false]);
    expect([element.count, state, derived].map(value => readSignal(value))).toEqual([1, 1, 2]);
    expect(getSignalNode(element.count)).toBeInstanceOf(Signal.State);
    expect(getSignalNode(state)).toBe(state);
    expect(getSignalNode(derived)).toBe(derived);
    expect(getSignalNode(writable)).toBeInstanceOf(Signal.Computed);
    expect(getSignalNode(() => 1)).toBeUndefined();

    writeSignal(element.count, 5);
    writeSignal(element['step'], 6);
    writeSignal(state, 7);
    expect([element.count(), element['step'](), derived.get()]).toEqual([5, 6, 8]);
  });

  it('finds the node of a query, a required one matching nothing included, and none for the templates passed as content', () => {
    const { element } = createFixture(Counter as never);
    const items = createQuerySignal(element as never, { matcher: toMatcher('b'), many: true, scope: ROOT_SCOPE });
    const missing = createQuerySignal(element as never, { matcher: toMatcher('x-none'), many: false, scope: ROOT_SCOPE, required: 'No element' });
    const nodes = [items, missing].map(getSignalNode);

    expect(nodes.map(node => (node as Signal.State<unknown>).get())).toEqual([[...element.shadowRoot!.querySelectorAll('b')], null]);
    expect(getSignalNode(items)).toBe(nodes[0]);
    expect(getSignalNode(queryContentTemplate(element as never, 'row'))).toBeUndefined();
  });

  it('takes a proxy refusing to be read for no signal', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    const called = Proxy.revocable(() => 1, {});
    revoke();
    called.revoke();
    expect([proxy, called.proxy].map(getSignalKind)).toEqual([undefined, undefined]);
    expect(isWritableSignal(proxy)).toBe(false);
  });

  it('tells the parent of a component of a model it writes', () => {
    const { element } = createFixture(Counter as never) as unknown as { element: Counter };
    const listener = vi.fn();
    element.addEventListener('sizeChange' as never, listener);
    writeSignal(element.size, 9);

    expect(listener).toHaveBeenCalledOnce();
    expect(element.size()).toBe(9);
  });

  it('reads a resource as its status, its value and its error', async () => {
    const loaded = resource(() => 1, async () => 'ok', { owner: null });
    const failed = resource(() => 1, async () => { throw new Error('no'); }, { owner: null });
    await vi.waitFor(() => expect(failed.status()).toBe('error'));

    expect(readSignal(loaded)).toEqual({ status: 'resolved', value: 'ok' });
    expect(readSignal(failed)).toEqual({ status: 'error', value: undefined, error: new Error('no') });
  });

  it('gives the signals a writable computed one reads and is read by, without the ones it runs with', () => {
    const choices = new Signal.State(1);
    const writable = writableComputed(() => choices.get());
    const node = getSignalNode(writable) as Signal.Computed<unknown>;
    const reader = new Signal.Computed(() => writable());
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch(reader);
    const read = () => {
      reader.get();
      return [getSources(reader), getSources(node), (Signal.subtle.introspectSinks(choices) as Signal.Computed<unknown>[]).map(getReader), [getReader(reader)]];
    };
    const expected = [[node], [choices], [node], [reader]];
    expect(read()).toEqual(expected);

    writable.set(2);
    expect(read()).toEqual(expected);
    watcher.unwatch(reader);
  });

  it('takes the value a writable computed signal held before the error of its callback for a new one', () => {
    const fails = signal(false);
    const writable = writableComputed(() => {
      if (fails()) {
        throw new Error('no');
      }

      return 1;
    });
    const unchanged = new Array<boolean | undefined>();
    const { set } = Signal.State.prototype;
    const spy = vi.spyOn(Signal.State.prototype, 'set').mockImplementation(function (this: Signal.State<unknown>, value) {
      set.call(this, value);
      unchanged.push(readWritten(this)?.unchanged);
    });
    writable();
    writable.set(1);
    fails.set(true);
    expect(() => writable()).toThrow('no');
    writable.set(1);
    writable();
    writable.set(1);
    spy.mockRestore();
    expect(unchanged).toEqual([true, undefined, false, true]);
  });

  it('reads what a write gave the signals whose node written does not hold their value', async () => {
    const written = new Array<Signal.State<unknown>>();
    const set = vi.spyOn(Signal.State.prototype, 'set').mockImplementation(function (this: Signal.State<unknown>) {
      written.push(this);
    });
    const plain = signal(1);
    const writable = writableComputed(() => 1);
    plain.set(2);
    writable.set(5);
    set.mockRestore();
    expect(written.map(readWritten)).toEqual([undefined, { node: getSignalNode(writable), value: 5, unchanged: false }]);

    const loaded = resource(() => 1, async () => 'ok', { owner: null });
    await vi.waitFor(() => expect(loaded.status()).toBe('resolved'));
    expect(readWritten(getSignalNode(loaded)!)).toEqual({ node: getSignalNode(loaded), value: { status: 'resolved', value: 'ok' }, unchanged: false });

    let read = (): number => 3;
    let tell!: () => void;
    const followed = fromExternal(onChange => {
      tell = onChange;
      return () => undefined;
    }, () => read());
    const stop = createEffect(() => {
      try {
        followed();
      } catch {
        // Read below
      }
    });
    await vi.waitFor(() => expect(readWritten(getSignalNode(followed)!)!.value).toBe(3));
    read = () => { throw new Error('no'); };
    tell();
    expect(readWritten(getSignalNode(followed)!)!.value).toEqual(new Error('no'));
    stop.dispose();
  });

  it('finds the effects of a component and tells what they update', () => {
    const { element } = createFixture(Counter as never) as unknown as { element: Counter };
    const effects = getEffects(element as never);

    expect(names(effects)).toEqual(['text', 'value', '@if', '@switch', 'held', '@let', 'when', '() => { this.count(); }', 'host title', 'host class', 'text', 'inline', 'scoped']);
    expect(describeEffect(effects[0])).toEqual({ kind: 'binding', label: 'text', owner: element, node: element.shadowRoot!.firstChild });
    expect(describeEffect(effects[1]).node).toBe(element.shadowRoot!.querySelector('b'));
    expect(describeEffect(effects[7])).toMatchObject({ kind: 'effect', owner: undefined, node: undefined });
    expect(getEffects(createFixture(Bare).element)).toEqual([]);
    expect(describeEffect(effects[8])).toEqual({ kind: 'host', label: 'host title', owner: element, node: element });
  });

  it('finds the effects of a branch rendered in the scope of its block with no slot for its cleanups', () => {
    const context = _scope(null, { size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER + 1 } as never);
    const inlineSite = { update: () => void count(), effect: 0, name: 'inline' };
    const branch = { base: HEADER, size: 1, nodes: [], sites: [inlineSite], condition: () => true, block: () => _bindSite(context, inlineSite as never) };
    _if(document.createElement('div'), context, null, { branches: [branch] } as never);

    expect(names(getEffects({ _xdContext: context } as never))).toEqual(['inline']);
  });

  it('finds the bindings of a component created in code among the effects of its owner', () => {
    const { element } = createFixture(Bare);
    const { destroy } = createComponent(Counter as never, { owner: element, properties: [{ by: () => count() }] } as never);

    expect(names(getEffects(element))).toEqual(['step']);
    destroy();
    expect(getEffects(element)).toEqual([]);
  });

  it('describes an effect of no component, a long one cut, and the one of a resource', () => {
    const effect = createEffect(() => void 'a text long enough for its source to be cut where the label of an effect ends, well after eighty characters');
    const run = vi.fn((_effect: Effect, start: () => void) => start());
    hook.effect = run;
    const loading = resource(() => 1, async () => 1, { owner: { effect: ((fn: () => void, options: object) => createEffect(fn, options)) as never } });
    loading();

    expect(describeEffect(effect).label).toHaveLength(80);
    expect(describeEffect(effect).label.endsWith('…')).toBe(true);
    expect(describeEffect(run.mock.calls[0][0])).toEqual({ kind: 'resource', label: 'resource()', owner: undefined, node: undefined });
  });

  it('describes a binding on a directive by the element it is applied to, and one it knows nothing of', () => {
    const element = document.createElement('i');
    const scope = _scope(null, { size: HEADER, nodes: HEADER } as never);
    const run = vi.fn((_effect: Effect, start: () => void) => start());
    hook.effect = run;
    _bindEffect(scope, () => { count(); }, scope, { element });

    expect(describeEffect(run.mock.calls[0][0])).toEqual({ kind: 'binding', label: 'binding', owner: undefined, node: element });
  });

  it('tells an effect from a computed signal and any other value, and names both kinds of @render', () => {
    const scope = _scope(null, { size: HEADER, nodes: HEADER } as never);
    const run = vi.fn((_effect: Effect, start: () => void) => start());
    hook.effect = run;
    _bindEffect(scope, function _runRender() { count(); }, scope);
    _bindEffect(scope, function _runRenderRef() { count(); }, scope);
    const effects = run.mock.calls.map(([effect]) => effect);

    expect(names(effects)).toEqual(['@render', '@render']);
    expect(effects.every(isEffect)).toBe(true);
    expect(isEffect(getSignalNode(computed(() => 1)))).toBe(false);
    expect(isEffect(undefined)).toBe(false);
  });

  it('finds the components, their state and the directives of an element', () => {
    const { element } = createFixture(Counter as never) as unknown as { element: Counter };

    expect(isComponent(element)).toBe(true);
    expect(isComponent(document.body)).toBe(false);
    expect(getLifecycleState(element as never)).toBe('rendered');
    expect(getAppliedDirectives(element)).toEqual([expect.any(Mark)]);
    expect(getAppliedDirectives(document.body)).toEqual([]);
  });

  it('calls the hook in place of the runs of the effects and of the connections, until they are removed', async () => {
    const calls = new Array<string>();
    Object.assign(hook, {
      effect: (_effect, run) => { calls.push('effect'); run(); },
      connection: (component, run) => { calls.push(`connect ${component.localName}`); run(); calls.push('connected'); }
    } satisfies DevtoolsHook);
    const { element } = createFixture(Counter as never) as unknown as { element: Counter };
    expect(calls[0]).toBe('connect x-devtools-counter');
    expect(calls.at(-1)).toBe('connected');
    expect(calls.filter(call => call === 'effect').length).toBeGreaterThan(5);

    Object.assign(hook, NO_HOOK);
    calls.length = 0;
    element.count.set(2);
    await Promise.resolve();
    expect(calls).toEqual([]);
    expect(element.shadowRoot!.firstChild!.textContent).toBe('2');
  });

  it('tells what the server rendered differently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mismatch = vi.fn();
    hook.mismatch = mismatch;
    const host = document.createElement('x-other');
    host.attachShadow({ mode: 'open' }).innerHTML = '<u></u>';
    claimShadowRoot(host.shadowRoot!).end(host.shadowRoot!, _scope(null, { size: HEADER, nodes: HEADER } as never));

    expect(mismatch).toHaveBeenCalledExactlyOnceWith('x-other', expect.stringContaining('the browser does not render'));
    warn.mockRestore();
  });
});
