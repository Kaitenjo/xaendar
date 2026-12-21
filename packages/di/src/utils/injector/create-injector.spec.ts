// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectionNode } from '../../types/injection-node.type';
import type { Provider } from '../../types/provider.type';
import { CONNECTED, createInjector, defineClassProviders, disposeProviders, inject, LINKED, provideInitializer, provideOn, provideRoot, resetRoot } from './injector.utils';

// `DEV_MODE` read through a getter, so that a spec checks what a build for production leaves out
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

let tags = 0;

/**
 * Defines a custom element whose elements declare providers, and connects one below a parent.
 */
function connect(providers?: readonly (Provider | InitializerProvider)[], parent: ParentNode = document.body): HTMLElement {
  const Element = class extends HTMLElement {};
  if (providers) {
    defineClassProviders(Element, providers);
  }

  customElements.define(`x-injector-${tags++}`, Element);
  const element = new Element();
  parent.append(element);
  return element;
}

/**
 * A connected element below another one.
 */
function child(parent: ParentNode): HTMLElement {
  const element = document.createElement('div');
  parent.append(element);
  return element;
}

class Counter {
  public static created = 0;
  public readonly id = ++Counter.created;
}

/**
 * A value counting how many times it is disposed of.
 */
class Store {
  public disposed = 0;

  public [Symbol.dispose](): void {
    this.disposed++;
  }
}

const NAME = new DIToken<string>('NAME');
const OTHER = new DIToken<string>('OTHER');

afterEach(() => {
  devMode.value = true;
  resetRoot();
  document.body.replaceChildren();
});

describe('createInjector', () => {
  it('gives its values, created the first time, then the ones of its parents and of the root', async () => {
    await provideRoot([{ token: OTHER, value: 'root' }]);
    const factory = vi.fn(() => 'parent');
    const parent = createInjector([{ token: NAME, factory }], document);
    const injector = createInjector([Counter], parent);
    expect(factory).not.toHaveBeenCalled();
    const counter = inject(injector, Counter);
    expect(counter).toBeInstanceOf(Counter);
    expect(inject(injector, Counter)).toBe(counter);
    expect(inject(injector, NAME)).toBe('parent');
    expect(inject(injector, NAME)).toBe('parent');
    expect(factory).toHaveBeenCalledOnce();
    expect(inject(injector, OTHER)).toBe('root');
    expect(inject(injector, Counter, { self: true })).toBe(counter);
    expect(inject(injector, NAME, { self: true, optional: true })).toBeUndefined();
    expect(inject(injector, NAME, { skipSelf: true })).toBe('parent');
  });

  it('goes on from a node as its parent, its ancestors included', () => {
    const page = connect([{ token: NAME, value: 'page' }]);
    const injector = createInjector([], child(page));
    expect(inject(injector, NAME)).toBe('page');
  });

  it('gives the injector to its factories as their owner, which they inject from', () => {
    const page = connect([{ token: OTHER, value: 'page' }]);
    let owner: Node | undefined;
    const parent = createInjector([{ token: OTHER, value: 'parent' }], document);
    const injector = createInjector([{
      token: NAME,
      factory: node => {
        owner = node;
        return inject(OTHER);
      }
    }], parent);
    provideOn(page, injector);
    expect(inject(child(page), NAME)).toBe('parent');
    expect(owner).toBe(injector);
    expect(owner?.ownerDocument).toBe(document);
    expect(owner?.nodeType).toBe(0);
    expect(owner?.parentNode).toBe(parent);
  });

  it('tells the document of its parent', () => {
    const element = document.createElement('div');
    const owner = (parent: unknown): unknown => (createInjector([], parent as Node) as unknown as InjectionNode).ownerDocument;
    expect(owner(document)).toBe(document);
    expect(owner(element)).toBe(document);
    expect(owner(createInjector([], element))).toBe(document);
    expect(owner({ nodeType: 1, parentNode: null })).toBeNull();
  });

  it('cannot be injected from below a node not connected, which keeps no value at the root', () => {
    const factory = vi.fn(() => 'root');
    const ROOT = new DIToken<string>('ROOT', { factory });
    const detached = document.createElement('div');
    const injector = createInjector([], createInjector([], detached));
    expect(() => inject(injector, ROOT)).toThrow('an injector out of the DOM injects DIToken(ROOT) before being connected');
    expect(factory).not.toHaveBeenCalled();
    document.body.append(detached);
    expect(inject(injector, ROOT)).toBe('root');
  });

  it('disposes of its values, created again once injected again', () => {
    const injector = createInjector([Store, { token: NAME, value: 'name' }], document);
    const store = inject(injector, Store);
    expect(inject(injector, NAME)).toBe('name');
    injector[Symbol.dispose]();
    expect(store.disposed).toBe(1);
    const again = inject(injector, Store);
    expect(again).not.toBe(store);
    disposeProviders(injector);
    expect(again.disposed).toBe(1);
  });

  it('is disposed of at the end of the block holding it with using', () => {
    let store: Store;
    {
      using injector = createInjector([Store], document);
      store = inject(injector, Store);
    }
    expect(store.disposed).toBe(1);
  });

  it('shares one class between the injectors of a list, each one creating its own values', () => {
    const providers = [Counter] as const;
    const first = createInjector(providers, document);
    const second = createInjector(providers, document);
    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
    expect(Object.getPrototypeOf(createInjector([Counter], document))).not.toBe(Object.getPrototypeOf(first));
    expect(inject(first, Counter)).not.toBe(inject(second, Counter));
  });

  it('refuses the initializers, in a build for production too, before giving the server a way to start it', () => {
    delete (globalThis as Record<symbol, unknown>)[CONNECTED];
    const providers = [provideInitializer(() => undefined)];
    // @ts-expect-error the types refuse them too
    expect(() => createInjector(providers, document)).toThrow(new TypeError('createInjector() is given an initializer, which an injector out of the DOM never starts, never being connected: give it to the providers of a class (@Provide) or of the root (provideRoot())'));
    devMode.value = false;
    // @ts-expect-error the types refuse them too
    expect(() => createInjector(providers, document)).toThrow(new TypeError('createInjector(): initializers refused'));
    expect((globalThis as Record<symbol, unknown>)[CONNECTED]).toBeUndefined();
  });

  it('checks each provider against its own token', () => {
    // @ts-expect-error a number for a token of a string
    expect(inject(createInjector([{ token: NAME, value: 1 }], document), NAME)).toBe(1);
  });

  it('checks the multiple tokens of its providers in development', () => {
    const MANY = new DIToken<readonly number[]>('MANY');
    expect(() => createInjector([{ token: MANY, value: 1, multi: true }, { token: MANY, value: [2] }], document)).toThrow(TypeError);
  });
});

describe('provideOn', () => {
  it('gives the values of the injector to the node and below it, after the ones of its class', async () => {
    await provideRoot([{ token: OTHER, value: 'root' }]);
    const injector = createInjector([Counter, { token: NAME, value: 'injector' }], document);
    const page = connect([{ token: NAME, value: 'class' }]);
    provideOn(page, injector);
    const counter = inject(injector, Counter);
    expect(inject(child(child(page)), Counter)).toBe(counter);
    expect(inject(page, Counter)).toBe(counter);
    expect(inject(child(page), NAME)).toBe('class');
    expect(inject(child(page), OTHER)).toBe('root');
  });

  it('crosses the parents of the injector given to no node, never their node', () => {
    const other = connect([{ token: OTHER, value: 'other' }]);
    const outer = connect([{ token: OTHER, value: 'outer' }]);
    const parent = createInjector([{ token: NAME, value: 'parent' }], other);
    const page = connect(undefined, outer);
    provideOn(page, createInjector([], parent));
    expect(inject(child(page), NAME)).toBe('parent');
    expect(inject(child(page), OTHER)).toBe('outer');
  });

  it('stops at an injector given to a node: a class between the two nodes wins', () => {
    const outerInjector = createInjector([{ token: NAME, value: 'outer' }, { token: OTHER, value: 'outer' }], document);
    const outer = connect();
    provideOn(outer, outerInjector);
    const layout = connect([{ token: NAME, value: 'layout' }], outer);
    const inner = connect(undefined, layout);
    provideOn(inner, createInjector([], outerInjector));
    expect(inject(child(inner), NAME)).toBe('layout');
    expect(inject(child(inner), OTHER)).toBe('outer');
    provideOn(outer, null);
    expect(inject(child(inner), NAME)).toBe('outer');
  });

  it('gives one injector to several nodes, read through the ones above the node only', () => {
    const shared = createInjector([{ token: NAME, value: 'shared' }], document);
    const first = connect();
    const second = connect();
    provideOn(first, shared);
    provideOn(first, shared);
    provideOn(second, shared);
    const layout = connect([{ token: NAME, value: 'layout' }], first);
    const inner = connect(undefined, layout);
    provideOn(inner, createInjector([], shared));
    expect(inject(child(second), NAME)).toBe('shared');
    expect(inject(child(inner), NAME)).toBe('layout');
    provideOn(first, null);
    expect(inject(child(first), NAME, { optional: true })).toBeUndefined();
    // Still given to `second`, a sibling: read below `inner` as any other parent
    expect(inject(child(inner), NAME)).toBe('shared');
  });

  it('reads a parent injector given to a node that is no ancestor, and its parents', () => {
    const grand = createInjector([{ token: OTHER, value: 'grand' }], document);
    const parent = createInjector([{ token: NAME, value: 'parent' }], grand);
    provideOn(connect(), parent);
    const page = connect();
    provideOn(page, createInjector([], parent));
    expect(inject(child(page), NAME)).toBe('parent');
    expect(inject(child(page), OTHER)).toBe('grand');
  });

  it('reads a parent injector given to a node removed without leaving it', () => {
    const parent = createInjector([{ token: NAME, value: 'parent' }], document);
    const outer = connect();
    provideOn(outer, parent);
    const layout = connect([{ token: NAME, value: 'layout' }], outer);
    const inner = connect(undefined, layout);
    provideOn(inner, createInjector([], parent));
    expect(inject(child(inner), NAME)).toBe('layout');
    outer.remove();
    document.body.append(inner);
    expect(inject(child(inner), NAME)).toBe('parent');
  });

  it('reads an injector the nodes given its children share at the outer level, once per lookup', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const app = createInjector([{ token: TAGS, value: ['app'] }, { token: NAME, value: 'app' }], document);
    const outer = connect();
    provideOn(outer, createInjector([{ token: TAGS, value: ['outer'] }], app));
    const layout = connect([{ token: NAME, value: 'layout' }], outer);
    const inner = connect(undefined, layout);
    provideOn(inner, createInjector([{ token: TAGS, value: ['inner'] }], app));
    expect(inject(child(inner), TAGS, { merge: true })).toEqual(['app', 'outer', 'inner']);
    expect(inject(child(inner), NAME)).toBe('layout');
    expect(inject(inner, TAGS, { merge: true, self: true })).toEqual(['inner']);
  });

  it('reads an injector given to a node and to one below it at the outer node, once per lookup', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const shared = createInjector([{ token: TAGS, value: ['shared'] }, { token: NAME, value: 'shared' }], document);
    const outer = connect();
    provideOn(outer, shared);
    const layout = connect([{ token: NAME, value: 'layout' }], outer);
    const inner = connect(undefined, layout);
    provideOn(inner, shared);
    expect(inject(child(inner), TAGS, { merge: true })).toEqual(['shared']);
    expect(inject(child(inner), NAME)).toBe('layout');
  });

  it('stops the chain at the closest injector the nodes above read, past the ones they do not', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const first = createInjector([{ token: TAGS, value: ['first'] }], document);
    const second = createInjector([{ token: TAGS, value: ['second'] }], first);
    const third = createInjector([{ token: TAGS, value: ['third'] }], second);
    const top = connect();
    provideOn(top, first);
    const unrelated = connect(undefined, top);
    provideOn(unrelated, createInjector([{ token: TAGS, value: ['unrelated'] }], document));
    const disposed = connect(undefined, unrelated);
    const gone = createInjector([], document);
    provideOn(disposed, gone);
    gone[Symbol.dispose]();
    const middle = connect(undefined, disposed);
    provideOn(middle, second);
    const inner = connect(undefined, middle);
    provideOn(inner, third);
    expect(inject(child(inner), TAGS, { merge: true })).toEqual(['first', 'unrelated', 'second', 'third']);
  });

  it('refuses an injector descending from a node not connected, given to a connected node, as inject() refuses it', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const detached = document.createElement('div');
    const factory = vi.fn(() => 'injector');
    const page = connect();
    provideOn(page, createInjector([{ token: NAME, factory }, { token: TAGS, value: ['injector'] }], createInjector([], detached)));
    const name = page.localName;
    expect(() => inject(child(page), NAME)).toThrow(new Error(`the injector given to <${name}> injects DIToken(NAME) before being connected: the providers are found above it, once it is in its tree`));
    expect(() => inject(child(page), TAGS, { merge: true })).toThrow(`the injector given to <${name}> injects DIToken(TAGS) before being connected`);
    devMode.value = false;
    expect(() => inject(child(page), NAME)).toThrow(new Error(`the injector given to <${name}> injects DIToken(NAME): not connected`));
    expect(factory).not.toHaveBeenCalled();
    document.body.append(detached);
    expect(inject(child(page), NAME)).toBe('injector');
  });

  it('replaces the injector of a node, and leaves it with null', () => {
    const page = connect();
    const untouched = connect();
    provideOn(untouched, null);
    expect(LINKED in untouched).toBe(false);
    provideOn(page, createInjector([{ token: NAME, value: 'first' }], document));
    provideOn(page, createInjector([{ token: NAME, value: 'second' }], document));
    expect(inject(page, NAME)).toBe('second');
    provideOn(page, null);
    expect(inject(page, NAME, { optional: true })).toBeUndefined();
  });

  it('is unlinked from every node by the disposal of the injector, not by the one of a node', () => {
    const injector = createInjector([Store], document);
    const first = connect([{ token: NAME, value: 'class' }]);
    const second = connect();
    provideOn(first, injector);
    provideOn(second, injector);
    const store = inject(child(first), Store);
    disposeProviders(first);
    expect(store.disposed).toBe(0);
    expect(inject(child(second), Store)).toBe(store);
    injector[Symbol.dispose]();
    expect(store.disposed).toBe(1);
    expect(inject(child(first), Store, { optional: true })).toBeUndefined();
    expect((first as InjectionNode)[LINKED]).toBeUndefined();
    provideOn(first, null);
    provideOn(second, injector);
    expect(inject(child(second), Store)).not.toBe(store);
    expect(inject(child(first), Store, { optional: true })).toBeUndefined();
  });

  it('reads the injectors of a node with self, passes over them with skipSelf from the node, not from below it', () => {
    const page = connect([{ token: OTHER, value: 'class' }], connect([{ token: NAME, value: 'outer' }]));
    provideOn(page, createInjector([{ token: NAME, value: 'injector' }], createInjector([{ token: OTHER, value: 'parent' }], document)));
    expect(inject(page, NAME, { self: true })).toBe('injector');
    expect(inject(page, OTHER, { self: true })).toBe('class');
    expect(inject(page, NAME, { skipSelf: true })).toBe('outer');
    expect(inject(child(page), NAME, { skipSelf: true })).toBe('injector');
  });

  it('merges the values of each injector a node reads, between the ones of the node and of its ancestors', async () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    await provideRoot([{ token: TAGS, value: ['root'] }]);
    const outer = connect([{ token: TAGS, value: ['outer'] }]);
    const page = connect([{ token: TAGS, value: ['class'] }], outer);
    const parent = createInjector([{ token: TAGS, value: ['parent'] }], document);
    const injector = createInjector([{ token: TAGS, value: ['injector', 'more'] }, { token: NAME, factory: () => inject(TAGS, { merge: true }).join() }], parent);
    provideOn(page, injector);
    expect(inject(child(page), TAGS, { merge: true })).toEqual(['root', 'outer', 'parent', 'injector', 'more', 'class']);
    expect(inject(page, TAGS, { merge: true, self: true })).toEqual(['parent', 'injector', 'more', 'class']);
    expect(inject(page, TAGS, { merge: true, skipSelf: true })).toEqual(['root', 'outer']);
    expect(inject(page, NAME)).toBe('root,parent,injector,more');
    const bare = connect();
    provideOn(bare, createInjector([], document));
    expect(inject(bare, TAGS, { merge: true })).toEqual(['root']);
  });
});
