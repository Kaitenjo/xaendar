// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { CONTAINER_SLOTS, HEADER, LAYOUT, LEAVE_HANDLER, MAX_BLOCK_RENDERS } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { _Context } from '../../types/context.type';
import type { ForConfig } from '../../types/for-config.type';
import type { IterationVariables } from '../../types/iteration-variables.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import type { _ScopeLayout } from '../../types/scope-layout.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

const { _read, _scope, clear, containerSlot, ELEMENT_LAYOUT, EMPTY_LAYOUT, mountNode, nodesEnd, refresh, update } = await import('../context/context.util');
const { markLeavingScope } = await import('../leaving/leaving.util');
const { _for, _iterationVariables } = await import('./for.util');
const { _if } = await import('../if/if.util');
const { _client } = await import('../client/client.util');
const { _hydrate } = await import('../hydrate/hydrate.util');
const { _renderTemplate } = await import('../template/template.util');
const { _try } = await import('../try/try.util');
const { _bindEffect } = await import('../../signals/binding/binding');
const { signal } = await import('@xaendar/reactivity');
const { _assertPortable, _creatingRow } = await import('../portable/portable.util');
const { _observeRows } = await import('../rows-observer/rows-observer.util');

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/*
  happy-dom has no moveBefore: it moves the node as insertBefore does, without the state-preserving semantics
  of the browsers, which keep the moved custom elements connected
*/
const moveBefore = vi.fn(function (this: Element, node: Node, child: Node | null) {
  Node.prototype.insertBefore.call(this, node, child);
});
Object.assign(Element.prototype, { moveBefore });

type Context = _Context;

/**
 * Freezes an object and every object it holds, functions excluded, so that a write into it throws in strict mode.
 */
function deepFreeze<Value extends object>(value: Value): Value {
  const members = Object.values(value);
  for (let i = 0; i < members.length; i++) {
    const member: unknown = members[i];
    if (member && typeof member === 'object') {
      deepFreeze(member);
    }
  }

  return Object.freeze(value);
}

/**
 * The layout of a scope declaring some variables, followed by some nodes and by the containers of some blocks.
 */
function layoutOf(count: number, nodes = 0, containers = 0): _ScopeLayout {
  const layout: _ScopeLayout = { size: HEADER + count + nodes + CONTAINER_SLOTS * containers, nodes: HEADER + count };
  return containers ? { ...layout, containers: HEADER + count + nodes } : layout;
}

/**
 * The layout of a row with room for three nodes at its top and a block.
 */
const WIDE_LAYOUT = layoutOf(0, 3, 1);

/**
 * Creates the scope rendering a `@for`, holding a node and the container of the block.
 */
function createRoot() {
  return _scope(null, layoutOf(0, 1, 1));
}

/**
 * Creates the scope of an item declaring the variables given, with room for two nodes at its top and a block.
 */
const itemScope = (parentContext: Context, variables?: IterationVariables | null) => _scope(parentContext, layoutOf(variables?.used.length ?? 0, 2, 1));

/**
 * The first slot of a scope free for a node, as the compiler gives them in order.
 */
function freeSlot(context: Context): number | undefined {
  for (let i = context[LAYOUT].nodes; i < nodesEnd(context); i++) {
    if (!context[i]) {
      return i;
    }
  }

  return undefined;
}

/**
 * Registers in a scope a binding for each identifier given, and returns the identifiers whose binding ran again since.
 */
function refreshedIds(scope: Context, ids: readonly number[]): number[] {
  const runs = new Array<number>();
  let rendering = true;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    _bindEffect(scope, () => rendering || runs.push(id), null, undefined, undefined, [id]);
  }

  rendering = false;
  return runs;
}

type Body = (parentNode: HTMLElement, itemContext: Context, text: string, reference: Node | null) => void;
type Options = { withNodes?: boolean, variables?: IterationVariables | null, body?: Body, last?: true, empty?: ForConfig['empty'] };

/**
 * Every variable of a `@for`, declared by its own name.
 */
const ALL_VARIABLES: IterationVariables = { used: ['item', '$index', '$first', '$last', '$even', '$odd'], ids: [0, 1, 2, 3, 4, 5] };

/**
 * Reads the values of the variables an item declares.
 */
const valuesOf = (context: Context, { used }: IterationVariables = ALL_VARIABLES) => used.map((_variable, index) => context[HEADER + index]);

const renderItem: Body = (parentNode, itemContext, text, reference) => {
  const li = document.createElement('li');
  li.textContent = text;
  mountNode(li, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
};

/**
 * Wraps `body` into `depth` nested `@if` blocks, so that the first node owned by the
 * item context is an anchor comment and the actual content lives in a descendant context.
 */
function nestedIf(depth: number, body: Body = renderItem, condition = () => true): Body {
  return depth === 0 ? body : (parentNode, itemContext, text, reference) => {
    _if(parentNode, itemContext, reference as Comment | null, {
      slot: freeSlot(itemContext),
      branches: [{
        condition,
        block: (blockParent, blockContext, blockReference) => {
          const branchContext = _scope(blockContext, layoutOf(0, 2, 1));
          nestedIf(depth - 1, body, condition)(blockParent, branchContext, text, blockReference);
          return branchContext;
        }
      }]
    });
  };
}

/**
 * Renders the item text inside an `<li>` through a child context, as the compiler does for the children of an element.
 */
const renderItemWithChildren: Body = (parentNode, itemContext, text, reference) => {
  const li = document.createElement('li');
  mountNode(li, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
  // The scope of the children, held by the container of the item, tracks the text it renders into the element
  const children = _scope(itemContext, ELEMENT_LAYOUT);
  itemContext[containerSlot(itemContext)] = children;
  mountNode(document.createTextNode(text), li, children, null, HEADER);
};

const nodeTexts =(parent: HTMLElement) => Array.from(parent.childNodes).map(node => node.textContent);

function setup(initial: Iterable<unknown>, { withNodes = true, variables = ALL_VARIABLES, body = renderItem, last, empty }: Options = {}) {
  const parent = document.body.appendChild(document.createElement('ul'));
  onTestFinished(() => parent.remove());
  if (last) {
    // The @for follows another node of its parent, which the items are appended after
    parent.appendChild(document.createElement('i')).textContent = 'i';
  }

  const context = createRoot();
  const items = signal<Iterable<unknown>>(initial);
  // The contexts of the items created, in order of creation
  const entries = new Array<Context>();
  const forFn = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
    const itemContext = itemScope(parentContext, variables);
    if (variables) {
      _iterationVariables(itemContext, list, index, variables);
    }
    entries.push(itemContext);
    if (withNodes) {
      body(parentNode, itemContext, String(list[index]), reference);
    }
    return itemContext;
  });

  _for(parent, context, null, { items: () => items(), track: (_context, item) => item as string, block: forFn, variables: variables ?? undefined, last, slot: last ? undefined : HEADER, empty });

  const texts = () => Array.from(parent.querySelectorAll('li')).map(li => li.textContent);
  const change = async (next: Iterable<unknown>) => {
    items.set(next);
    await flush();
  };

  return { parent, context, forFn, entries, texts, change };
}

describe('_for with rows writing its items', () => {
  /**
   * Renders a @for whose rows call `write` with their item as they render, as the input of a component or the onInit
   * of a directive would write a signal.
   */
  function writingFor(read: () => Iterable<unknown>, write: (item: unknown) => void, context = createRoot()) {
    const parent = document.createElement('ul');
    const forFn = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
      const itemContext = itemScope(parentContext);
      renderItem(parentNode, itemContext, String(list[index]), reference);
      write(list[index]);
      return itemContext;
    });
    const items = vi.fn(read);
    _for(parent, context, null, { items, track: (_context, item) => item as string, block: forFn, slot: HEADER });
    const texts = () => Array.from(parent.querySelectorAll('li')).map(li => li.textContent);
    return { forFn, items, texts };
  }

  it('renders its items again when a row created in a later run writes them', async () => {
    const list = signal(['a']);
    const { texts } = writingFor(() => list(), item => item === 'b' && list.set([...list(), 'c']));
    expect(texts()).toEqual(['a']);

    list.set(['a', 'b']);
    await flush();
    expect(texts()).toEqual(['a', 'b', 'c']);

    // Still listening: the next change renders the rows again
    list.set(['c']);
    await flush();
    expect(texts()).toEqual(['c']);
  });

  it('renders its items again when a row of its first run writes them', () => {
    const list = signal(['a']);
    const { texts } = writingFor(() => list(), item => item === 'a' && list.set(['b']));
    expect(texts()).toEqual(['b']);
  });

  it('reads its items no more once a row it creates cleared the scope holding it', async () => {
    const list = signal(['a']);
    const context = createRoot();
    const { items } = writingFor(() => list(), item => item === 'b' && clear(context, true), context);
    items.mockClear();

    list.set(['a', 'b']);
    await flush();
    expect(items).toHaveBeenCalledOnce();
  });

  it('renders nothing again when the items read again are the same ones in another array', async () => {
    const list = signal(['a']);
    const other = signal(0);
    const { forFn, items, texts } = writingFor(() => list().filter(() => true), () => other.set(other() + 1));
    expect(items).toHaveBeenCalledTimes(2);

    list.set(['a', 'b']);
    await flush();
    expect(texts()).toEqual(['a', 'b']);
    expect(forFn).toHaveBeenCalledTimes(2);
    expect(items).toHaveBeenCalledTimes(4);
  });

  it('renders once the items built at each read, whose keys are the ones rendered, and again when their keys change', async () => {
    const names = signal(['a']);
    const parent = document.createElement('ul');
    const forFn = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
      const itemContext = itemScope(parentContext);
      renderItem(parentNode, itemContext, (list[index] as { name: string }).name, reference);
      if (names().length === 2) {
        names.set(['a', 'b', 'c']);
      }

      return itemContext;
    });
    _for(parent, createRoot(), null, { items: () => names().map(name => ({ name })), track: (_context, item) => (item as { name: string }).name, block: forFn, slot: HEADER });
    expect(forFn).toHaveBeenCalledTimes(1);

    names.set(['a', 'b']);
    await flush();
    expect(Array.from(parent.querySelectorAll('li')).map(li => li.textContent)).toEqual(['a', 'b', 'c']);
    expect(forFn).toHaveBeenCalledTimes(3);
  });

  it('renders once the items built at each read of a @for without track, whose rows are new at each update, and again when a row changes their number', async () => {
    const names = signal(['a', 'b']);
    const { forFn, texts } = writingFor(() => names().map(name => Object.assign(Object.create({ toString: () => name }), { name })), item => String(item) === 'c' && names().length === 1 && names.set(['c', 'd']));
    expect(texts()).toEqual(['a', 'b']);
    expect(forFn).toHaveBeenCalledTimes(2);

    names.set(['a', 'e']);
    await flush();
    expect(texts()).toEqual(['a', 'e']);
    expect(forFn).toHaveBeenCalledTimes(4);

    names.set(['c']);
    await flush();
    expect(texts()).toEqual(['c', 'd']);
  });

  it('renders the items a row left before throwing in a later run, reporting the error, and no row when the items are the same', async () => {
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));
    onTestFinished(() => queue.mockRestore());
    const list = signal(['a']);
    const { texts } = writingFor(() => list(), item => {
      if (item === 'b') {
        list.set(['a', 'c']);
      }

      if (item !== 'a' && item !== 'c') {
        throw new Error(`${String(item)} failed`);
      }
    });

    list.set(['a', 'b']);
    await flush();
    expect(texts()).toEqual(['a', 'c']);
    expect(errors).toEqual([new Error('b failed')]);

    list.set(['a', 'd']);
    await flush();
    expect(texts()).toEqual([]);
    expect(errors).toEqual([new Error('b failed'), new Error('d failed')]);
  });

  it('suggests a key once its rows keep writing their items as other objects without track', () => {
    const list = signal([{ clicks: 0 }]);
    expect(() => writingFor(() => list(), () => list.set([{ clicks: 0 }]))).toThrow('its rows keep changing its items. Without `track`, an item written again as another object is a new row: track a key it keeps');
  });

  it('throws once its rows keep changing its items', () => {
    const list = signal<number[]>([0]);
    expect(() => writingFor(() => list(), item => list.set([(item as number) + 1])))
      .toThrow(new Error(`A @for rendered ${MAX_BLOCK_RENDERS} times in a row: its rows keep changing its items`));
  });

  it('throws a short message in a build for production', () => {
    const list = signal<number[]>([0]);
    devMode.value = false;
    try {
      expect(() => writingFor(() => list(), item => list.set([(item as number) + 1]))).toThrow(new Error('@for: endless renders'));
    } finally {
      devMode.value = true;
    }
  });
});

describe('_for', () => {
  it('renders an item for each entry, in order', () => {
    const { texts, forFn } = setup(['a', 'b', 'c']);
    expect(texts()).toEqual(['a', 'b', 'c']);
    expect(forFn).toHaveBeenCalledTimes(3);
  });

  it('keeps an entry per occurrence of a repeated key', async () => {
    const { texts, forFn, change } = setup(['a', 'a', 'b']);
    expect(texts()).toEqual(['a', 'a', 'b']);

    await change(['b', 'a', 'a', 'a']);
    expect(texts()).toEqual(['b', 'a', 'a', 'a']);
    expect(forFn).toHaveBeenCalledTimes(4);

    // Three occurrences of a key kept reuse their three rows
    await change(['a', 'a', 'a', 'b']);
    expect(texts()).toEqual(['a', 'a', 'a', 'b']);
    expect(forFn).toHaveBeenCalledTimes(4);

    await change(['a', 'b']);
    expect(texts()).toEqual(['a', 'b']);
    expect(forFn).toHaveBeenCalledTimes(4);
  });

  it('matches the rows of any change with the keys of the items, the repeated ones by occurrence, creating and destroying only the difference', async () => {
    const { entries, forFn, parent, change } = setup([]);
    const keysOf = () => entries.filter(entry => parent.contains(entry[HEADER + ALL_VARIABLES.used.length] as Node)).map(entry => String(entry[HEADER])).sort();
    let previous = new Array<string>();
    // A fixed sequence of numbers looking random, so that a failure repeats
    let seed = 7;
    const next = (limit: number) => (seed = seed * 48271 % 2147483647) % limit;
    for (let step = 0; step < 200; step++) {
      const list = previous.slice();
      for (let edit = next(4); edit >= 0; edit--) {
        next(2) ? list.splice(next(list.length + 1), next(3)) : list.splice(next(list.length + 1), 0, 'abcdef'[next(6)]);
      }

      const left = list.slice();
      let kept = 0;
      for (let i = 0; i < previous.length; i++) {
        const index = left.indexOf(previous[i]);
        if (index !== -1) {
          left.splice(index, 1);
          kept++;
        }
      }

      forFn.mockClear();
      await change(list);

      expect(nodeTexts(parent)).toEqual([...list, 'for']);
      expect(keysOf()).toEqual(list.toSorted());
      expect(forFn).toHaveBeenCalledTimes(list.length - kept);
      previous = list;
    }
  });

  it('puts in a Map only the rows between the ones whose keys stay at the start and at the end of the list, none when one is added or removed', async () => {
    const { change, texts } = setup(['a', 'b', 'c', 'd', 'e']);
    const set = vi.spyOn(Map.prototype, 'set');
    const written = async (items: string[]) => {
      set.mockClear();
      await change(items);
      expect(texts()).toEqual(items);
      // happy-dom writes in its own ones, under longer keys
      return new Set(set.mock.calls.map(call => call[0]).filter(key => typeof key === 'string' && key.length === 1));
    };

    try {
      expect(await written(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(new Set());
      expect(await written(['a', 'b', 'd', 'e', 'f'])).toEqual(new Set());
      expect(await written(['z', 'a', 'b', 'd', 'e', 'f'])).toEqual(new Set());
      expect(await written(['z', 'b', 'a', 'd', 'e', 'f'])).toEqual(new Set(['a', 'b']));
    } finally {
      set.mockRestore();
    }
  });

  it('passes the item, the index and the implicit variables to the track expression, as values', () => {
    const keys = new Array<unknown[]>();
    const context = createRoot();
    const track = vi.fn((_scope: Context, ...variables: unknown[]) => {
      keys.push(variables);
      return variables.join();
    });

    _for(document.createElement('ul'), context, null, { items: () => ['a', 'b', 'c'], track, block: () => _scope(createRoot(), EMPTY_LAYOUT) });

    expect(track.mock.calls.map(call => call[0] === context)).toEqual([true, true, true]);

    expect(keys).toEqual([
      ['a', 0, true, false, true, false, 3],
      ['b', 1, false, false, false, true, 3],
      ['c', 2, false, true, true, false, 3]
    ]);
  });

  it('renders nothing for an empty list', () => {
    expect(setup([]).texts()).toEqual([]);
  });

  it('inserts an anchor comment at the given position', () => {
    const { parent } = setup([]);
    expect(parent.lastChild?.textContent).toBe('for');
  });

  it('adds new items without recreating the existing ones', async () => {
    const { texts, forFn, change } = setup(['a', 'b']);

    await change(['a', 'b', 'c']);

    expect(texts()).toEqual(['a', 'b', 'c']);
    expect(forFn).toHaveBeenCalledTimes(3);
  });

  it('prepends new items keeping the existing nodes in place', async () => {
    const { texts, forFn, change } = setup(['b', 'c']);

    await change(['a', 'b', 'c']);

    expect(texts()).toEqual(['a', 'b', 'c']);
    expect(forFn).toHaveBeenCalledTimes(3);
  });

  it('removes and destroys the items that disappeared', async () => {
    const { texts, change } = setup(['a', 'b', 'c']);

    await change(['a', 'c']);

    expect(texts()).toEqual(['a', 'c']);
  });

  it('moves the existing items and updates their variables in place, as values of their contexts', async () => {
    const { texts, forFn, entries, change } = setup(['a', 'b', 'c']);
    const [a, b, c] = entries;

    await change(['c', 'b', 'a']);

    expect(texts()).toEqual(['c', 'b', 'a']);
    expect(forFn).toHaveBeenCalledTimes(3);
    expect(valuesOf(c)).toEqual(['c', 0, true, false, true, false]);
    expect(valuesOf(b)).toEqual(['b', 1, false, false, false, true]);
    expect(valuesOf(a)).toEqual(['a', 2, false, true, true, false]);
  });

  it('refreshes a reused item with the identifiers of the variables that changed, and leaves alone the ones that did not change', async () => {
    const { entries, change } = setup(['a', 'b', 'c']);
    const refreshes = entries.map(entry => refreshedIds(entry, ALL_VARIABLES.ids));

    await change(['c', 'b', 'a']);

    // From the index 0 to the index 2 and back, an item stays at an even index
    expect(refreshes[0]).toEqual([1, 2, 3]);
    expect(refreshes[1]).toEqual([]);
    expect(refreshes[2]).toEqual([1, 2, 3]);
  });

  it('runs again the bindings of a reused item reading a variable that changed, synchronously', async () => {
    const { entries, change } = setup(['a', 'b']);
    const [a] = entries;
    const seen = new Array<unknown>();
    _bindEffect(a, (context: Context) => { seen.push(context[HEADER + 1]); }, a, undefined, undefined, [1]);

    await change(['b', 'a']);

    expect(seen).toEqual([0, 1]);
  });

  it('updates only the variables the body reads, in the order of the variables of the @for', async () => {
    const variables: IterationVariables = { used: ['$index', '$last'], ids: [1, 3] };
    const { entries, change } = setup(['a', 'b', 'c'], { variables });
    const [a] = entries;
    const refreshed = refreshedIds(a, [1, 3]);

    expect(valuesOf(a, variables)).toEqual([0, false]);

    await change(['b', 'c', 'a']);

    expect(valuesOf(a, variables)).toEqual([2, true]);
    expect(refreshed).toEqual([1, 3]);
  });

  it('updates the item of an entry reused for a new item with the same key', async () => {
    const parent = document.createElement('ul');
    const items = signal([{ id: 1, name: 'old' }]);
    const entries = new Array<Context>();
    const variables: IterationVariables = { used: ['item'], ids: [0] };
    _for(parent, createRoot(), null, {
      items: () => items(),
      track: (_context, item) => (item as { id: number }).id,
      block: (_parentNode, parentContext, list, index) => {
        const itemContext = itemScope(parentContext, variables);
        _iterationVariables(itemContext, list, index, variables);
        entries.push(itemContext);
        return itemContext;
      },
      variables
    });
    const refreshed = refreshedIds(entries[0], [0]);

    items.set([{ id: 1, name: 'new' }]);
    await flush();

    expect(entries).toHaveLength(1);
    expect(entries[0][HEADER]).toEqual({ id: 1, name: 'new' });
    expect(refreshed).toEqual([0]);
  });

  it('updates the variables of each occurrence of a repeated key by its own position', async () => {
    const { entries, forFn, change } = setup(['a', 'b', 'a']);
    const [firstA, b, secondA] = entries;

    await change(['a', 'a', 'b']);

    expect(forFn).toHaveBeenCalledTimes(3);
    expect(valuesOf(firstA).slice(0, 2)).toEqual(['a', 0]);
    expect(valuesOf(secondA).slice(0, 2)).toEqual(['a', 1]);
    expect(valuesOf(b)).toEqual(['b', 2, false, true, true, false]);
  });

  it('moves the nodes a reused item renders once refreshed, a block at the top of its body rendering other ones', async () => {
    const parent = document.createElement('ul');
    const items = signal([{ id: 1, done: false }, { id: 2, done: false }]);
    const variables: IterationVariables = { used: ['item'], ids: [0] };
    // The body is a block reading the item: the branch it renders, at the top of the item, changes with it
    const render = (text: string) => (blockParent: HTMLElement, blockContext: Context, blockReference: Node | null) => {
      const branchContext = _scope(blockContext, layoutOf(0, 1));
      renderItem(blockParent, branchContext, `${text}${(_read(branchContext, 1, HEADER) as { id: number }).id}`, blockReference);
      return branchContext;
    };
    _for(parent, createRoot(), null, {
      items: () => items(),
      track: (_context, item) => (item as { id: number }).id,
      block: (parentNode, parentContext, list, index, reference) => {
        const itemContext = itemScope(parentContext, variables);
        _iterationVariables(itemContext, list, index, variables);
        _if(parentNode, itemContext, reference as Comment | null, {
          branches: [
            { condition: scope => (scope[HEADER] as { done: boolean }).done, block: render('done ') },
            { block: render('todo ') }
          ],
          reads: [0],
          slot: HEADER + 1
        });
        return itemContext;
      },
      variables
    });

    items.set([{ id: 2, done: true }, { id: 1, done: false }]);
    await flush();

    expect(nodeTexts(parent)).toEqual(['done 2', 'if', 'todo 1', 'if', 'for']);
  });

  it('reuses the same DOM nodes when reordering', async () => {
    const { parent, change } = setup(['a', 'b']);
    const [a, b] = Array.from(parent.querySelectorAll('li'));

    await change(['b', 'a']);

    expect(Array.from(parent.querySelectorAll('li'))).toEqual([b, a]);
  });

  it('moves the nodes with moveBefore, which keeps them in the document', async () => {
    const { parent, change } = setup(['a', 'b']);
    const a = parent.querySelector('li');
    const insertBefore = vi.spyOn(parent, 'insertBefore');
    moveBefore.mockClear();

    await change(['b', 'a']);

    expect(moveBefore).toHaveBeenCalledExactlyOnceWith(a, expect.any(Comment));
    expect(moveBefore.mock.contexts[0]).toBe(parent);
    expect(insertBefore).not.toHaveBeenCalled();
  });

  it('moves the nodes with insertBefore in a browser without moveBefore, keeping their order', async () => {
    const { parent, texts, change } = setup(['a', 'b', 'c'], { body: nestedIf(1) });
    const insertBefore = vi.spyOn(parent, 'insertBefore');
    moveBefore.mockClear();
    delete (Element.prototype as Partial<Element>).moveBefore;
    try {
      await change(['c', 'a', 'b']);
    } finally {
      Object.assign(Element.prototype, { moveBefore });
    }

    expect(texts()).toEqual(['c', 'a', 'b']);
    expect(insertBefore).toHaveBeenCalledTimes(2);
    expect(moveBefore).not.toHaveBeenCalled();
  });

  describe('with rows code took out of the page', () => {
    /**
     * Refuses, as the browsers do, to move a node which is not in the document.
     */
    beforeEach(() => {
      const move = moveBefore.getMockImplementation()!;
      moveBefore.mockImplementation(function (this: Element, node, child) {
        if (!node.isConnected) {
          throw new DOMException('State-preserving atomic move cannot be performed', 'HierarchyRequestError');
        }

        move.call(this, node, child);
      });
      return () => moveBefore.mockImplementation(move);
    });

    /**
     * Renders at the top of a row an element, the content of an `@if` and another element, or what the `@if` renders
     * alone.
     */
    const renderNodes = (ends: boolean): Body => (parentNode, itemContext, text, reference) => {
      const render = (name: string) => {
        const node = document.createElement(name);
        node.textContent = text + name;
        mountNode(node, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
      };
      if (ends) {
        render('dt');
      }

      _if(parentNode, itemContext, reference as Comment | null, {
        slot: freeSlot(itemContext),
        branches: [{ condition: () => true, block: (blockParent, blockContext, blockReference) => {
          const branchContext = _scope(blockContext, layoutOf(0, 2, 1));
          renderItem(blockParent, branchContext, text, blockReference);
          return branchContext;
        } }]
      });
      if (ends) {
        render('dd');
      }
    };

    it.each([
      ['a row that moves', 'c', ['c', 'a', 'b']],
      ['a row that stays, before one that moves', 'a', ['c', 'a', 'b']],
      ['the last row, that stays', 'c', ['b', 'a', 'c']],
      ['a row in order, before a new one', 'a', ['a', 'x', 'b', 'c']],
      ['the last row, before a new one', 'c', ['a', 'b', 'c', 'x']],
      ['a row next to one destroyed', 'b', ['b', 'c']]
    ])('puts back where the list wants it %s', async (_case, taken, next) => {
      for (const last of [undefined, true] as const) {
        const { parent, texts, change } = setup(['a', 'b', 'c'], { last });
        const row = Array.from(parent.querySelectorAll('li')).find(li => li.textContent === taken)!;
        row.remove();

        await change(next);

        expect(texts()).toEqual(next);
        expect(parent.contains(row)).toBe(true);
      }
    });

    it('puts back the rows when all of them are out, or one is in another element', async () => {
      const { parent, texts, change } = setup(['a', 'b', 'c']);
      const rows = Array.from(parent.querySelectorAll('li'));
      rows[0].remove();
      rows[1].remove();
      const other = document.body.appendChild(document.createElement('ol'));
      onTestFinished(() => other.remove());
      other.append(rows[2]);

      await change(['b', 'c', 'a']);

      expect(texts()).toEqual(['b', 'c', 'a']);
      expect(other.childNodes).toHaveLength(0);
    });

    it.each([['dt'], ['dd'], ['dt, dd']])('puts back in its place a node of a row rendering several: %s', async taken => {
      const { parent, change } = setup(['a', 'b'], { body: (parentNode, itemContext, text, reference) => {
        // Room for the elements and the comment of the @if
        Object.assign(itemContext, { [LAYOUT]: WIDE_LAYOUT }).length = WIDE_LAYOUT.size;
        renderNodes(true)(parentNode, itemContext, text, reference);
      }, variables: null });
      parent.querySelectorAll(taken).forEach(node => node.remove());

      await change(['b', 'a']);

      expect(Array.from(parent.children, ({ textContent }) => textContent)).toEqual(['bdt', 'b', 'bdd', 'adt', 'a', 'add']);
    });

    it('puts back in its place a form of a row whatever the names of its fields', async () => {
      const { parent, change } = setup(['a', 'b'], { body: (parentNode, itemContext, text, reference) => {
        Object.assign(itemContext, { [LAYOUT]: WIDE_LAYOUT }).length = WIDE_LAYOUT.size;
        for (const part of [1, 2]) {
          const form = document.createElement('form');
          form.textContent = text + part;
          for (const name of ['parentNode', 'nextSibling', 'isConnected', 'ownerDocument']) {
            Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
          }

          mountNode(form, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
        }
      }, variables: null });
      parent.querySelector('form')!.remove();

      await change(['b', 'a']);

      expect(Array.from(parent.children, ({ textContent }) => textContent)).toEqual(['b1', 'b2', 'a1', 'a2']);
    });

    it('leaves out a node of a block inside a row, moving the others', async () => {
      const { parent, texts, change } = setup(['a', 'b', 'c'], { body: renderNodes(false) });
      parent.querySelectorAll('li')[2].remove();

      await change(['c', 'b', 'a']);

      expect(texts()).toEqual(['b', 'a']);
    });
  });

  it('moves the rows whose blocks show nothing', async () => {
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      nestedIf(1, renderItem, () => false)(parentNode, itemContext, text, reference);
    };
    const { texts, change } = setup(['a', 'b', 'c'], { body });

    await change(['c', 'b', 'a']);
    expect(texts()).toEqual(['c', 'b', 'a']);
  });

  it('places the rows before a new one that took its nodes out of the page as it rendered', async () => {
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      if (text === 'x') {
        parentNode.querySelector('li:last-of-type')!.remove();
      }
    };
    const { texts, change } = setup(['a', 'b'], { body });

    await change(['b', 'a', 'x']);
    expect(texts()).toEqual(['b', 'a']);
  });

  it('puts the rows in the order of the list whatever order code gave them in their parent', async () => {
    const orders = ['a', 'b', 'c', 'd'].reduce<string[][]>((all, letter) => all.flatMap(order => Array.from({ length: order.length + 1 }, (_, i) => order.toSpliced(i, 0, letter))), [[]]);
    const wrong = new Array<string>();
    for (const given of orders) {
      for (const next of orders) {
        const { parent, texts, change } = setup(['a', 'b', 'c', 'd']);
        const rows = Array.from(parent.querySelectorAll('li'));
        const anchor = parent.lastChild;
        given.forEach(text => parent.insertBefore(rows.find(row => row.textContent === text)!, anchor));

        await change(next);
        if (texts().join('') !== next.join('')) {
          wrong.push(`${given.join('')} to ${next.join('')}: ${texts().join('')}`);
        }

        parent.remove();
      }
    }

    expect(wrong).toEqual([]);
  });

  /**
   * Brings each node of the rows of a list before each other one, and to the end, as code does, then sets the list to
   * each order of its items, and returns the cases whose nodes are not the ones of the rows in that order.
   */
  async function misplaced(body: Body, nodesOf: (text: string) => string[]): Promise<string[]> {
    const wrong = new Array<string>();
    const count = 2 * nodesOf('').length;
    for (let from = 0; from < count; from++) {
      for (let to = 0; to <= count; to++) {
        for (const next of [['a', 'b'], ['b', 'a']]) {
          const { parent, change } = setup(['a', 'b'], { body, variables: null });
          const nodes = Array.from(parent.childNodes);
          parent.insertBefore(nodes[from], nodes[to]);

          await change(next);
          await change([...next]);
          const shown = nodeTexts(parent).join();
          if (shown !== [...next.flatMap(nodesOf), 'for'].join()) {
            wrong.push(`${from} before ${to}, then ${next.join('')}: ${shown}`);
          }

          parent.remove();
        }
      }
    }

    return wrong;
  }

  it('puts together, in the order of the list, the rows of an element and an @if whose nodes code brought among the others', async () => {
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      nestedIf(1)(parentNode, itemContext, `${text}!`, reference);
    };

    expect(await misplaced(body, text => [text, `${text}!`, 'if'])).toEqual([]);
  });

  it('puts what every kind of block of a row renders where the template has it, whatever node code brought elsewhere', async () => {
    const layout = layoutOf(0, 5, 5);
    const content = (text: string) => (parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
      const context = _scope(parentContext, layoutOf(0, 1));
      renderItem(parentNode, context, text, reference);
      return context;
    };
    const body: Body = (parentNode, itemContext, text, reference) => {
      Object.assign(itemContext, { [LAYOUT]: layout }).length = layout.size;
      const anchor = reference as Comment | null;
      const instance = (container: number, name: string) => _renderTemplate(parentNode, itemContext, reference, {
        template: { render: (element, parent, next) => content(text + name)(element as HTMLElement, parent, next), parameters: [] },
        container
      });
      instance(0, 'r');
      renderItem(parentNode, itemContext, text, reference);
      instance(1, 's');
      _for(parentNode, itemContext, anchor, {
        items: () => [1, 2],
        track: (_context, item) => item as number,
        block: (element, parent, items, index, next) => content(text + String(items[index]))(element, parent, next),
        slot: freeSlot(itemContext),
        container: 2
      });
      _client(parentNode, itemContext, anchor, content(`${text}c`), false, freeSlot(itemContext), 3);
      _try(parentNode, itemContext, anchor, { content: content(`${text}t`), catch: content('caught'), slot: freeSlot(itemContext), container: 4 });
    };

    expect(await misplaced(body, text => ['r', '', 's', '1', '2'].map(name => text + name).concat('for', `${text}c`, 'client', `${text}t`, 'try'))).toEqual([]);
  });

  it('puts the content of a @hydrate of a row before its comment, whatever node code brought elsewhere', async () => {
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      _hydrate(parentNode, itemContext, reference as Comment | null, {
        triggers: ['visible'],
        content: (element, parent, next) => {
          const context = _scope(parent, layoutOf(0, 1));
          renderItem(element, context, `${text}h`, next);
          return context;
        },
        slot: freeSlot(itemContext)
      });
    };

    expect(await misplaced(body, text => [text, `${text}h`, 'hydrate'])).toEqual([]);
  });

  it('places the rows in order when moving one of them updates another @for, as a component resuming does', async () => {
    const { texts, change } = setup(['a', 'b', 'c', 'd']);
    const inner = document.createElement('ul');
    const innerRoot = createRoot();
    let innerItems = ['x', 'y'];
    const updateInner = () => {
      innerItems = innerItems.toReversed();
      refresh(innerRoot, [7]);
    };
    _for(inner, innerRoot, null, {
      items: () => innerItems,
      track: (_context, item) => item as string,
      block: (parentNode, parentContext, list, index, reference) => {
        const itemContext = itemScope(parentContext);
        renderItem(parentNode, itemContext, String(list[index]), reference);
        return itemContext;
      },
      slot: HEADER,
      reads: [7]
    });
    moveBefore.mockImplementation(function (this: Element, node, child) {
      Node.prototype.insertBefore.call(this, node, child);
      if (this !== inner) {
        updateInner();
      }
    });
    onTestFinished(() => {
      moveBefore.mockImplementation(function (this: Element, node, child) {
        Node.prototype.insertBefore.call(this, node, child);
      });
    });

    await change(['d', 'c', 'b', 'a']);

    expect(Array.from(inner.children, item => item.textContent)).toEqual(['y', 'x']);
    expect(texts()).toEqual(['d', 'c', 'b', 'a']);
  });

  it('moves the rows by the nodes at their top, not by the ones a branch rendered inline inserts into an element of theirs', async () => {
    const layout: _ScopeLayout = { size: HEADER + 2 + CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER + 1, containers: HEADER + 2 };
    const parent = document.createElement('ul');
    const items = signal(['a', 'b', 'c']);
    _for(parent, createRoot(), null, {
      items: () => items(),
      track: (_context, item) => item as string,
      block: (parentNode, parentContext, list, index, reference) => {
        const row = _scope(parentContext, layout);
        const li = document.createElement('li');
        mountNode(li, parentNode, row, reference, HEADER);
        _if(li, row, null, {
          last: true,
          branches: [{
            condition: () => true,
            base: HEADER + 1,
            size: 1,
            nodes: [0],
            block: (blockParent, scope, blockReference) => {
              mountNode(document.createTextNode(String(list[index])), blockParent, scope, blockReference, 0);
              return scope;
            }
          }]
        });
        return row;
      },
      slot: HEADER
    });

    items.set(['c', 'b', 'a']);
    await flush();

    expect(Array.from(parent.children, li => li.textContent)).toEqual(['c', 'b', 'a']);
  });

  it('moves the nodes a branch rendered inline inserts at the top of a row', async () => {
    const layout: _ScopeLayout = { size: HEADER + 2 + CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER + 1, containers: HEADER + 2 };
    const parent = document.createElement('ul');
    const items = signal(['a', 'b', 'c']);
    _for(parent, createRoot(), null, {
      items: () => items(),
      track: (_context, item) => item as string,
      block: (parentNode, parentContext, list, index, reference) => {
        const row = _scope(parentContext, layout);
        _if(parentNode, row, reference as Comment | null, {
          slot: HEADER,
          branches: [{
            condition: () => true,
            base: HEADER + 1,
            size: 1,
            nodes: [0],
            block: (blockParent, scope, blockReference) => {
              const li = document.createElement('li');
              li.textContent = String(list[index]);
              mountNode(li, blockParent, scope, blockReference, 0);
              return scope;
            }
          }]
        });
        return row;
      },
      slot: HEADER
    });

    items.set(['c', 'b', 'a']);
    await flush();

    expect(Array.from(parent.children, li => li.textContent)).toEqual(['c', 'b', 'a']);
  });

  describe.each([['with', true], ['without', false]])('in a browser %s moveBefore, while a row holds the focus', (_name, hasMoveBefore) => {
    /**
     * Renders a `@for` in the document whose rows hold a field each and focuses the field of a row. Returns the nodes
     * moved too.
     */
    function setupFocused(items: string[], focused: string, body: Body) {
      if (!hasMoveBefore) {
        delete (Element.prototype as Partial<Element>).moveBefore;
      }

      const result = setup(items, { body });
      document.body.appendChild(result.parent);
      const field = result.parent.querySelector<HTMLInputElement>(`[name=${focused}]`)!;
      field.focus();
      const move = hasMoveBefore ? moveBefore.mockClear() : vi.spyOn(result.parent, 'insertBefore');
      onTestFinished(() => {
        result.parent.remove();
        Object.assign(Element.prototype, { moveBefore });
      });
      const names = () => Array.from(result.parent.querySelectorAll('input'), ({ name }) => name).join('');
      const moved = () => move.mock.calls.map(([node]) => node);

      return { ...result, field, names, moved };
    }

    const renderField: Body = (parentNode, itemContext, text, reference) => {
      const li = document.createElement('li');
      li.appendChild(document.createElement('input')).name = text;
      mountNode(document.createElement('hr'), parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
      mountNode(li, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
    };

    it.each([
      ['the last one, brought to the top', 'c', ['c', 'a', 'b']],
      ['the first one, brought to the end', 'a', ['b', 'c', 'a']],
      ['the one in the middle, the others exchanged around it', 'b', ['c', 'b', 'a']],
      ['the one in the middle, with rows added and removed', 'b', ['b', 'x', 'a', 'y']],
      ['the one in the middle, with a row added before it', 'b', ['x', 'b', 'a', 'c']]
    ])('leaves the row where it is and moves the others around it: %s', async (_case, focused, next) => {
      const { parent, field, names, moved, change } = setupFocused(['a', 'b', 'c'], focused, renderField);
      const row = field.parentElement!;

      await change(next);

      expect(names()).toBe(next.join(''));
      expect(moved()).not.toContain(row);
      expect(moved()).not.toContain(row.previousSibling);
      expect(parent.ownerDocument.activeElement).toBe(field);
    });

    it('moves as few rows as possible when the focus is in none of them', async () => {
      const { parent, field, names, moved, change } = setupFocused(['a', 'b', 'c'], 'c', renderField);
      const outside = parent.insertAdjacentElement('afterbegin', document.createElement('button')) as HTMLElement;
      field.blur();
      outside.focus();

      await change(['c', 'a', 'b']);

      expect(names()).toBe('cab');
      expect(moved().filter(node => node !== outside)).toEqual([field.parentElement, field.parentElement!.previousSibling]);
    });

    it('moves the rows of a component while the focus is in another one', async () => {
      const { parent, field, names, change } = setupFocused(['a', 'b'], 'a', renderField);
      const [host, other] = [document.createElement('div'), document.createElement('div')];
      document.body.append(host, other);
      onTestFinished(() => [host, other].forEach(element => element.remove()));
      host.attachShadow({ mode: 'open' }).append(parent);
      const outside = other.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
      outside.focus();

      await change(['b', 'a']);

      expect(names()).toBe('ba');
      expect(parent.contains(field)).toBe(true);
      expect(document.activeElement).toBe(other);
    });
  });

  describe('moving as few rows as possible', () => {
    const letters = Array.from('abcdefghij');

    it('moves only the two rows swapped, not the ones between them', async () => {
      const { texts, change } = setup(letters);
      moveBefore.mockClear();

      await change(['a', 'i', 'c', 'd', 'e', 'f', 'g', 'h', 'b', 'j']);

      expect(texts()).toEqual(['a', 'i', 'c', 'd', 'e', 'f', 'g', 'h', 'b', 'j']);
      expect(moveBefore).toHaveBeenCalledTimes(2);
    });

    it('moves only the last row brought to the top', async () => {
      const { parent, texts, change } = setup(letters);
      const j = parent.querySelectorAll('li')[9];
      moveBefore.mockClear();

      await change(['j', ...letters.slice(0, 9)]);

      expect(texts()).toEqual(['j', ...letters.slice(0, 9)]);
      expect(moveBefore).toHaveBeenCalledExactlyOnceWith(j, parent.querySelector('li:nth-child(2)'));
    });

    it('keeps in place the rows of the longest run in their previous order, around new and removed rows', async () => {
      const { parent, texts, change } = setup(letters);
      const [, , , d, e] = Array.from(parent.querySelectorAll('li'));
      moveBefore.mockClear();

      await change(['d', 'x', 'a', 'c', 'y', 'f', 'e']);

      expect(texts()).toEqual(['d', 'x', 'a', 'c', 'y', 'f', 'e']);
      // Between the runs a, c, f and a, c, e, the one whose rows came later before stays
      expect(moveBefore.mock.calls.map(call => call[0])).toEqual([e, d]);
    });

    it('moves the rows of the repeated keys as the others', async () => {
      const { texts, change } = setup(['a', 'b', 'a', 'c']);
      moveBefore.mockClear();

      await change(['c', 'a', 'b', 'a']);

      expect(texts()).toEqual(['c', 'a', 'b', 'a']);
      expect(moveBefore).toHaveBeenCalledOnce();
    });

    it('reverses the rows moving all of them but one', async () => {
      const { texts, change } = setup(letters);
      moveBefore.mockClear();

      await change(letters.toReversed());

      expect(texts()).toEqual(letters.toReversed());
      expect(moveBefore).toHaveBeenCalledTimes(9);
    });
  });

  it('moves the items of a body reading no variable, which declare none', async () => {
    const { texts, entries, change } = setup(['a', 'b'], { variables: null });

    await change(['b', 'a']);

    expect(texts()).toEqual(['b', 'a']);
    expect(entries.map(entry => entry[LAYOUT].nodes)).toEqual([HEADER, HEADER]);
  });

  it('works when the items do not own any node', async () => {
    const { parent, forFn, change } = setup(['a', 'b'], { withNodes: false });

    await change(['b', 'a', 'c']);

    expect(forFn).toHaveBeenCalledTimes(3);
    expect(parent.querySelectorAll('li').length).toBe(0);
  });

  describe('when the item content is rendered by a nested context', () => {
    it('inserts the previous item before the first rendered node of the next one', () => {
      const { parent, texts } = setup(['a', 'b', 'c'], { body: nestedIf(1) });

      expect(texts()).toEqual(['a', 'b', 'c']);
      expect(nodeTexts(parent)).toEqual(['a', 'if', 'b', 'if', 'c', 'if', 'for']);
    });

    it('descends through several levels of nested contexts', () => {
      const { texts } = setup(['a', 'b', 'c'], { body: nestedIf(3) });
      expect(texts()).toEqual(['a', 'b', 'c']);
    });

    it('keeps the order when new items are added', async () => {
      const { texts, change } = setup(['b', 'd'], { body: nestedIf(2) });

      await change(['a', 'b', 'c', 'd']);

      expect(texts()).toEqual(['a', 'b', 'c', 'd']);
    });

    it('moves the nodes of the nested contexts when reordering', async () => {
      const { parent, texts, change } = setup(['a', 'b', 'c'], { body: nestedIf(2) });
      const [a, b, c] = Array.from(parent.querySelectorAll('li'));

      await change(['c', 'a', 'b']);

      expect(texts()).toEqual(['c', 'a', 'b']);
      expect(Array.from(parent.querySelectorAll('li'))).toEqual([c, a, b]);
      expect(nodeTexts(parent)).toEqual(['c', 'if', 'if', 'a', 'if', 'if', 'b', 'if', 'if', 'for']);
    });

    it('moves the nested content placed between the own nodes of the item', async () => {
      const body: Body = (parentNode, itemContext, text, reference) => {
        renderItem(parentNode, itemContext, text, reference);
        nestedIf(1)(parentNode, itemContext, `${text}!`, reference);
      };
      const { parent, change } = setup(['a', 'b'], { body });

      await change(['b', 'a']);

      expect(nodeTexts(parent)).toEqual(['b', 'b!', 'if', 'a', 'a!', 'if', 'for']);
    });

    it('ignores the contexts rendering into the children of an element', async () => {
      const body: Body = (parentNode, itemContext, text, reference) => {
        nestedIf(1, renderItem, () => false)(parentNode, itemContext, text, reference);
        renderItemWithChildren(parentNode, itemContext, text, reference);
      };
      const { parent, texts, change } = setup(['a', 'b'], { body });

      expect(nodeTexts(parent)).toEqual(['if', 'a', 'if', 'b', 'for']);

      await change(['b', 'a']);

      expect(texts()).toEqual(['b', 'a']);
      expect(nodeTexts(parent)).toEqual(['if', 'b', 'if', 'a', 'for']);
    });

    it('falls back to the anchor when the nested context is not rendered', () => {
      const { parent } = setup(['a', 'b'], { body: nestedIf(1, renderItem, () => false) });
      expect(nodeTexts(parent)).toEqual(['if', 'if', 'for']);
    });

    it('falls back to the last anchor when the nested context does not own any node', () => {
      const { parent } = setup(['a', 'b'], { body: nestedIf(2, () => {}) });
      expect(nodeTexts(parent)).toEqual(['if', 'if', 'if', 'if', 'for']);
    });
  });

  describe('as the last node of its parent', () => {
    it('renders its items without anchor, appended to the parent', () => {
      const { parent, forFn } = setup(['a', 'b'], { last: true });

      expect(nodeTexts(parent)).toEqual(['i', 'a', 'b']);
      expect(forFn.mock.calls.map(call => call[4])).toEqual([null, null]);
    });

    it('renders nothing but the other nodes of the parent for an empty list', () => {
      const { parent } = setup([], { last: true });
      expect(nodeTexts(parent)).toEqual(['i']);
    });

    it('appends the items added, and inserts the ones before the existing ones', async () => {
      const { parent, forFn, change } = setup(['b', 'd'], { last: true });

      await change(['a', 'b', 'c', 'd', 'e']);

      expect(nodeTexts(parent)).toEqual(['i', 'a', 'b', 'c', 'd', 'e']);
      expect(forFn).toHaveBeenCalledTimes(5);
      expect(forFn.mock.calls[2][4]).toBeNull();
    });

    it('removes the items that disappeared', async () => {
      const { parent, change } = setup(['a', 'b', 'c'], { last: true });

      await change(['b']);
      expect(nodeTexts(parent)).toEqual(['i', 'b']);

      await change([]);
      expect(nodeTexts(parent)).toEqual(['i']);
    });

    it('reorders the items, moving the last one to the end of the parent, reusing their nodes', async () => {
      const { parent, change } = setup(['a', 'b', 'c'], { last: true });
      const [a, b, c] = Array.from(parent.querySelectorAll('li'));
      moveBefore.mockClear();

      await change(['c', 'a', 'b']);

      expect(nodeTexts(parent)).toEqual(['i', 'c', 'a', 'b']);
      expect(Array.from(parent.querySelectorAll('li'))).toEqual([c, a, b]);

      moveBefore.mockClear();
      await change(['a', 'b', 'c']);

      expect(nodeTexts(parent)).toEqual(['i', 'a', 'b', 'c']);
      expect(moveBefore).toHaveBeenCalledExactlyOnceWith(c, null);
    });

    it('keeps the order of items rendered by nested contexts', async () => {
      const { parent, texts, change } = setup(['a', 'b', 'c'], { body: nestedIf(1), last: true });

      await change(['c', 'a', 'd', 'b']);

      expect(texts()).toEqual(['c', 'a', 'd', 'b']);
      expect(nodeTexts(parent)).toEqual(['i', 'c', 'if', 'a', 'if', 'd', 'if', 'b', 'if']);
    });
  });

  it('iterates a number n as the indexes from 0 to n - 1', async () => {
    const parent = document.createElement('ul');
    const count = signal(3);
    const forFn = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
      const itemContext = itemScope(parentContext);
      renderItem(parentNode, itemContext, String(list[index]), reference);
      return itemContext;
    });
    const texts = () => Array.from(parent.querySelectorAll('li')).map(li => li.textContent);

    _for(parent, createRoot(), null, { items: () => count(), track: (_context, _item, index) => index, block: forFn });
    expect(texts()).toEqual(['0', '1', '2']);

    count.set(5);
    await flush();
    expect(texts()).toEqual(['0', '1', '2', '3', '4']);
    expect(forFn).toHaveBeenCalledTimes(5);

    count.set(0);
    await flush();
    expect(texts()).toEqual([]);
  });

  it('reconciles its items again when a variable of the enclosing scope they read changes', () => {
    const parent = document.createElement('ul');
    const rowContext = _scope(createRoot(), layoutOf(1, 0, 1));
    rowContext[HEADER] = { cells: ['a', 'b'] };
    const forFn = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
      const itemContext = itemScope(parentContext);
      renderItem(parentNode, itemContext, String(list[index]), reference);
      return itemContext;
    });
    const texts = () => Array.from(parent.querySelectorAll('li')).map(li => li.textContent);

    _for(parent, rowContext, null, { items: scope => (scope[HEADER] as { cells: string[] }).cells, track: (_context, item) => item as string, block: forFn, reads: [0] });
    expect(texts()).toEqual(['a', 'b']);

    update(rowContext, HEADER, { cells: ['b', 'c'] });
    refresh(rowContext, [0]);

    expect(texts()).toEqual(['b', 'c']);
    expect(forFn).toHaveBeenCalledTimes(3);
  });

  it('stops reacting and cleans up when the parent context is destroyed', async () => {
    const { parent, context, forFn, change } = setup(['a']);

    clear(context);
    await change(['a', 'b']);

    expect(parent.childNodes.length).toBe(0);
    expect(forFn).toHaveBeenCalledOnce();
  });

  it('calls the items and the track expression with the component of the context as this and the context', () => {
    const component = { rows: [{ id: 1 }, { id: 2 }] };
    const context = _scope(createRoot(), layoutOf(0, 0, 1), undefined, component);
    const items = vi.fn(function (this: typeof component, _context: Context) {
      return this.rows;
    });
    const track = vi.fn(function (this: typeof component, _scope: Context, item: unknown) {
      return (item as { id: number }).id;
    });

    _for(document.createElement('ul'), context, null, { items, track, block: (_parentNode, parentContext) => itemScope(parentContext) });

    // Once to render the rows, once more after rendering them
    expect(items.mock.contexts).toEqual([component, component]);
    expect(items.mock.calls).toEqual([[context], [context]]);
    expect(track).toHaveBeenCalledTimes(2);
    expect(track.mock.contexts).toEqual([component, component]);
    expect(track.mock.calls.map(call => call[0] === context)).toEqual([true, true]);
  });

  it('shares the same config and the same functions between two instances of the @for, each reading its own context, without writing into the config', () => {
    const variables: IterationVariables = { used: ['item'], ids: [1] };
    const items = vi.fn((scope: Context) => scope[HEADER] as string[]);
    const track = vi.fn((_scope: Context, item: unknown) => item as string);
    const block = vi.fn((parentNode: HTMLElement, parentContext: Context, list: unknown[], index: number, reference: Node | null) => {
      const itemContext = itemScope(parentContext, variables);
      _iterationVariables(itemContext, list, index, variables);
      renderItem(parentNode, itemContext, String(list[index]), reference);
      return itemContext;
    });
    const config = deepFreeze<ForConfig>({ items, track, block, variables, reads: [0] });
    const first = _scope(createRoot(), layoutOf(1, 0, 1));
    const second = _scope(createRoot(), layoutOf(1, 0, 1));
    first[HEADER] = ['a', 'b'];
    second[HEADER] = ['c'];
    const firstParent = document.createElement('ul');
    const secondParent = document.createElement('ul');
    const texts = (parent: HTMLElement) => Array.from(parent.querySelectorAll('li')).map(li => li.textContent);

    _for(firstParent, first, null, config);
    _for(secondParent, second, null, config);

    expect(texts(firstParent)).toEqual(['a', 'b']);
    expect(texts(secondParent)).toEqual(['c']);

    update(second, HEADER, ['d', 'c']);
    refresh(second, [0]);
    update(first, HEADER, ['b', 'a']);
    refresh(first, [0]);

    const scopes = new Map([[first, 'first'], [second, 'second']]);
    expect(texts(firstParent)).toEqual(['b', 'a']);
    expect(texts(secondParent)).toEqual(['d', 'c']);
    expect(items.mock.calls.map(call => scopes.get(call[0]))).toEqual(['first', 'first', 'second', 'second', 'second', 'second', 'first', 'first']);
    expect(track.mock.calls.map(call => scopes.get(call[0]))).toEqual(['first', 'first', 'second', 'second', 'second', 'first', 'first']);
    expect(block.mock.calls.map(call => scopes.get(call[1]))).toEqual(['first', 'first', 'second', 'second']);
  });
});

describe('_iterationVariables', () => {
  it('declares the variables in the context, as values, in the order of used', () => {
    const context = _scope(null, layoutOf(6));
    _iterationVariables(context, ['a', 'b', 'c'], 1, ALL_VARIABLES);

    expect(valuesOf(context)).toEqual(['b', 1, false, false, false, true]);
  });

  it('flags the first and last items', () => {
    const first = _scope(null, layoutOf(6));
    const last = _scope(null, layoutOf(6));
    _iterationVariables(first, ['a', 'b'], 0, ALL_VARIABLES);
    _iterationVariables(last, ['a', 'b'], 1, ALL_VARIABLES);

    expect(valuesOf(first)).toEqual(['a', 0, true, false, true, false]);
    expect(valuesOf(last)).toEqual(['b', 1, false, true, false, true]);
  });

  it('writes only the variables listed, in the first slots of the context, in the order of used', () => {
    const context = _scope(null, layoutOf(3));
    _iterationVariables(context, ['a', 'b', 'c'], 2, { used: ['item', '$index', '$last'], ids: [0, 1, 3] });

    expect(context.slice(HEADER)).toEqual(['c', 2, true]);
  });
});

/**
 * Renders the content of an `@empty`: a `<p>` in a scope of its own, as the compiled code does.
 */
const renderEmpty = vi.fn((parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
  const emptyContext = _scope(parentContext, layoutOf(0, 1));
  const paragraph = document.createElement('p');
  paragraph.textContent = 'none';
  mountNode(paragraph, parentNode, emptyContext, reference as Comment | null, HEADER);
  return emptyContext;
});

describe('_for with @empty', () => {
  it('renders the content of the @empty while there are no items, and the items once there are some', async () => {
    renderEmpty.mockClear();
    const { parent, change, texts } = setup([], { empty: renderEmpty });
    expect(parent.querySelector('p')?.textContent).toBe('none');

    await change(['a', 'b']);
    expect(parent.querySelector('p')).toBeNull();
    expect(texts()).toEqual(['a', 'b']);

    await change([]);
    expect(texts()).toEqual([]);
    expect(nodeTexts(parent)).toEqual(['none', 'for']);
    expect(renderEmpty).toHaveBeenCalledTimes(2);
  });

  it('keeps the content of the @empty while there are still no items', async () => {
    renderEmpty.mockClear();
    const { parent, change } = setup([], { empty: renderEmpty });
    const paragraph = parent.querySelector('p');

    await change(new Set());
    expect(parent.querySelector('p')).toBe(paragraph);
    expect(renderEmpty).toHaveBeenCalledOnce();
  });

  it('renders the content of the @empty of the last node of its parent at its end, and destroys it with the @for', async () => {
    const { parent, context, change } = setup(['a'], { empty: renderEmpty, last: true });

    await change([]);
    expect(parent.lastChild?.textContent).toBe('none');

    clear(context);
    expect(parent.querySelector('p')).toBeNull();
  });

  it('shows no row when the content of the @empty throws, its nodes removed, and renders the next items as rows', async () => {
    const failure = new Error('not loaded');
    let fails = true;
    const empty = vi.fn((parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
      const emptyContext = renderEmpty(parentNode, parentContext, reference);
      if (fails) {
        throw failure;
      }

      return emptyContext;
    });
    const { parent, change, texts } = setup(['a', 'b'], { empty });
    // The error of an effect escapes its microtask: it is collected instead
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));

    try {
      await change([]);
      expect(errors).toEqual([failure]);
      expect(nodeTexts(parent)).toEqual(['for']);

      await change(['c', 'd']);
      expect(texts()).toEqual(['c', 'd']);

      fails = false;
      await change([]);
      expect(nodeTexts(parent)).toEqual(['none', 'for']);
      await change(['e']);
      expect(nodeTexts(parent)).toEqual(['e', 'for']);
      expect(errors).toEqual([failure]);
    } finally {
      queue.mockRestore();
    }
  });

  it.each([['its first run', []], ['a later run', ['a']]])('stops the bindings of the content of the @empty that throws in %s', async (_run, items) => {
    const failure = new Error('not loaded');
    const count = new Signal.State(0);
    const runs = new Array<number>();
    const empty = vi.fn((parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
      const emptyContext = renderEmpty(parentNode, parentContext, reference);
      _bindEffect(emptyContext, (state: Signal.State<number>) => runs.push(state.get()), count);
      throw failure;
    });
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));

    try {
      if (items.length) {
        await setup(items, { empty }).change([]);
      } else {
        expect(() => setup(items, { empty })).toThrow(failure);
      }
    } finally {
      queue.mockRestore();
    }

    expect(errors).toEqual(items.length ? [failure] : []);
    expect(runs).toEqual([0]);
    count.set(1);
    await flush();
    expect(runs).toEqual([0]);
  });

  it('removes the nodes of the content of the @empty of the last node of its parent that throws, keeping the ones before', async () => {
    const failure = new Error('not loaded');
    const empty = vi.fn((parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
      renderEmpty(parentNode, parentContext, reference);
      throw failure;
    });
    const { parent, change } = setup(['a'], { empty, last: true });
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));

    try {
      await change([]);
    } finally {
      queue.mockRestore();
    }

    expect(errors).toEqual([failure]);
    expect(nodeTexts(parent)).toEqual(['i']);
  });

  it('destroys every row when a new row throws in an update, its nodes removed, and renders the items again at the next run', async () => {
    const failure = new Error('broken row');
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      if (text.startsWith('x')) {
        throw failure;
      }
    };
    const { parent, context, change, texts, forFn } = setup(['a', 'b'], { body });
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));

    try {
      // From the last item: a moved, y created, x throws before z is created and b placed
      await change(['b', 'z', 'x', 'y', 'a']);
      expect(errors).toEqual([failure]);
      expect(nodeTexts(parent)).toEqual(['for']);

      forFn.mockClear();
      await change(['a', 'b']);
      expect(texts()).toEqual(['a', 'b']);
      expect(forFn).toHaveBeenCalledTimes(2);

      // The first node of its parent, and the last one
      await change(['x1']);
      expect(nodeTexts(parent)).toEqual(['for']);
      const last = setup(['a'], { body, last: true });
      await last.change(['a', 'x2']);
      expect(nodeTexts(last.parent)).toEqual(['i']);
      expect(errors).toEqual([failure, failure, failure]);
    } finally {
      queue.mockRestore();
    }

    clear(context);
    expect(nodeTexts(parent)).toEqual([]);
  });

  it('renders in order the rows of an update keeping none, as the ones of the first run: a <select> chooses the first option it receives', async () => {
    const created = new Array<Array<string | null>>();
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      created.push(nodeTexts(parentNode));
    };
    const { parent, change } = setup([], { body, empty: renderEmpty });

    await change(['a', 'b', 'c']);
    expect(created).toEqual([['a', 'for'], ['a', 'b', 'for'], ['a', 'b', 'c', 'for']]);

    created.length = 0;
    await change(['d', 'e']);
    expect(created).toEqual([['d', 'for'], ['d', 'e', 'for']]);
    expect(nodeTexts(parent)).toEqual(['d', 'e', 'for']);
  });

  it('shows no row when one of an update keeping none throws, the ones before it cleared, and renders the next items', async () => {
    const source = signal(0);
    const read = vi.fn();
    const body: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      _bindEffect(itemContext, () => read(text, source()), undefined);
      if (text === 'x') {
        // A node no scope tracks yet, as the one of a block of the row
        parentNode.insertBefore(document.createElement('em'), reference);
        throw new Error('x failed');
      }
    };
    const { parent, change } = setup(['a'], { body, last: true });
    const errors = new Array<unknown>();
    const native = globalThis.queueMicrotask.bind(globalThis);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => native(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));

    try {
      await change(['b', 'x', 'c']);
    } finally {
      queue.mockRestore();
    }

    expect(errors).toEqual([new Error('x failed')]);
    expect(nodeTexts(parent)).toEqual(['i']);

    await change(['b', 'c']);
    expect(nodeTexts(parent)).toEqual(['i', 'b', 'c']);
    read.mockClear();
    source.set(1);
    await flush();
    expect(read.mock.calls).toEqual([['b', 1], ['c', 1]]);
  });

  it('renders nothing without @empty while there are no items', async () => {
    const { parent, change, texts } = setup(['a']);
    await change([]);
    expect(texts()).toEqual([]);
    expect(parent.querySelector('p')).toBeNull();
  });
});

describe('_for over iterables', () => {
  it('iterates the values of a Set and the entries of a Map, keeping the rows of the keys kept', async () => {
    const { change, texts, entries } = setup(new Set(['a', 'b']));
    expect(texts()).toEqual(['a', 'b']);

    await change(new Map([['b', 1], ['c', 2]]).keys());
    expect(texts()).toEqual(['b', 'c']);
    expect(entries).toHaveLength(3);
  });

  it('throws for a string, which it would iterate by character', () => {
    expect(() => setup('ab' as never)).toThrow('@for iterates an array, a number or an iterable (a Map, a Set…), not a string');
  });

  it('declares $count, updated in the rows kept when the number of the items changes', async () => {
    const variables: IterationVariables = { used: ['$count'], ids: [6] };
    const { change, entries } = setup(['a', 'b'], { variables });
    expect(valuesOf(entries[0], variables)).toEqual([2]);

    await change(['a', 'b', 'c']);
    expect(valuesOf(entries[0], variables)).toEqual([3]);
  });
});

describe('_for with rows leaving', () => {
  /**
   * The functions settling the exit of the rows leaving, by the text of the row.
   */
  const exits = new Map<string, () => void>();

  /**
   * Registers on an element a handler whose exit settles once the test calls the function kept under the text, and
   * marks the scope tracking it, as `onLeave` does from a directive starting.
   */
  function leaveLater(element: Element, scope: Context, text: string): void {
    (element as Element & Record<typeof LEAVE_HANDLER, LeaveHandler>)[LEAVE_HANDLER] = () => new Promise<void>(resolve => exits.set(text, resolve));
    markLeavingScope(scope);
  }

  /**
   * Renders an item as an `<li>` leaving with an exit the test settles.
   */
  const leavingItem: Body = (parentNode, itemContext, text, reference) => {
    const li = document.createElement('li');
    li.textContent = text;
    mountNode(li, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
    leaveLater(li, itemContext, text);
  };

  /**
   * Settles the exit of a row, then waits for its removal.
   */
  async function exit(text: string): Promise<void> {
    exits.get(text)!();
    exits.delete(text);
    await flush();
  }

  it('keeps the rows destroyed in the DOM while they leave, placing the rows kept and inserting the new ones as if they were gone', async () => {
    const { texts, change } = setup(['a', 'b', 'c'], { body: leavingItem });
    moveBefore.mockClear();

    await change(['c', 'a', 'd']);

    expect(texts()).toEqual(['b', 'c', 'a', 'd']);
    // Only the row "a" moves: the row "c" is followed by it, the row "b" leaving between them
    expect(moveBefore).toHaveBeenCalledOnce();
    await exit('b');
    expect(texts()).toEqual(['c', 'a', 'd']);
  });

  it('tells the observer of the rows before it changes them, and before a row that waited to leave is removed', async () => {
    const { parent, texts, change } = setup(['a', 'b', 'c'], { body: leavingItem });
    const seen = new Array<[left: boolean, texts: Array<string | null>]>();
    _observeRows(parent, { rowsChange: left => seen.push([left, texts()]) });

    await change(['a', 'b', 'c']);
    expect(seen).toEqual([]);

    await change(['c', 'a']);
    expect(seen).toEqual([[false, ['a', 'b', 'c']]]);

    await exit('b');
    expect(seen.slice(1)).toEqual([[true, ['b', 'c', 'a']]]);
    expect(texts()).toEqual(['c', 'a']);
  });

  it('tells the observer of the rows before it replaces the @empty', async () => {
    const { parent, change } = setup([], { empty: renderEmpty });
    const observer = { rowsChange: vi.fn() };
    _observeRows(parent, observer);

    await change(['a']);

    expect(observer.rowsChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('tells no observer of the rows of the one leaving with the scope holding them', async () => {
    const { parent, context, change } = setup(['a', 'b'], { body: leavingItem });
    const observer = { rowsChange: vi.fn() };
    await change(['a']);
    _observeRows(parent, observer);

    clear(context);

    expect(observer.rowsChange).not.toHaveBeenCalled();
    expect(parent.querySelectorAll('li')).toHaveLength(0);
  });

  it('leaves where it is a node leaving between the nodes of a row it moves', async () => {
    const twoItems: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, `${text}1`, reference);
      renderItem(parentNode, itemContext, `${text}2`, reference);
    };
    const { parent, context, texts, change } = setup(['a', 'b'], { body: twoItems });
    // A node of a block of the row "a", leaving between its two nodes
    const block = _scope(context, ELEMENT_LAYOUT);
    const leaving = document.createElement('li');
    leaving.textContent = 'leaving';
    mountNode(leaving, parent, block, parent.children[1], HEADER);
    leaveLater(leaving, block, 'leaving');
    clear(block, true, context);

    await change(['b', 'a']);

    expect(texts()).toEqual(['leaving', 'b1', 'b2', 'a1', 'a2']);
    await exit('leaving');
    expect(texts()).toEqual(['b1', 'b2', 'a1', 'a2']);
  });

  it('creates a new row for a key coming back while its row leaves', async () => {
    const { parent, texts, forFn, change } = setup(['a', 'b'], { body: leavingItem });
    const old = parent.children[1];

    await change(['a']);
    await change(['a', 'b']);

    expect(forFn).toHaveBeenCalledTimes(3);
    expect(texts()).toEqual(['a', 'b', 'b']);
    await exit('b');
    expect(texts()).toEqual(['a', 'b']);
    expect(parent.children[1]).not.toBe(old);
  });

  it('lets the content of the @empty leave once there are items', async () => {
    const empty: ForConfig['empty'] = (parentNode, parentContext, reference) => {
      const scope = _scope(parentContext, ELEMENT_LAYOUT);
      const li = document.createElement('li');
      li.textContent = 'none';
      mountNode(li, parentNode, scope, reference, HEADER);
      leaveLater(li, scope, 'none');
      return scope;
    };
    const { texts, change } = setup([], { empty });

    await change(['a']);

    expect(texts()).toEqual(['none', 'a']);
    await exit('none');
    expect(texts()).toEqual(['a']);
  });
});

describe('_for with a row throwing in its first run', () => {
  /**
   * Renders a @for of the items given into a list, each row rendering its item with an effect counting the runs reading
   * a signal, the row of the item `failing` names throwing once rendered.
   */
  function renderFailing(items: string[], failing: string, state: { runs: number, source: () => number }): { list: HTMLElement, render: () => void } {
    const list = document.createElement('ul');
    const block: ForConfig['block'] = (parentNode, parentContext, values, index, reference) => {
      const row = itemScope(parentContext);
      renderItem(parentNode, row, String(values[index]), reference);
      _bindEffect(row, () => {
        state.source();
        state.runs++;
      }, undefined);
      if (values[index] === failing) {
        throw new Error(`${failing} failed`);
      }

      return row;
    };
    return { list, render: () => _for(list, createRoot(), null, { items: () => items, track: (_context, item) => item as string, block, slot: HEADER }) };
  }

  it('clears the rows rendered before the one throwing and the one throwing, their nodes removed', async () => {
    const state = { runs: 0, source: signal(0) };
    const { list, render } = renderFailing(['a', 'b', 'c'], 'b', state);

    expect(render).toThrow('b failed');

    expect(list.querySelectorAll('li')).toHaveLength(0);
    state.source.set(1);
    await flush();
    expect(state.runs).toBe(2);
  });

  it('removes the nodes a new row throwing in an update rendered without tracking them, as a block of the row not held yet', async () => {
    const list = document.createElement('ul');
    const items = signal(['a']);
    _for(list, createRoot(), null, {
      items: () => items(),
      track: (_context, item) => item as string,
      block: (parentNode, parentContext, values, index, reference) => {
        const row = itemScope(parentContext);
        renderItem(parentNode, row, String(values[index]), reference);
        if (values[index] === 'x') {
          parentNode.insertBefore(document.createElement('em'), reference);
          throw new Error('x failed');
        }

        return row;
      },
      slot: HEADER
    });
    const errors = new Array<unknown>();
    const queue = queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));

    // The row comes after a row kept, then first in the list
    items.set(['a', 'x']);
    await flush();
    items.set(['x', 'a']);
    await flush();
    vi.restoreAllMocks();

    expect(errors).toEqual([new Error('x failed'), new Error('x failed')]);
    expect(list.querySelector('em')).toBeNull();
  });

  it('removes once each node a new row throwing in an update left, also when the code a removal runs inserts one again and removes another', async () => {
    const { parent, change } = setup(['a'], { body: (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      if (text === 'b') {
        parentNode.insertBefore(document.createElement('i'), reference);
        parentNode.insertBefore(document.createElement('u'), reference);
        throw new Error('row');
      }
    } });
    const removeChild = parent.removeChild.bind(parent);
    let removals = 0;
    parent.removeChild = node => {
      if (++removals > 9) {
        throw new Error('endless removals');
      }

      removeChild(node);
      if (node.nodeName === 'I') {
        parent.insertBefore(node, parent.lastChild);
        removeChild(parent.querySelector('u')!);
      }

      return node;
    };
    const errors = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => Promise.resolve().then(callback).catch(() => {}));
    onTestFinished(() => errors.mockRestore());

    await change(['a', 'b']);
    await flush();

    // The element of the row and the other node, then the row kept
    expect(removals).toBe(3);
  });

  it('leaves the rows to the @try whose content renders, which clears them with their nodes', async () => {
    const { TryScope } = await import('../../models/try-scope/try-scope');
    const state = { runs: 0, source: signal(0) };
    const { list, render } = renderFailing(['a', 'b'], 'b', state);
    const scope = new TryScope();
    try {
      expect(render).toThrow('b failed');
    } finally {
      scope.close();
    }

    expect(list.querySelectorAll('li')).toHaveLength(2);
    state.source.set(1);
    await flush();
    expect(state.runs).toBe(4);

    for (const context of scope.contexts) {
      clear(context);
    }

    expect(list.querySelectorAll('li')).toHaveLength(0);
  });
});

describe('_for with @@portal in its rows', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /**
   * A directive connected in a context, applied to an element, as `@@portal` checks it once rendered.
   */
  const directiveOf = (element: Element, context: Context) => ({ element, _xdContext: context }) as unknown as CustomDirective;

  /**
   * Reads the node marked as the one of a @for creating a row, leaving it marked.
   */
  function markedNode(creatingRow = _creatingRow): Node | null {
    const marked = creatingRow(null);
    creatingRow(marked);
    return marked;
  }

  /**
   * Renders the item into an `<li>` holding a `<span>`, both checked by `_assertPortable` as they render, as a directive
   * applied to them would be: the messages of the checks of the `<li>` are kept, by item, and the ones of the `<span>`.
   */
  function checkingBody(checks: string[]): Body {
    return (parentNode, itemContext, text, reference) => {
      renderItemWithChildren(parentNode, itemContext, text, reference);
      const li = parentNode.querySelector(`li:nth-child(${[...parentNode.children].findIndex(child => child.textContent === text) + 1})`)!;
      for (const element of [li, li.appendChild(document.createElement('span'))]) {
        try {
          _assertPortable(directiveOf(element, element === li ? itemContext : itemContext[containerSlot(itemContext)] as Context));
          checks.push(`${text}: ${element.localName} accepted`);
        } catch (error) {
          checks.push(`${text}: ${(error as Error).message.slice(0, 50)}`);
        }
      }
    };
  }

  it('rejects an element at the top of a row as the row renders, in its first run and in a later one, the elements inside it accepted', async () => {
    const checks = new Array<string>();
    const { change } = setup(['a'], { body: checkingBody(checks) });

    await change(['a', 'b']);

    expect(checks).toEqual([
      'a: <li> applies @@portal at the top of a row of a @fo',
      'a: span accepted',
      'b: <li> applies @@portal at the top of a row of a @fo',
      'b: span accepted'
    ]);
    // Once the rows are created, the node of the @for is no longer marked
    expect(markedNode()).toBeNull();
  });

  it('marks the node of the @for creating a row again once a @for of the row created its own', () => {
    const marks = new Array<Node | null>();
    const body: Body = (parentNode, itemContext, _text, reference) => {
      const li = document.createElement('li');
      mountNode(li, parentNode, itemContext, reference as Comment | null, freeSlot(itemContext));
      _for(li, itemContext, null, {
        items: () => ['inner'],
        track: (_context, item) => item as string,
        block: (_innerParent, innerContext) => {
          marks.push(markedNode());
          return itemScope(innerContext);
        },
        last: true
      });
      marks.push(markedNode());
    };
    const { parent } = setup(['a'], { body, variables: null });

    expect(marks).toEqual([parent.firstElementChild, parent]);
  });

  it('leaves the node of the @for marked no longer once a row throws', async () => {
    const failing: Body = (parentNode, itemContext, text, reference) => {
      renderItem(parentNode, itemContext, text, reference);
      if (text === 'x') {
        throw new Error('x');
      }
    };
    expect(() => setup(['x'], { body: failing })).toThrow('x');
    expect(markedNode()).toBeNull();

    const errors = new Array<unknown>();
    const queue = queueMicrotask;
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));
    const { change } = setup(['a'], { body: failing });
    await change(['a', 'x']);

    expect(errors).toEqual([new Error('x')]);
    expect(markedNode()).toBeNull();
  });

  it('marks nothing in production', async () => {
    devMode.value = false;
    onTestFinished(() => {
      devMode.value = true;
    });
    vi.resetModules();
    const production = await import('./for.util');
    const portable = await import('../portable/portable.util');
    const context = await import('../context/context.util');
    const signals = await import('@xaendar/reactivity');
    const parent = document.createElement('ul');
    const items = signals.signal(['a']);
    const marks = new Array<Node | null>();
    const root = context._scope(null, layoutOf(0, 1, 1));
    production._for(parent, root, null, {
      items: () => items(),
      track: (_context, item) => item as string,
      block: (_parentNode, parentContext) => {
        marks.push(markedNode(portable._creatingRow));
        return context._scope(parentContext, layoutOf(0, 2, 1));
      },
      slot: HEADER
    });

    items.set(['a', 'b']);
    await flush();

    expect(marks).toEqual([null, null]);
  });
});
