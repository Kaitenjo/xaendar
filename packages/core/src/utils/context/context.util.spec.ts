// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { CLEANUP, COMPONENT, CONTAINER_SLOTS, HEADER, KEYS, LAYOUT, LEAVE_HANDLER, PARENT, PARENT_NODE, POSITION } from '../../costants';
import { _bindEffect, _bindSite } from '../../signals/binding/binding';
import type { BindingSite } from '../../types/binding-site.type';
import type { Cleanup } from '../../types/cleanup.type';
import type { _Context } from '../../types/context.type';
import type { Branch } from '../../types/if/branch.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { _ScopeLayout } from '../../types/scope-layout.type';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { closeTryScope, openTryScope } from '../try-scope/try-scope.util';
import { _declare, _placeNode, _read, _releasePlacedNode, _scope, _set, addCleanup, addOwnCleanup, bindingsBase, clear, clearInline, containerSlot, createAnchor, ELEMENT_LAYOUT, EMPTY_LAYOUT, endBlockRender, forEachChild, forEachInline, getNodeStrategy, goesWithLeaving, isLeaving, LEAVE_TIMEOUT, markLeavingScope, mountNode, moveTo, nextStaying, nodesEnd, propagate, refresh, removeCleanup, renderInline, resumeScope, setNodeStrategy, startBlockRender, STRUCTURAL_LAYOUT, suspendScope, swapNodeStrategy, trackNode, update, withoutLeaving } from './context.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * The layout of a scope declaring the variables named, followed by some nodes and some containers.
 */
function layoutOf(variables: string[], nodes = 0, containers = 0): _ScopeLayout {
  const layout = { size: HEADER + variables.length + nodes + CONTAINER_SLOTS * containers, nodes: HEADER + variables.length, variables };
  return containers ? { ...layout, containers: layout.nodes + nodes } : layout;
}

/**
 * The layout of a scope holding blocks, and no variable nor node.
 */
const HOLDER = layoutOf([], 0, 3);

/**
 * The layout of a scope holding a node, then blocks.
 */
const ELEMENT_HOLDER = layoutOf([], 1, 3);

/**
 * Holds a scope in the first empty container of another one, as a block does: a scope holding blocks when none is given.
 */
function addChild(scope: _Context, child: _Context = _scope(scope, HOLDER)): _Context {
  let slot = containerSlot(scope);
  while (scope[slot]) {
    slot += CONTAINER_SLOTS;
  }

  scope[slot] = child;
  return child;
}

/**
 * The scopes the containers of a scope hold, in order.
 */
function childrenOf(scope: _Context): _Context[] {
  const children = new Array<_Context>();
  forEachChild(scope, (child, list) => list.push(child), children);
  return children;
}

/**
 * The nodes a scope tracks, in the order of their slots.
 */
const nodesOf = (scope: _Context): unknown[] => scope.slice(scope[LAYOUT].nodes, nodesEnd(scope)).filter(Boolean);

/**
 * Registers a binding of a scope reading some of its variables, by slot, as a template does: it records the values of
 * the variables at each run, and reads the signal, if any, while `readsSignal` holds.
 */
function bindVariables(scope: _Context, slots: number[], ids: number[], signal?: Signal.State<number>, readsSignal: () => boolean = () => true): unknown[][] {
  const runs = new Array<unknown[]>();
  _bindEffect(scope, (context: _Context) => {
    const values = slots.map(slot => _read(context, 0, slot));
    if (signal && readsSignal()) {
      values.push(signal.get());
    }
    runs.push(values);
  }, scope, undefined, undefined, ids);
  return runs;
}

describe('_scope', () => {
  it('creates an array of the size of its layout, its header holding the parent, the node of its nodes, the component, the cleanups and the layout', () => {
    const layout = layoutOf(['row'], 2);
    const scope = _scope(null, layout);

    expect(HEADER).toBe(5);
    expect(scope).toHaveLength(HEADER + 3);
    expect(scope[PARENT]).toBeNull();
    expect(scope[PARENT_NODE]).toBeNull();
    expect(scope[COMPONENT]).toBeUndefined();
    expect(scope[CLEANUP]).toBeNull();
    expect(scope[LAYOUT]).toBe(layout);
    expect(scope.slice(HEADER)).toEqual([undefined, undefined, undefined]);
  });

  it('gives the root of a render the component it renders, which the scopes it holds inherit', () => {
    const component = {};
    const root = _scope(null, EMPTY_LAYOUT, CREATE_NODES, component);

    expect(root[COMPONENT]).toBe(component);
    expect(_scope(root, EMPTY_LAYOUT)[COMPONENT]).toBe(component);
  });

  it('keeps the strategy of a hydration outside of the scope, inherited by the scopes created in it, until it is the one creating the nodes', () => {
    const strategy = { name: 'claim' } as unknown as NodeStrategy;
    const parent = _scope(null, EMPTY_LAYOUT, strategy);
    const inherited = _scope(parent, EMPTY_LAYOUT);
    const creating = _scope(parent, EMPTY_LAYOUT, CREATE_NODES);

    expect(parent).toHaveLength(HEADER);
    expect(getNodeStrategy(parent)).toBe(strategy);
    expect(getNodeStrategy(inherited)).toBe(strategy);
    expect(getNodeStrategy(creating)).toBe(CREATE_NODES);
    expect(getNodeStrategy(_scope(creating, EMPTY_LAYOUT))).toBe(CREATE_NODES);

    // Once every scope creates its nodes again, none is looked up
    setNodeStrategy(parent, CREATE_NODES);
    clear(inherited);
    expect(getNodeStrategy(parent)).toBe(CREATE_NODES);
    expect(getNodeStrategy(_scope(parent, EMPTY_LAYOUT))).toBe(CREATE_NODES);
  });

  it('is collected by the @try rendering its content, and by no other', () => {
    const scope = openTryScope();
    const created = _scope(null, EMPTY_LAYOUT);
    closeTryScope(scope);
    _scope(null, EMPTY_LAYOUT);

    expect(scope.contexts).toEqual([created]);
  });
});

describe('startBlockRender', () => {
  /**
   * Creates the scope of a block holding a node in a parent, with an effect counting its runs.
   */
  function renderBlock(parentNode: Element, counter: { runs: number, source: () => number }, nodeStrategy?: NodeStrategy): _Context {
    const scope = _scope(null, layoutOf([], 1), nodeStrategy);
    mountNode(document.createElement('span'), parentNode, scope, null, HEADER);
    _bindEffect(scope, () => {
      counter.source();
      counter.runs++;
    }, undefined);
    return scope;
  }

  it('clears the first scope a render throwing created, its nodes and its effects, and only that one', async () => {
    const { signal } = await import('@xaendar/reactivity');
    const counter = { runs: 0, source: signal(0) };
    const parentNode = document.createElement('div');
    const kept = renderBlock(parentNode, counter);

    const outer = startBlockRender();
    const block = renderBlock(parentNode, counter);
    const inner = _scope(block, layoutOf([], 1));
    mountNode(document.createElement('b'), parentNode, inner, null, HEADER);
    endBlockRender(outer, true);

    expect(parentNode.innerHTML).toBe('<span></span><b></b>');
    expect(block[PARENT_NODE]).toBeNull();
    counter.source.set(1);
    await flush();
    expect(counter.runs).toBe(3);
    expect(kept[PARENT_NODE]).toBe(parentNode);
  });

  it('keeps the nodes of a scope adopting the ones of the server, stopping its effects: a hydration throwing leaves the DOM as it is', async () => {
    const { signal } = await import('@xaendar/reactivity');
    const counter = { runs: 0, source: signal(0) };
    const parentNode = document.createElement('div');

    const outer = startBlockRender();
    const block = renderBlock(parentNode, counter, { name: 'claim' } as unknown as NodeStrategy);
    endBlockRender(outer, true);

    expect(parentNode.innerHTML).toBe('<span></span>');
    expect(block[PARENT_NODE]).toBeNull();
    counter.source.set(1);
    await flush();
    expect(counter.runs).toBe(1);
  });

  it('leaves the scope of a render throwing in the first render of a @try to the @try, which clears it with its nodes', async () => {
    const { signal } = await import('@xaendar/reactivity');
    const counter = { runs: 0, source: signal(0) };
    const parentNode = document.createElement('div');

    const scope = openTryScope();
    const outer = startBlockRender();
    const block = renderBlock(parentNode, counter, { name: 'claim' } as unknown as NodeStrategy);
    endBlockRender(outer, true);
    closeTryScope(scope);

    expect(block[PARENT_NODE]).toBe(parentNode);
    expect(scope.contexts).toEqual([block]);
    clear(block);
    expect(parentNode.innerHTML).toBe('');
    counter.source.set(1);
    await flush();
    expect(counter.runs).toBe(1);
  });

  it('keeps the scope of a render that ended, and holds the scope of each render nested in another one', () => {
    const parentNode = document.createElement('div');
    const outer = startBlockRender();
    const first = _scope(null, layoutOf([], 1));
    mountNode(document.createElement('i'), parentNode, first, null, HEADER);

    const nested = startBlockRender();
    const second = _scope(first, layoutOf([], 1));
    mountNode(document.createElement('b'), parentNode, second, null, HEADER);
    endBlockRender(nested, true);
    expect(parentNode.innerHTML).toBe('<i></i>');

    const ended = startBlockRender();
    const third = _scope(first, layoutOf([], 1));
    mountNode(document.createElement('u'), parentNode, third, null, HEADER);
    endBlockRender(ended, false);

    endBlockRender(outer, false);
    expect(parentNode.innerHTML).toBe('<i></i><u></u>');
  });

  it('clears nothing when the render threw before creating a scope, the render holding it still waiting for its own', () => {
    const parentNode = document.createElement('div');
    const outer = startBlockRender();
    endBlockRender(startBlockRender(), true);

    const scope = _scope(null, layoutOf([], 1));
    mountNode(document.createElement('i'), parentNode, scope, null, HEADER);
    endBlockRender(outer, true);

    expect(parentNode.innerHTML).toBe('');
  });
});

describe('variables', () => {
  it('reads a variable at its slot, in the scope itself or some scopes up the chain', () => {
    const root = _scope(null, layoutOf(['row']));
    root[HEADER] = 'outer';
    const inner = _scope(root, layoutOf(['row']));
    inner[HEADER] = 'inner';
    const nested = _scope(inner, EMPTY_LAYOUT);

    expect(_read(inner, 0, HEADER)).toBe('inner');
    expect(_read(nested, 1, HEADER)).toBe('inner');
    expect(_read(nested, 2, HEADER)).toBe('outer');
  });

  it('writes a variable at its slot, in the scope itself or some scopes up the chain', () => {
    const root = _scope(null, layoutOf(['field']));
    const inner = _scope(root, EMPTY_LAYOUT);

    _set(inner, 1, HEADER, 'value');
    _set(root, 0, HEADER + 0, 'other');

    expect(root[HEADER]).toBe('other');
  });

  it('throws, naming it, when an element ref or a @let is read before it is initialized', () => {
    const scope = _scope(null, layoutOf(['field', 'total']));
    _declare(scope, HEADER);
    _declare(scope, HEADER + 1, 'let');

    expect(() => _read(scope, 0, HEADER)).toThrow(new ReferenceError('Element ref "field" is read before the element it names is rendered'));
    expect(() => _read(scope, 0, HEADER + 1)).toThrow(new ReferenceError('@let "total" is read before its declaration is rendered'));

    _set(scope, 0, HEADER, 'element');
    expect(_read(scope, 0, HEADER)).toBe('element');
  });

  it('throws without a name for a scope whose layout lists none', () => {
    const scope = _scope(null, { size: HEADER + 1, nodes: HEADER + 1 });
    _declare(scope, HEADER);

    expect(() => _read(scope, 0, HEADER)).toThrow('Element ref "undefined" is read before the element it names is rendered');
  });

  it('updates a variable, telling whether it changed as Object.is compares, an initialization being no change', () => {
    const scope = _scope(null, layoutOf(['row', 'total', 'field']));
    scope[HEADER] = 1;
    _declare(scope, HEADER + 1, 'let');
    _declare(scope, HEADER + 2);

    expect(update(scope, HEADER, 1)).toBe(false);
    expect(update(scope, HEADER, 2)).toBe(true);
    expect(update(scope, HEADER, NaN)).toBe(true);
    expect(update(scope, HEADER, NaN)).toBe(false);
    expect(update(scope, HEADER + 1, 3)).toBe(false);
    expect(update(scope, HEADER + 2, 4)).toBe(false);
    expect(scope.slice(HEADER)).toEqual([NaN, 3, 4]);
  });
});

describe('containers', () => {
  it('gives the slot of a container, the first one by default, after the nodes, where the nodes end', () => {
    const scope = _scope(null, layoutOf(['row'], 2, 3));

    expect(containerSlot(scope)).toBe(HEADER + 3);
    expect(containerSlot(scope, 2)).toBe(HEADER + 3 + 2 * CONTAINER_SLOTS);
    expect(nodesEnd(scope)).toBe(HEADER + 3);
    expect(nodesEnd(_scope(null, layoutOf([], 2)))).toBe(HEADER + 2);
    expect(STRUCTURAL_LAYOUT).toEqual({ size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER + 1 });
  });

  it('visits the scopes its containers hold in order, the rows of a @for in theirs, and skips the empty ones', () => {
    const root = _scope(null, layoutOf([], 0, 4));
    const [first, second, third] = [_scope(root, EMPTY_LAYOUT), _scope(root, EMPTY_LAYOUT), _scope(root, EMPTY_LAYOUT)];
    root[containerSlot(root)] = first;
    root[containerSlot(root, 1)] = null;
    // The rows of a @for, its keys beside them, and a @for not run yet
    root[containerSlot(root, 2)] = [second, third];
    root[containerSlot(root, 2) + KEYS] = ['b', 'c'];
    root[containerSlot(root, 3) + POSITION] = document.createComment('for');

    expect(childrenOf(root)).toEqual([first, second, third]);
    expect(childrenOf(_scope(null, EMPTY_LAYOUT))).toEqual([]);
  });
});

describe('trackNode', () => {
  it('keeps a node in its slot, and the node it is inserted into once', () => {
    const scope = _scope(null, layoutOf([], 2));
    const parent = document.createElement('div');
    const [first, second] = [document.createElement('a'), document.createElement('b')];

    trackNode(first, parent, scope, HEADER);
    trackNode(second, parent, scope, HEADER + 1);

    expect(scope[PARENT_NODE]).toBe(parent);
    expect(nodesOf(scope)).toEqual([first, second]);
  });

  it('tracks no node without a slot', () => {
    const scope = _scope(null, layoutOf([], 1));
    trackNode(document.createElement('p'), document.createElement('div'), scope, undefined);

    expect(scope[PARENT_NODE]).toBeNull();
    expect(nodesOf(scope)).toEqual([]);
  });

  it('throws in development when a node is inserted into another node than the ones it tracks', () => {
    const scope = _scope(null, layoutOf([], 2));
    trackNode(document.createElement('a'), document.createElement('div'), scope, HEADER);

    expect(() => trackNode(document.createElement('b'), document.createElement('div'), scope, HEADER + 1)).toThrow('A scope tracks the nodes inserted into a single node: this one is inserted into another node');
  });
});

describe('cleanups', () => {
  it('keeps a single cleanup as it is, then the cleanups in an array from the second, run in registration order', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const seen = new Array<string>();
    const first = (): number => seen.push('first');
    addCleanup(scope, first);
    expect(scope[CLEANUP]).toBe(first);
    addCleanup(scope, { dispose: () => seen.push('second') });
    addCleanup(scope, () => seen.push('third'));

    clear(scope);
    clear(scope);

    expect(seen).toEqual(['first', 'second', 'third']);
  });

  it('keeps the cleanups in an array of their exact number, replaced as they are added, growing by itself past sixteen', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const cleanups = Array.from({ length: 18 }, () => vi.fn<() => void>());
    addCleanup(scope, cleanups[0]);
    addCleanup(scope, cleanups[1]);
    const pair = scope[CLEANUP];
    addCleanup(scope, cleanups[2]);
    expect(pair).toEqual([cleanups[0], cleanups[1]]);
    expect(scope[CLEANUP]).toEqual(cleanups.slice(0, 3));

    for (let i = 3; i < 16; i++) {
      addCleanup(scope, cleanups[i]);
    }

    const sixteen = scope[CLEANUP];
    addCleanup(scope, cleanups[16]);
    addCleanup(scope, cleanups[17]);
    expect(scope[CLEANUP]).toBe(sixteen);
    expect(scope[CLEANUP]).toEqual(cleanups);

    clear(scope);
    for (let i = 0; i < cleanups.length; i++) {
      expect(cleanups[i]).toHaveBeenCalledOnce();
    }
  });

  it('runs the cleanups a cleanup registers while they run, when the scope held several', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const seen = new Array<string>();
    addCleanup(scope, () => {
      seen.push('first');
      addCleanup(scope, () => {
        seen.push('added by the first');
        addCleanup(scope, () => seen.push('added by the added'));
      });
    });
    addCleanup(scope, () => seen.push('second'));

    clear(scope);

    expect(seen).toEqual(['first', 'second', 'added by the first', 'added by the added']);
    expect(scope[CLEANUP]).toBeNull();
  });

  it('runs the cleanups left when one removes itself or the ones after it while they run', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const seen = new Array<string>();
    const first = (): void => {
      seen.push('first');
      removeCleanup(scope, first);
    };
    const second = (): number => seen.push('second');
    addCleanup(scope, first);
    addCleanup(scope, second);
    clear(scope);
    expect(seen).toEqual(['first', 'second']);

    const [third, fourth] = [vi.fn<() => void>(), vi.fn<() => void>()];
    const remover = (): void => {
      removeCleanup(scope, third);
      removeCleanup(scope, fourth);
    };
    addCleanup(scope, vi.fn<() => void>());
    addCleanup(scope, remover);
    addCleanup(scope, third);
    addCleanup(scope, fourth);
    clear(scope);
    expect(third).not.toHaveBeenCalled();
    expect(fourth).not.toHaveBeenCalled();
  });

  it('runs every cleanup left when one removes itself or one before it while they run, as a cleanup destroying its owner', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const seen = new Array<string>();
    const first = (): number => seen.push('first');
    const second = (): void => {
      seen.push('second');
      removeCleanup(scope, second);
      removeCleanup(scope, first);
    };
    addCleanup(scope, first);
    addCleanup(scope, second);
    addCleanup(scope, () => seen.push('third'));
    addCleanup(scope, () => seen.push('fourth'));

    clear(scope);

    expect(seen).toEqual(['first', 'second', 'third', 'fourth']);
    expect(scope[CLEANUP]).toBeNull();

    // The cleanups of another scope, not visited, are removed at once
    const other = _scope(null, EMPTY_LAYOUT);
    const others = [vi.fn<() => void>(), vi.fn<() => void>(), vi.fn<() => void>()];
    others.forEach(cleanup => addCleanup(other, cleanup));
    addCleanup(scope, () => removeCleanup(other, others[0]));
    addCleanup(scope, vi.fn<() => void>());
    clear(scope);
    expect(other[CLEANUP]).toEqual(others.slice(1));
  });

  it('takes the holes the cleanups removed while visited left out of a scope refreshed, the ones after them run again', () => {
    const scope = _scope(null, layoutOf(['row']));
    scope[HEADER] = 'a';
    const runs = new Array<string>();
    const [kept, removed] = [vi.fn<() => void>(), vi.fn<() => void>()];
    _bindEffect(scope, (context: _Context) => {
      runs.push(`first ${_read(context, 0, HEADER)}`);
      if (runs.length > 2) {
        const [binding] = scope[CLEANUP] as Cleanup[];
        removeCleanup(scope, binding);
        removeCleanup(scope, removed);
      }
    }, scope, undefined, undefined, [0]);
    addCleanup(scope, removed);
    addCleanup(scope, kept);
    _bindEffect(scope, (context: _Context) => runs.push(`last ${_read(context, 0, HEADER)}`), scope, undefined, undefined, [0]);
    const [, , , last] = scope[CLEANUP] as Cleanup[];

    update(scope, HEADER, 'b');
    refresh(scope, [0]);

    expect(runs).toEqual(['first a', 'last a', 'first b', 'last b']);
    expect(scope[CLEANUP]).toEqual([kept, last]);
    clear(scope);
    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledOnce();
  });

  it('runs the other cleanups when one throws, reporting its error in a microtask', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const seen = new Array<string>();
    const error = new Error('cleanup');
    addCleanup(scope, () => {
      throw error;
    });
    addCleanup(scope, () => seen.push('second'));
    const queued = new Array<() => void>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

    try {
      expect(() => clear(scope)).not.toThrow();
    } finally {
      queue.mockRestore();
    }

    expect(seen).toEqual(['second']);
    expect(queued).toHaveLength(1);
    expect(() => queued[0]()).toThrow(error);
  });

  it('removes a cleanup, keeping the last one left as it is', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const [first, second, third] = [vi.fn<() => void>(), vi.fn<() => void>(), vi.fn<() => void>()];
    removeCleanup(scope, first);
    addCleanup(scope, first);
    removeCleanup(scope, second);
    removeCleanup(scope, first);
    expect(scope[CLEANUP]).toBeNull();

    addCleanup(scope, first);
    addCleanup(scope, second);
    addCleanup(scope, third);
    removeCleanup(scope, vi.fn<() => void>());
    removeCleanup(scope, second);
    expect(scope[CLEANUP]).toEqual([first, third]);
    removeCleanup(scope, first);
    expect(scope[CLEANUP]).toBe(third);

    clear(scope);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(third).toHaveBeenCalledOnce();
  });
});

describe('setNodeStrategy', () => {
  it('sets the strategy of the scope and of the scopes it holds, in its containers and in its cleanups, leaving the ones holding it', () => {
    const strategy = { name: 'claim' } as unknown as NodeStrategy;
    const root = _scope(null, HOLDER, strategy);
    const scope = addChild(root);
    const nested = addChild(addChild(scope));
    const held = _scope(scope, EMPTY_LAYOUT);
    addCleanup(scope, vi.fn<() => void>());
    addCleanup(scope, { scope: held });
    const single = _scope(null, EMPTY_LAYOUT, strategy);
    const heldAlone = _scope(single, EMPTY_LAYOUT);
    addCleanup(single, { scope: heldAlone });

    setNodeStrategy(scope, CREATE_NODES);
    setNodeStrategy(single, CREATE_NODES);

    expect(getNodeStrategy(root)).toBe(strategy);
    expect([scope, nested, held, heldAlone].map(getNodeStrategy)).toEqual([CREATE_NODES, CREATE_NODES, CREATE_NODES, CREATE_NODES]);
    setNodeStrategy(root, CREATE_NODES);
  });

  it('swaps the strategy of the scope alone', () => {
    const strategy = { name: 'claim' } as unknown as NodeStrategy;
    const scope = _scope(null, HOLDER);
    const child = addChild(scope);

    swapNodeStrategy(scope, strategy);

    expect(getNodeStrategy(scope)).toBe(strategy);
    expect(getNodeStrategy(child)).toBe(CREATE_NODES);
    swapNodeStrategy(scope, CREATE_NODES);
    expect(getNodeStrategy(scope)).toBe(CREATE_NODES);
  });
});

describe('moveTo', () => {
  it('moves the cleanups, the scopes they hold included, to another scope, leaving it empty', () => {
    const [staging, target] = [_scope(null, EMPTY_LAYOUT), _scope(null, EMPTY_LAYOUT)];
    const [first, second] = [vi.fn<() => void>(), vi.fn<() => void>()];
    addCleanup(staging, first);
    addCleanup(staging, second);
    const held = { scope: _scope(null, EMPTY_LAYOUT) };
    addCleanup(staging, held);

    moveTo(staging, target);

    expect(staging[CLEANUP]).toBeNull();
    expect(target[CLEANUP]).toEqual([first, second, held]);
  });

  it('moves a single cleanup, and nothing from a scope without cleanups', () => {
    const [staging, target] = [_scope(null, EMPTY_LAYOUT), _scope(null, EMPTY_LAYOUT)];
    moveTo(staging, target);
    expect(target[CLEANUP]).toBeNull();

    const cleanup = vi.fn();
    addCleanup(staging, cleanup);
    moveTo(staging, target);
    expect(target[CLEANUP]).toBe(cleanup);
  });

  it('keeps the cleanups of a scope moved to itself', () => {
    const scope = _scope(null, EMPTY_LAYOUT);
    const [first, second] = [vi.fn<() => void>(), vi.fn<() => void>()];
    addCleanup(scope, first);
    addCleanup(scope, second);

    moveTo(scope, scope);

    expect(scope[CLEANUP]).toEqual([first, second]);
  });
});

describe('clear', () => {
  // First: no node is placed before
  it('releases no node while none is placed', () => {
    const scope = _scope(null, layoutOf([], 1));
    const parent = document.createElement('div');
    const element = document.createElement('p');
    trackNode(element, parent, scope, HEADER);

    clear(scope);

    expect(_releasePlacedNode(element)).toBe(false);
  });

  it('removes each node from the node it is inserted into, from the last to the first, before running the cleanups and clearing the children, then empties its slots', () => {
    const scope = _scope(null, layoutOf(['row'], 2, 1));
    scope[HEADER] = 'a';
    const parent = document.createElement('div');
    const [a, b] = [parent.appendChild(document.createElement('a')), parent.appendChild(document.createElement('b'))];
    trackNode(a, parent, scope, HEADER + 1);
    trackNode(b, parent, scope, HEADER + 2);
    const removed = new Array<Node>();
    const removeNode = parent.removeChild.bind(parent);
    vi.spyOn(parent, 'removeChild').mockImplementation(<T extends Node>(child: T): T => {
      removed.push(child);
      return removeNode(child);
    });
    const seen = new Array<string>();
    addCleanup(scope, () => seen.push(`cleanup ${parent.childNodes.length}`));
    addCleanup(addChild(scope), () => seen.push(`child ${parent.childNodes.length}`));

    clear(scope);

    expect(removed).toEqual([b, a]);
    expect(seen).toEqual(['cleanup 0', 'child 0']);
    expect(scope.slice(HEADER)).toEqual([null, null, null, null, null, null]);
    expect(scope[PARENT_NODE]).toBeNull();
  });

  it('leaves a node moved into another node, a node never inserted and an empty slot', () => {
    const scope = _scope(null, layoutOf([], 3));
    const [parent, other] = [document.createElement('div'), document.createElement('div')];
    const moved = parent.appendChild(document.createElement('p'));
    trackNode(moved, parent, scope, HEADER);
    other.appendChild(moved);
    const never = document.createElement('p');
    trackNode(never, parent, scope, HEADER + 1);

    clear(scope);

    expect(moved.parentNode).toBe(other);
    expect(never.parentNode).toBeNull();
  });

  it('leaves the DOM as it is when told not to remove its nodes, running the cleanups and clearing the children', () => {
    const scope = _scope(null, ELEMENT_HOLDER);
    const parent = document.createElement('div');
    const node = parent.appendChild(document.createElement('p'));
    trackNode(node, parent, scope, HEADER);
    const child = addChild(scope, _scope(scope, ELEMENT_LAYOUT));
    const childNode = parent.appendChild(document.createElement('b'));
    trackNode(childNode, parent, child, HEADER);
    const cleanup = vi.fn();
    addCleanup(child, cleanup);

    clear(scope, false);

    expect(node.parentNode).toBe(parent);
    expect(childNode.parentNode).toBe(parent);
    expect(cleanup).toHaveBeenCalledOnce();
  });

  it('removes the nodes of a child beside its own, and leaves the ones of a child inside one of its elements, which go with it', () => {
    const scope = _scope(null, ELEMENT_HOLDER);
    const parent = document.createElement('div');
    const element = parent.appendChild(document.createElement('ul'));
    trackNode(element, parent, scope, HEADER);
    // A block at the top of the scope, beside its nodes
    const beside = addChild(scope, _scope(scope, ELEMENT_LAYOUT));
    const besideNode = parent.appendChild(document.createElement('p'));
    trackNode(besideNode, parent, beside, HEADER);
    // A block inside the element, holding a block of its own
    const inside = addChild(scope, _scope(scope, ELEMENT_HOLDER));
    const insideNode = element.appendChild(document.createElement('li'));
    trackNode(insideNode, element, inside, HEADER);
    const nested = addChild(inside, _scope(inside, ELEMENT_LAYOUT));
    const nestedNode = element.appendChild(document.createElement('li'));
    trackNode(nestedNode, element, nested, HEADER);
    const removeNode = vi.spyOn(element, 'removeChild');

    clear(scope);

    expect(element.parentNode).toBeNull();
    expect(besideNode.parentNode).toBeNull();
    expect(insideNode.parentNode).toBe(element);
    expect(nestedNode.parentNode).toBe(element);
    expect(removeNode).not.toHaveBeenCalled();
  });

  it('removes the nodes of the blocks a child tracking no node holds, and the ones of the children of a scope tracking none', () => {
    const scope = _scope(null, ELEMENT_HOLDER);
    const parent = document.createElement('div');
    trackNode(parent.appendChild(document.createElement('p')), parent, scope, HEADER);
    const block = addChild(addChild(scope), _scope(scope, ELEMENT_LAYOUT));
    const node = parent.appendChild(document.createElement('b'));
    trackNode(node, parent, block, HEADER);
    const empty = _scope(null, HOLDER);
    const emptyBlock = addChild(empty, _scope(empty, ELEMENT_LAYOUT));
    const emptyNode = parent.appendChild(document.createElement('i'));
    trackNode(emptyNode, parent, emptyBlock, HEADER);

    clear(scope);
    clear(empty);

    expect(node.parentNode).toBeNull();
    expect(emptyNode.parentNode).toBeNull();
  });

  it('clears the scopes its cleanups hold, removing their nodes, as the element of a component created in code, also when told not to remove its own', () => {
    const scope = _scope(null, ELEMENT_LAYOUT);
    const parent = document.createElement('div');
    trackNode(parent.appendChild(document.createElement('p')), parent, scope, HEADER);
    const target = document.createElement('section');
    const created = _scope(null, ELEMENT_LAYOUT);
    addCleanup(scope, { scope: created });
    const element = target.appendChild(document.createElement('x-toast'));
    trackNode(element, target, created, HEADER);

    clear(scope, false);

    expect(element.parentNode).toBeNull();
  });

  it('disposes the effects of the bindings, which never run again', async () => {
    const scope = _scope(null, layoutOf(['row']));
    scope[HEADER] = 'a';
    const signal = new Signal.State(1);
    const runs = bindVariables(scope, [HEADER], [0], signal);
    bindVariables(scope, [HEADER], [0]);

    clear(scope);
    signal.set(2);
    await flush();

    expect(runs).toHaveLength(1);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);
  });
});

describe('refresh', () => {
  it('runs again, in the order they were rendered, the bindings reading a variable that changed, and only them', () => {
    const scope = _scope(null, layoutOf(['row', 'index']));
    scope[HEADER] = 'a';
    scope[HEADER + 1] = 0;
    const order = new Array<string>();
    const row = bindVariables(scope, [HEADER], [0]);
    _bindEffect(scope, () => order.push('first'), null, undefined, undefined, [0, 1]);
    const index = bindVariables(scope, [HEADER + 1], [1]);
    addCleanup(scope, vi.fn<() => void>());
    _bindEffect(scope, () => order.push('second'), null, undefined, undefined, [0]);

    update(scope, HEADER, 'b');
    refresh(scope, [0]);

    expect(row).toEqual([['a'], ['b']]);
    expect(index).toEqual([[0]]);
    expect(order).toEqual(['first', 'second', 'first', 'second']);
  });

  it('refreshes the scopes inside the scope, which read its variables, a single binding as many', () => {
    const scope = _scope(null, layoutOf(['row'], 0, 1));
    scope[HEADER] = 'a';
    const nested = addChild(addChild(scope));
    const runs = new Array<unknown>();
    _bindEffect(nested, (context: _Context) => runs.push(_read(context, 2, HEADER)), nested, undefined, undefined, [0]);

    update(scope, HEADER, 'b');
    refresh(scope, [0]);

    expect(runs).toEqual(['a', 'b']);
  });

  it('refreshes the scopes its cleanups hold, as the branch of a conditional binding, after the bindings before them', () => {
    const scope = _scope(null, layoutOf(['row']));
    scope[HEADER] = 'a';
    const order = new Array<string>();
    _bindEffect(scope, () => order.push('selection'), null, undefined, undefined, [0]);
    const branch = _scope(scope, EMPTY_LAYOUT);
    addCleanup(scope, { scope: branch });
    _bindEffect(branch, (context: _Context) => order.push(`branch ${_read(context, 1, HEADER)}`), branch, undefined, undefined, [0]);

    update(scope, HEADER, 'b');
    refresh(scope, [0]);

    expect(order).toEqual(['selection', 'branch a', 'selection', 'branch b']);
  });

  it('makes a binding an effect when a run reads a signal, and a plain binding again when a run reads none', async () => {
    const scope = _scope(null, layoutOf(['row']));
    scope[HEADER] = { flagged: false };
    const signal = new Signal.State(1);
    const runs = bindVariables(scope, [HEADER], [0], signal, () => (scope[HEADER] as { flagged: boolean }).flagged);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);

    update(scope, HEADER, { flagged: true });
    refresh(scope, [0]);
    expect(Signal.subtle.hasSinks(signal)).toBe(true);

    signal.set(2);
    await flush();
    expect(runs.map(values => values[1])).toEqual([undefined, 1, 2]);

    update(scope, HEADER, { flagged: false });
    refresh(scope, [0]);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);

    signal.set(3);
    await flush();
    expect(runs).toHaveLength(4);
  });

  it('carries the identifiers of an outer refresh into a refresh run inside it, and never refreshes a scope twice', () => {
    const outer = _scope(null, layoutOf(['row'], 0, 1));
    outer[HEADER] = 'a';
    const inner = addChild(outer, _scope(outer, layoutOf(['cell'])));
    inner[HEADER] = 1;
    const runs = new Array<unknown[]>();
    _bindEffect(inner, (context: _Context) => runs.push([_read(context, 1, HEADER), _read(context, 0, HEADER)]), inner, undefined, undefined, [0, 1]);
    // A binding of the outer scope refreshing the inner one, as a @for reconciling its rows does
    _bindEffect(outer, (scope: _Context) => {
      if (scope[HEADER] === 'b') {
        update(inner, HEADER, 2);
        refresh(inner, [1]);
      }
    }, outer, undefined, undefined, [0]);

    update(outer, HEADER, 'b');
    refresh(outer, [0]);

    expect(runs).toEqual([['a', 1], ['b', 2]]);
  });

  it('does not refresh the scopes created while it runs, which render with the new values', () => {
    const scope = _scope(null, layoutOf(['row'], 0, 2));
    scope[HEADER] = 'a';
    const created = new Array<unknown[]>();
    _bindEffect(scope, (context: _Context) => {
      // A block rendering new content, which reads the variable
      const runs = new Array<unknown>();
      created.push(runs);
      const child = addChild(context);
      _bindEffect(child, (block: _Context) => runs.push(_read(block, 1, HEADER)), child, undefined, undefined, [0]);
    }, scope, undefined, undefined, [0]);

    update(scope, HEADER, 'b');
    refresh(scope, [0]);

    // The child created by the first run is refreshed, the one created by the refresh renders with the new value once
    expect(created).toEqual([['a', 'b'], ['b']]);
  });

  it('carries the identifier of a variable of the scope changed while it runs on to the bindings after it and the scopes inside the scope, not beside it', () => {
    const root = _scope(null, layoutOf(['row'], 0, 2));
    root[HEADER] = 'a';
    const scope = addChild(root, _scope(root, layoutOf(['label'], 0, 1)));
    _declare(scope, HEADER, 'let');
    const beside = addChild(root, _scope(root, layoutOf(['label'])));
    beside[HEADER] = 'beside';
    _bindEffect(scope, (context: _Context) => {
      if (update(context, HEADER, `${_read(context, 1, HEADER)}!`)) {
        propagate(context, 1);
      }
    }, scope, undefined, undefined, [0]);
    const after = bindVariables(scope, [HEADER], [1]);
    const inside = new Array<unknown>();
    const child = addChild(scope);
    _bindEffect(child, (context: _Context) => inside.push(_read(context, 1, HEADER)), child, undefined, undefined, [1]);
    const besides = bindVariables(beside, [HEADER], [1]);

    update(root, HEADER, 'b');
    refresh(root, [0]);

    expect(after).toEqual([['a!'], ['b!']]);
    expect(inside).toEqual(['a!', 'b!']);
    expect(besides).toEqual([['beside']]);
  });

  it('is run by a variable of the scope that changes outside of a refresh, as a @let reading a signal', () => {
    const scope = _scope(null, layoutOf(['total']));
    scope[HEADER] = 1;
    const runs = bindVariables(scope, [HEADER], [0]);

    update(scope, HEADER, 2);
    propagate(scope, 0);

    expect(runs).toEqual([[1], [2]]);
  });

  it('reports the error of a binding in a microtask, keeping it as it was, and runs the other ones', async () => {
    const scope = _scope(null, layoutOf(['row']));
    scope[HEADER] = 'a';
    const signal = new Signal.State(1);
    const failing = vi.fn((context: _Context) => {
      signal.get();
      if (context[HEADER] === 'b') {
        throw new Error('boom');
      }
    });
    _bindEffect(scope, failing, scope, undefined, undefined, [0]);
    const runs = bindVariables(scope, [HEADER], [0]);
    const tasks = new Array<() => void>();
    const queueMicrotask = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

    update(scope, HEADER, 'b');
    refresh(scope, [0]);
    queueMicrotask.mockRestore();

    expect(runs).toEqual([['a'], ['b']]);
    expect(tasks).toHaveLength(1);
    expect(() => tasks[0]()).toThrow('boom');
    // The effect of the failing binding still runs when its signal changes
    update(scope, HEADER, 'c');
    signal.set(2);
    await flush();
    expect(failing).toHaveBeenCalledTimes(3);
  });
});

describe('bindings in the slots of the scope', () => {
  /**
   * The layout of a scope declaring a variable, holding a node, then the slots of the bindings given, as the compiler
   * writes it.
   */
  const siteLayout = (sites: BindingSite[], slots: number): _ScopeLayout => ({ size: HEADER + 2 + slots, nodes: HEADER + 1, bindings: HEADER + 2, sites, variables: ['row'] });

  /**
   * A binding writing the variable of the scope and the signal it reads, if any, into its target, an array.
   */
  const write = vi.fn((scope: _Context, target: unknown[], site: BindingSite & { signal?: Signal.State<number> }) => {
    target.push(site.signal ? [scope[HEADER], site.signal.get()] : scope[HEADER]);
  });

  it('keeps in its slots the effect of a binding, null while it reads no signal, and the target of a binding reading variables', async () => {
    const signal = new Signal.State(1);
    const reading: BindingSite = { update: write, reads: [0], effect: 0, target: 1 };
    const watching: BindingSite & { signal: Signal.State<number> } = { update: write, signal, effect: 2 };
    const scope = _scope(null, siteLayout([reading, watching], 3));
    scope[HEADER] = 'a';
    const first = new Array<unknown>();
    const second = new Array<unknown>();

    _bindSite(scope, reading, first);
    _bindSite(scope, watching, second);
    expect(nodesEnd(scope)).toBe(HEADER + 2);
    expect(scope.slice(HEADER + 2)).toEqual([null, first, expect.objectContaining({ dispose: expect.any(Function) })]);
    expect(scope[CLEANUP]).toBeNull();

    signal.set(2);
    await flush();
    expect(second).toEqual([['a', 1], ['a', 2]]);
  });

  it('runs again with its target, before the cleanups, a binding reading a variable changed, its effect taking the place of the previous one', async () => {
    const signal = new Signal.State(1);
    const site: BindingSite & { signal?: Signal.State<number> } = { update: write, reads: [0], effect: 0, target: 1 };
    const scope = _scope(null, siteLayout([site], 2));
    scope[HEADER] = 'a';
    const target = new Array<unknown>();
    const order = new Array<unknown>();
    _bindSite(scope, site, target);
    _bindEffect(scope, () => order.push(target.length), null, undefined, undefined, [0]);

    // The new run reads a signal: it becomes an effect, the binding running again when the signal changes
    Object.assign(site, { signal });
    update(scope, HEADER, 'b');
    refresh(scope, [0]);
    expect(target).toEqual(['a', ['b', 1]]);
    expect(order).toEqual([1, 2]);

    signal.set(2);
    await flush();
    expect(target).toEqual(['a', ['b', 1], ['b', 2]]);

    delete site.signal;
    update(scope, HEADER, 'c');
    refresh(scope, [0]);
    expect(scope[HEADER + 2]).toBeNull();
    expect(Signal.subtle.hasSinks(signal)).toBe(false);
  });

  it('passes over a binding of its layout not bound yet, and over the ones reading no variable changed', () => {
    const update = vi.fn();
    const pending: BindingSite = { update, reads: [0], effect: 0, target: 1 };
    const other: BindingSite = { update, reads: [1], effect: 2, target: 3 };
    const scope = _scope(null, siteLayout([pending, other], 4));
    _bindSite(scope, other, null);
    update.mockClear();

    refresh(scope, [0]);

    expect(update).not.toHaveBeenCalled();
  });

  it('reports the error of a binding in its slots in a microtask, keeping its effect', async () => {
    const signal = new Signal.State(1);
    const failing = vi.fn((scope: _Context) => {
      signal.get();
      if (scope[HEADER] === 'b') {
        throw new Error('boom');
      }
    });
    const site: BindingSite = { update: failing, reads: [0], effect: 0, target: 1 };
    const scope = _scope(null, siteLayout([site], 2));
    scope[HEADER] = 'a';
    _bindSite(scope, site, null);
    const effect = scope[HEADER + 2];
    const tasks = new Array<() => void>();
    const queueMicrotask = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

    update(scope, HEADER, 'b');
    refresh(scope, [0]);
    queueMicrotask.mockRestore();

    expect(() => tasks[0]()).toThrow('boom');
    expect(scope[HEADER + 2]).toBe(effect);
  });

  it('disposes the effects of its bindings when it is cleared', async () => {
    const signal = new Signal.State(1);
    const site: BindingSite & { signal: Signal.State<number> } = { update: write, signal, effect: 0 };
    const scope = _scope(null, siteLayout([site], 1));
    const target = new Array<unknown>();
    _bindSite(scope, site, target);

    clear(scope);
    signal.set(2);
    await flush();

    expect(target).toHaveLength(1);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);
  });

  it('keeps among the cleanups a binding without slots, rendered in a scope the runtime creates', () => {
    const update = vi.fn();
    const scope = _scope(null, layoutOf(['row']));
    _bindSite(scope, { reads: [0] }, 'target', update);
    expect(update).toHaveBeenCalledWith(scope, 'target', { reads: [0] });

    refresh(scope, [0]);
    expect(update).toHaveBeenCalledTimes(2);
  });
});

describe('branches rendered inline', () => {
  /**
   * A scope holding a node, then the area of a block, of four slots, then its container.
   */
  const AREA_LAYOUT: _ScopeLayout = { size: HEADER + 5 + CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER + 1, sites: [], containers: HEADER + 5 };

  /**
   * A branch filling the area: a node in its first slot, a binding in the second one and its cleanups in the fourth.
   */
  function branchOf(block: Branch['block'], site: BindingSite = { update: vi.fn(), reads: [0], effect: 1, target: 2 }): Branch & InlineBranch {
    return { block, base: HEADER + 1, size: 4, nodes: [0], sites: [site], cleanup: 3 };
  }

  it('keeps in the slots of the branch its nodes, its bindings and its cleanups while it renders, its nodes got with its strategy', () => {
    const scope = _scope(null, AREA_LAYOUT);
    const parent = document.createElement('div');
    const own = parent.appendChild(document.createElement('p'));
    trackNode(own, parent, scope, HEADER);
    const strategy = { ...CREATE_NODES };
    const swapped = { ...CREATE_NODES };
    const seen = new Array<unknown>();
    const listener = vi.fn();
    const branch = branchOf((parentNode, context) => {
      const node = document.createElement('b');
      mountNode(node, parentNode, context, null, 0);
      _bindSite(context, branch.sites![0], node);
      addCleanup(context, listener);
      seen.push(getNodeStrategy(context), bindingsBase(context));
      swapNodeStrategy(context, swapped);
      seen.push(getNodeStrategy(context));
      return undefined;
    });

    renderInline(scope, branch, parent, null, strategy);

    expect(seen).toEqual([strategy, HEADER + 1, swapped]);
    expect(scope.slice(HEADER + 1, HEADER + 5)).toEqual([parent.lastChild, null, parent.lastChild, listener]);
    // Once it is rendered, the scope gets its nodes, its bindings and its cleanups again
    expect(getNodeStrategy(scope)).toBe(CREATE_NODES);
    expect(bindingsBase(scope)).toBe(HEADER + 1);
    expect(scope[PARENT_NODE]).toBe(parent);
    expect(scope[CLEANUP]).toBeNull();
  });

  it('keeps among the cleanups of the scope those added as its own while the branch renders', () => {
    const scope = _scope(null, AREA_LAYOUT);
    const own = vi.fn<() => void>();
    const branch = branchOf((_parentNode, context) => {
      addOwnCleanup(context, own);
      return undefined;
    });

    renderInline(scope, branch, document.createElement('div'), null, CREATE_NODES);
    clearInline(scope, branch, true, null);
    expect(own).not.toHaveBeenCalled();
    expect(scope[CLEANUP]).toBe(own);

    clear(scope);
    expect(own).toHaveBeenCalledOnce();
  });

  it('gets the scope back when the branch throws', () => {
    const scope = _scope(null, AREA_LAYOUT);
    const branch = branchOf(() => {
      throw new Error('boom');
    });

    expect(() => renderInline(scope, branch, document.createElement('div'), null, CREATE_NODES)).toThrow('boom');
    addCleanup(scope, vi.fn<() => void>());
    expect(scope[CLEANUP]).not.toBeNull();
  });

  it('empties its slots as clear empties a scope: its nodes from the last to the first, its effects, then its cleanups', async () => {
    const scope = _scope(null, AREA_LAYOUT);
    const parent = document.createElement('div');
    const signal = new Signal.State(1);
    const order = new Array<string>();
    const site: BindingSite = { update: () => order.push(`run ${signal.get()}`), effect: 1 };
    const branch: Branch & InlineBranch = {
      block: (parentNode, context) => {
        mountNode(document.createElement('a'), parentNode, context, null, 0);
        mountNode(document.createElement('b'), parentNode, context, null, 2);
        _bindSite(context, site);
        addCleanup(context, () => order.push(`cleanup ${parent.childNodes.length}`));
        addCleanup(context, () => order.push('second cleanup'));
        return undefined;
      },
      base: HEADER + 1, size: 4, nodes: [0, 2], sites: [site], cleanup: 3
    };
    renderInline(scope, branch, parent, null, CREATE_NODES);
    const removed = vi.spyOn(parent, 'removeChild');

    clearInline(scope, branch, true, parent);
    signal.set(2);
    await flush();

    expect(removed.mock.calls.map(([node]) => (node as Element).localName)).toEqual(['b', 'a']);
    expect(order).toEqual(['run 1', 'cleanup 0', 'second cleanup']);
    expect(scope.slice(HEADER + 1, HEADER + 5)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('removes the nodes of the branch only from the node they are inserted into, from any node when told none, and keeps them when told not to remove them', () => {
    const scope = _scope(null, AREA_LAYOUT);
    const parent = document.createElement('div');
    const elsewhere = document.createElement('section');
    const render = (parentNode: HTMLElement, context: _Context): undefined => {
      mountNode(document.createElement('a'), parentNode, context, null, 0);
      return undefined;
    };
    const branch: Branch & InlineBranch = { block: render, base: HEADER + 1, size: 1, nodes: [0] };

    renderInline(scope, branch, parent, null, CREATE_NODES);
    clearInline(scope, branch, true, elsewhere);
    expect(parent.childNodes).toHaveLength(1);

    renderInline(scope, branch, parent, null, CREATE_NODES);
    clearInline(scope, branch, false, null);
    expect(parent.childNodes).toHaveLength(2);

    renderInline(scope, branch, parent, null, CREATE_NODES);
    clearInline(scope, branch, true, null);
    expect(parent.childNodes).toHaveLength(2);
  });

  it('is visited, refreshed and emptied with the scope holding its block, its nodes removed when they are beside the ones of the scope', () => {
    const scope = _scope(null, { ...AREA_LAYOUT, variables: ['row'], size: HEADER + 6 + CONTAINER_SLOTS, nodes: HEADER + 1, bindings: HEADER + 2, containers: HEADER + 6 });
    scope[HEADER] = 'a';
    const parent = document.createElement('div');
    trackNode(parent.appendChild(document.createElement('p')), parent, scope, HEADER + 1);
    const runs = new Array<unknown>();
    const site: BindingSite = { update: (context: _Context) => runs.push(context[HEADER]), reads: [0], effect: 1, target: 2 };
    const branch: Branch & InlineBranch = {
      block: (parentNode, context) => {
        mountNode(document.createElement('b'), parentNode, context, null, 0);
        _bindSite(context, site, null);
        return undefined;
      },
      base: HEADER + 2, size: 3, nodes: [0], sites: [site]
    };
    renderInline(scope, branch, parent, null, CREATE_NODES);
    scope[containerSlot(scope)] = branch;
    const visited = new Array<unknown>();
    forEachInline(scope, (context, inline, argument) => visited.push(context, inline, argument), 'argument');
    forEachInline(_scope(null, EMPTY_LAYOUT), () => visited.push('none'), undefined);

    update(scope, HEADER, 'b');
    refresh(scope, [0]);
    clear(scope);

    expect(visited).toEqual([scope, branch, 'argument']);
    expect(runs).toEqual(['a', 'b']);
    expect(parent.childNodes).toHaveLength(0);
  });
});

describe('mountNode', () => {
  it('appends the node when no reference node is provided, and tracks it in its slot', () => {
    const parent = document.createElement('div');
    parent.appendChild(document.createElement('span'));
    const scope = _scope(null, ELEMENT_LAYOUT);
    const node = document.createElement('p');

    mountNode(node, parent, scope, undefined, HEADER);

    expect(parent.lastChild).toBe(node);
    expect(scope[HEADER]).toBe(node);
  });

  it('inserts the node before the reference node, tracking nothing without a slot', () => {
    const parent = document.createElement('div');
    const reference = parent.appendChild(document.createElement('span'));
    const scope = _scope(null, ELEMENT_LAYOUT);
    const node = document.createElement('p');

    mountNode(node, parent, scope, reference);

    expect(parent.firstChild).toBe(node);
    expect(nodesOf(scope)).toEqual([]);
  });
});

describe('createAnchor', () => {
  it('mounts a labelled comment, before the reference node or at the end', () => {
    const parent = document.createElement('div');
    const reference = parent.appendChild(document.createElement('span'));
    const scope = _scope(null, layoutOf([], 2));

    const first = createAnchor('if', parent, scope, reference, HEADER);
    const last = createAnchor('for', parent, scope);

    expect(first).toBeInstanceOf(Comment);
    expect(first.data).toBe('if');
    expect(parent.firstChild).toBe(first);
    expect(parent.lastChild).toBe(last);
    expect(nodesOf(scope)).toEqual([first]);
  });
});

describe('leaving', () => {
  /**
   * A promise settled from outside.
   */
  function deferred(): { promise: Promise<void>, resolve: () => void, reject: (error: unknown) => void } {
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    return { promise, resolve, reject };
  }

  /**
   * Gives an element a handler, without marking any scope.
   */
  function setHandler(element: Element, handler: LeaveHandler): void {
    (element as Element & Record<typeof LEAVE_HANDLER, LeaveHandler>)[LEAVE_HANDLER] = handler;
  }

  /**
   * Registers a handler on an element, marking the scope tracking it, as `onLeave` does from a directive starting.
   */
  function register(element: Element, scope: _Context, handler: LeaveHandler): void {
    setHandler(element, handler);
    markLeavingScope(scope);
  }

  /**
   * Renders an element at the top of a scope held by another one, as the branch of a block, registering the handler, if
   * any, on it.
   */
  function render(handler?: LeaveHandler, layout = ELEMENT_LAYOUT) {
    const holder = _scope(null, HOLDER);
    const scope = addChild(holder, _scope(holder, layout));
    const parent = document.createElement('div');
    const element = parent.appendChild(document.createElement('p'));
    trackNode(element, parent, scope, HEADER);
    if (handler) {
      register(element, scope, handler);
    }

    return { holder, scope, parent, element };
  }

  /**
   * A handler whose promise never settles.
   */
  const forever = () => vi.fn(() => new Promise<void>(() => undefined));

  it('reads no handler before one is registered, nor in a scope cleared without the scope holding its block, nor in a scope not marked', () => {
    const read = vi.fn();
    const define = (element: Element) => Object.defineProperty(element, LEAVE_HANDLER, { get: read });
    const first = render();
    define(first.element);

    clear(first.scope, true, first.holder);

    const marked = render(vi.fn());
    const second = render();
    define(second.element);
    clear(second.scope, true, second.holder);
    clear(marked.scope);

    expect(read).not.toHaveBeenCalled();
    expect(first.element.parentNode).toBeNull();
    expect(second.element.parentNode).toBeNull();
    expect(marked.element.parentNode).toBeNull();
  });

  it('keeps a node whose handler returns a promise until it settles, disposing everything else at once', async () => {
    const { promise, resolve } = deferred();
    const handler = vi.fn(() => promise);
    const { holder, scope, parent, element } = render(handler);
    const cleanup = vi.fn();
    addCleanup(scope, cleanup);
    const other = vi.fn();
    addCleanup(holder, other);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.parentNode).toBe(parent);
    expect(isLeaving(element)).toBe(true);
    expect(cleanup).toHaveBeenCalledOnce();
    expect(scope[HEADER]).toBeNull();
    expect(holder[CLEANUP]).toEqual([other, expect.objectContaining({ node: element, parentNode: parent, holder })]);

    resolve();
    await flush();

    expect(element.parentNode).toBeNull();
    expect(isLeaving(element)).toBe(false);
    expect(holder[CLEANUP]).toBe(other);
  });

  it('removes at once a node whose handler returns no promise, and the nodes of the scope without handler', () => {
    const handler = vi.fn();
    const { holder, scope, parent, element } = render(handler, layoutOf([], 2));
    const plain = parent.appendChild(document.createElement('b'));
    trackNode(plain, parent, scope, HEADER + 1);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledOnce();
    expect(element.parentNode).toBeNull();
    expect(plain.parentNode).toBeNull();
    expect(isLeaving(element)).toBe(false);
    expect(holder[CLEANUP]).toBeNull();
  });

  it('removes at once a node whose handler returns a value that is not a promise, as an Animation instead of its finished', () => {
    const { holder, scope, element } = render(() => ({ finished: Promise.resolve() }) as unknown as Promise<void>);

    clear(scope, true, holder);

    expect(element.parentNode).toBeNull();
    expect(isLeaving(element)).toBe(false);
    expect(holder[CLEANUP]).toBeNull();
  });

  it('leaves a node its handler moved, or wrapped, to the handler, clearing the rest of the scope, its rejection reported', async () => {
    const layer = document.createElement('section');
    const { promise, reject } = deferred();
    const moved = render(element => {
      layer.appendChild(element);
      return promise;
    });
    const wrapped = render(element => {
      element.replaceWith(layer.ownerDocument.createElement('div'));
      layer.appendChild(element);
    });
    const thrown = render(element => {
      layer.appendChild(element);
      throw new Error('moved, then thrown');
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

    for (const { scope, holder } of [moved, wrapped, thrown]) {
      expect(() => clear(scope, true, holder)).not.toThrow();
      expect(holder[CLEANUP]).toBeNull();
    }

    expect([...layer.children]).toEqual([moved.element, wrapped.element, thrown.element]);
    expect(isLeaving(moved.element)).toBe(false);
    reject(new Error('rejected'));
    await flush();
    await flush();
    vi.restoreAllMocks();
    expect(errors).toEqual([new Error('moved, then thrown'), new Error('rejected')]);
  });

  it('lets a node its handler wraps where it is leave through the wrapper, removed once the promise settles, or at once without one', async () => {
    const { promise, resolve } = deferred();
    const wrap = (element: Element) => {
      const wrapper = document.createElement('div');
      element.replaceWith(wrapper);
      wrapper.append(element);
    };
    const kept = render(element => {
      wrap(element);
      return promise;
    });
    const gone = render(wrap);
    for (const { parent } of [kept, gone]) {
      parent.prepend(document.createElement('i'));
      parent.append(document.createElement('b'));
    }

    clear(kept.scope, true, kept.holder);
    clear(gone.scope, true, gone.holder);
    const wrapper = kept.element.parentElement!;

    expect([...kept.parent.children].map(({ tagName }) => tagName)).toEqual(['I', 'DIV', 'B']);
    expect(isLeaving(wrapper)).toBe(true);
    expect(goesWithLeaving(kept.element)).toBe(true);
    expect(withoutLeaving([kept.element])).toEqual([]);
    expect(nextStaying(wrapper)).toBe(kept.parent.lastChild);
    expect([...gone.parent.children].map(({ tagName }) => tagName)).toEqual(['I', 'B']);
    resolve();
    await flush();
    expect([...kept.parent.children].map(({ tagName }) => tagName)).toEqual(['I', 'B']);
    expect(isLeaving(wrapper)).toBe(false);
    expect(kept.holder[CLEANUP]).toBeNull();
  });

  it('leaves to the handler a node it moves into a sibling, which stays', () => {
    const { holder, scope, parent, element } = render(element => {
      element.previousElementSibling!.append(element);
      return new Promise<void>(() => undefined);
    });
    const sibling = parent.insertBefore(document.createElement('i'), element);

    clear(scope, true, holder);

    expect(element.parentNode).toBe(sibling);
    expect(sibling.parentNode).toBe(parent);
    expect(isLeaving(sibling)).toBe(false);
    expect(holder[CLEANUP]).toBeNull();
  });

  it('removes at once a node whose handler throws, reporting the error in a microtask', () => {
    const { holder, scope, element } = render(() => {
      throw new Error('boom');
    });
    const tasks = new Array<() => void>();
    const queueMicrotask = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

    clear(scope, true, holder);
    queueMicrotask.mockRestore();

    expect(element.parentNode).toBeNull();
    expect(tasks).toHaveLength(1);
    expect(() => tasks[0]()).toThrow('boom');
  });

  it('removes a node whose handler rejects, reporting the error in a microtask', async () => {
    const { promise, reject } = deferred();
    const { holder, scope, parent, element } = render(() => promise);
    clear(scope, true, holder);
    const tasks = new Array<() => void>();
    const queueMicrotask = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

    expect(element.parentNode).toBe(parent);
    reject(new Error('boom'));
    await flush();
    queueMicrotask.mockRestore();

    expect(element.parentNode).toBeNull();
    expect(holder[CLEANUP]).toBeNull();
    expect(tasks).toHaveLength(1);
    expect(() => tasks[0]()).toThrow('boom');
  });

  it('removes a node once the longest time has passed, whatever its handler does later', async () => {
    vi.useFakeTimers();
    try {
      const { promise, resolve } = deferred();
      const { holder, scope, parent, element } = render(() => promise);

      clear(scope, true, holder);
      vi.advanceTimersByTime(LEAVE_TIMEOUT - 1);
      expect(element.parentNode).toBe(parent);
      vi.advanceTimersByTime(1);
      expect(element.parentNode).toBeNull();
      expect(isLeaving(element)).toBe(false);
      expect(holder[CLEANUP]).toBeNull();

      // A node inserted again by code outside Xaendar is not removed by the handler settling late
      parent.appendChild(element);
      resolve();
      await vi.runAllTimersAsync();
      expect(element.parentNode).toBe(parent);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits only for the nodes at the top of the scope: the ones inside them and the blocks beside them leave at once', () => {
    const handler = forever();
    const { holder, scope, parent, element } = render(handler, ELEMENT_HOLDER);
    const inner = element.appendChild(document.createElement('span'));
    register(inner, scope, handler);
    const beside = addChild(scope, _scope(scope, ELEMENT_LAYOUT));
    const besideNode = parent.appendChild(document.createElement('b'));
    trackNode(besideNode, parent, beside, HEADER);
    register(besideNode, beside, handler);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.parentNode).toBe(parent);
    expect(inner.parentNode).toBe(element);
    expect(besideNode.parentNode).toBeNull();
    clear(holder);
  });

  it('calls no handler when the scope is cleared with what holds it, or keeps the DOM as it is', () => {
    const handler = forever();
    const { holder, scope, parent, element } = render(handler);
    const kept = render(handler);

    clear(holder);
    clear(kept.scope, false, kept.holder);

    expect(handler).not.toHaveBeenCalled();
    expect(element.parentNode).toBeNull();
    expect(scope[HEADER]).toBeNull();
    expect(kept.element.parentNode).toBe(kept.parent);
    expect(parent.childNodes).toHaveLength(0);
  });

  it('removes at once the nodes leaving when the scope holding the block is cleared, the DOM kept or not', async () => {
    const { promise, resolve } = deferred();
    const first = render(() => promise);
    const second = render(() => promise);
    clear(first.scope, true, first.holder);
    clear(second.scope, true, second.holder);

    clear(first.holder);
    clear(second.holder, false);

    expect(first.element.parentNode).toBeNull();
    expect(second.element.parentNode).toBeNull();
    expect(isLeaving(first.element)).toBe(false);
    resolve();
    await flush();
    expect(first.holder[CLEANUP]).toBeNull();
  });

  it('lets a node leaving go with an ancestor removed, removing it from there once its handler settles', async () => {
    const { promise, resolve } = deferred();
    const { holder, scope, parent, element } = render(() => promise);
    const page = document.body.appendChild(document.createElement('main'));
    page.appendChild(parent);
    clear(scope, true, holder);

    page.remove();

    expect(element.isConnected).toBe(false);
    resolve();
    await flush();
    expect(element.parentNode).toBeNull();
  });

  it('leaves a node leaving moved into another node where it is once its handler settles', async () => {
    const { promise, resolve } = deferred();
    const { holder, scope, element } = render(() => promise);
    const other = document.createElement('section');
    clear(scope, true, holder);

    other.appendChild(element);
    resolve();
    await flush();

    expect(element.parentNode).toBe(other);
    expect(isLeaving(element)).toBe(false);
  });

  it('keeps a node of a branch rendered inline leaving when the block replaces it, not when the scope holding it is cleared', async () => {
    const { promise, resolve } = deferred();
    const layout: _ScopeLayout = { size: HEADER + 1, nodes: HEADER, bindings: HEADER };
    const branch: InlineBranch = { base: HEADER, size: 1, nodes: [0] };
    const scope = _scope(null, layout);
    const parent = document.createElement('div');
    const element = parent.appendChild(document.createElement('p'));
    scope[HEADER] = element;
    const handler = vi.fn(() => promise);
    register(element, scope, handler);

    clearInline(scope, branch, true, parent, true);

    expect(element.parentNode).toBe(parent);
    resolve();
    await flush();
    expect(element.parentNode).toBeNull();

    const other = parent.appendChild(document.createElement('p'));
    scope[HEADER] = other;
    register(other, scope, handler);
    clearInline(scope, branch, true, parent);
    expect(other.parentNode).toBeNull();
    expect(handler).toHaveBeenCalledOnce();
  });

  it('wakes the observers of the node the node leaves from, and leaves the nodes leaving out of the positions and of the elements found', async () => {
    const { promise, resolve } = deferred();
    const { holder, scope, parent, element } = render(() => promise);
    const inner = element.appendChild(document.createElement('span'));
    const after = parent.appendChild(document.createElement('b'));
    const records = new Array<MutationRecord>();
    const observer = new MutationObserver(list => records.push(...list));
    observer.observe(parent, { childList: true });

    expect(withoutLeaving([element, after])).toEqual([element, after]);
    expect(goesWithLeaving(inner)).toBe(false);
    clear(scope, true, holder);
    await flush();
    observer.disconnect();

    expect(records.length).toBeGreaterThan(0);
    expect(parent.childNodes).toHaveLength(2);
    expect(withoutLeaving([element, inner, after])).toEqual([after]);
    expect(goesWithLeaving(inner)).toBe(true);
    expect(goesWithLeaving(after)).toBe(false);
    expect(nextStaying(element)).toBe(after);
    expect(nextStaying(after)).toBe(after);
    expect(isLeaving(after)).toBe(false);
    parent.removeChild(after);
    expect(nextStaying(element)).toBeNull();
    resolve();
    await flush();
  });

  it('marks the scope of the element for the branch of a conditional binding applying the directive, and only it', () => {
    const handler = forever();
    const { holder, scope, parent, element } = render();
    setHandler(element, handler);
    markLeavingScope(_scope(_scope(scope, EMPTY_LAYOUT), EMPTY_LAYOUT));
    const unmarked = render();
    setHandler(unmarked.element, handler);

    clear(scope, true, holder);
    clear(unmarked.scope, true, unmarked.holder);

    expect(handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(element.parentNode).toBe(parent);
    expect(unmarked.element.parentNode).toBeNull();
    clear(holder);
  });

  /**
   * Places the element of a scope rendered by {@link render} elsewhere, in a holder appended to a target, as `@@portal`
   * does.
   */
  function place(element: Element) {
    const target = document.createElement('main');
    const placed = target.appendChild(document.createElement('xd-portal'));
    placed.appendChild(element);
    _placeNode(element, placed);
    return { target, placed };
  }

  it('removes the node standing for a node placed elsewhere at the top of a cleared scope, taking charge of it', () => {
    const { scope, element } = render();
    const { target, placed } = place(element);

    clear(scope);

    expect(placed.parentNode).toBeNull();
    expect(target.childNodes).toHaveLength(0);
    expect(element.parentNode).toBe(placed);
    expect(_releasePlacedNode(element)).toBe(false);
  });

  it('keeps the node standing for a placed node while the node leaves, then removes it', async () => {
    const { promise, resolve } = deferred();
    const handler = vi.fn(() => promise);
    const { holder, scope, parent, element } = render(handler);
    const { target, placed } = place(element);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(isLeaving(element)).toBe(true);
    expect(placed.parentNode).toBe(target);
    expect(holder[CLEANUP]).toEqual(expect.objectContaining({ node: element, removed: placed, parentNode: target }));
    expect(_releasePlacedNode(element)).toBe(false);
    expect(parent.childNodes).toHaveLength(0);

    resolve();
    await flush();
    expect(placed.parentNode).toBeNull();
    expect(isLeaving(element)).toBe(false);
  });

  it('removes at once the node standing for a placed node whose handler returns no promise', () => {
    const handler = vi.fn();
    const { holder, scope, element } = render(handler);
    const { placed } = place(element);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledOnce();
    expect(placed.parentNode).toBeNull();
  });

  it('leaves a placed node to the directive placing it when the node standing for it is out of the DOM, or the scope does not remove its nodes', () => {
    const removed = render();
    const { placed } = place(removed.element);
    placed.remove();
    clear(removed.scope);
    expect(_releasePlacedNode(removed.element)).toBe(true);

    const kept = render();
    const { target } = place(kept.element);
    clear(kept.scope, false);
    expect(target.childNodes).toHaveLength(1);
    expect(_releasePlacedNode(kept.element)).toBe(true);
    expect(_releasePlacedNode(kept.element)).toBe(false);
  });

  // Last: from then on, every scope reads the handlers of its nodes
  it('reads the handlers of every scope once one is registered without a scope telling where its element is', () => {
    const handler = forever();
    const first = render();
    setHandler(first.element, handler);
    markLeavingScope(_scope(null, EMPTY_LAYOUT));
    clear(first.scope, true, first.holder);
    const second = render();
    setHandler(second.element, handler);
    markLeavingScope(null);
    clear(second.scope, true, second.holder);

    expect(handler.mock.calls).toEqual([[first.element], [second.element]]);
    clear(first.holder);
    clear(second.holder);
  });
});

describe('suspendScope and resumeScope', () => {
  /**
   * A scope holding the slot of a binding, then three containers.
   */
  const SITE_HOLDER: _ScopeLayout = { size: HEADER + 1 + 3 * CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER, sites: [{ update: vi.fn(), effect: 0 }], containers: HEADER + 1 };

  /**
   * Binds the effect of a scope reading a signal, recording its runs.
   */
  function watch(scope: _Context, signal: Signal.State<number>, runs: number[], reads?: number[]): void {
    _bindEffect(scope, (state: Signal.State<number>) => runs.push(state.get()), signal, undefined, undefined, reads);
  }

  it('suspends the effects of a scope and of every scope it holds, keeping its nodes, then resumes them, running the ones whose signals changed', async () => {
    const signal = new Signal.State(0);
    const runs = new Array<number>();
    const scope = _scope(null, SITE_HOLDER);
    _bindSite(scope, { update: (_scope: _Context, target: number[]) => target.push(signal.get()), effect: 0 }, runs);
    const listener = vi.fn();
    addCleanup(scope, listener);
    watch(scope, signal, runs);
    watch(scope, signal, runs, [0]);
    // A binding reading a variable and no signal keeps no effect
    _bindEffect(scope, () => undefined, null, undefined, undefined, [0]);
    const child = addChild(scope, _scope(scope, EMPTY_LAYOUT));
    watch(child, signal, runs);
    const rows = [_scope(scope, EMPTY_LAYOUT), _scope(scope, EMPTY_LAYOUT)];
    const slot = containerSlot(scope, 1);
    scope[slot] = rows;
    scope[slot + KEYS] = ['a', 'b'];
    rows.forEach(row => watch(row, signal, runs));
    const held = _scope(null, EMPTY_LAYOUT);
    watch(held, signal, runs);
    addCleanup(scope, { scope: held });
    const plain = { dispose: vi.fn() };
    const resumable = { dispose: vi.fn(), suspend: vi.fn(), resume: vi.fn() };
    addCleanup(scope, plain);
    addCleanup(scope, resumable);
    runs.length = 0;

    suspendScope(scope);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);
    expect(resumable.suspend).toHaveBeenCalledOnce();
    signal.set(1);
    await flush();
    expect(runs).toEqual([]);

    resumeScope(scope);
    expect(runs).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(resumable.resume).toHaveBeenCalledOnce();
    expect(listener).not.toHaveBeenCalled();
    expect(plain.dispose).not.toHaveBeenCalled();
    signal.set(2);
    await flush();
    expect(runs).toHaveLength(14);
    clear(scope);
  });

  it('suspends and resumes the bindings and the cleanups of a branch rendered inline into the scope', () => {
    const signal = new Signal.State(0);
    const runs = new Array<number>();
    const layout: _ScopeLayout = { size: HEADER + 4 + CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER, sites: [], containers: HEADER + 4 };
    const scope = _scope(null, layout);
    const site: BindingSite = { update: (_scope: _Context, target: number[]) => target.push(signal.get()), effect: 1 };
    const branch: Branch & InlineBranch = {
      block: (_parentNode, context) => {
        _bindSite(context, site, runs);
        watch(context, signal, runs);
        return undefined;
      },
      base: HEADER, size: 4, nodes: [], sites: [site], cleanup: 3
    };
    renderInline(scope, branch, document.createElement('div'), null, CREATE_NODES);
    scope[HEADER + 4] = branch;
    const bare: Branch & InlineBranch = { block: () => undefined, base: HEADER, size: 0, nodes: [] };
    const other = _scope(null, layout);
    other[HEADER + 4] = bare;
    runs.length = 0;

    suspendScope(scope);
    suspendScope(other);
    signal.set(1);
    expect(Signal.subtle.hasSinks(signal)).toBe(false);
    resumeScope(scope);
    resumeScope(other);

    expect(runs).toEqual([1, 1]);
    clearInline(scope, branch, true, null);
  });

  it('removes at once a node leaving, held by a scope suspended', () => {
    const scope = _scope(null, ELEMENT_HOLDER);
    const parent = document.createElement('div');
    const child = _scope(scope, layoutOf([], 1));
    const node = document.createElement('p');
    mountNode(node, parent, child, null, HEADER);
    (node as unknown as Record<symbol, LeaveHandler>)[LEAVE_HANDLER] = () => new Promise<void>(() => undefined);
    markLeavingScope(child);
    clear(child, true, scope);
    expect(node.parentNode).toBe(parent);

    suspendScope(scope);

    expect(node.parentNode).toBeNull();
    expect(scope[CLEANUP]).toBeNull();
    resumeScope(scope);
    clear(scope);
  });

  it('reports the error of an effect or of an object resuming, and of an object suspending, the others going on', async () => {
    const signal = new Signal.State(0);
    const runs = new Array<number>();
    const scope = _scope(null, EMPTY_LAYOUT);
    const error = new Error('resume');
    _bindEffect(scope, (state: Signal.State<number>) => {
      if (state.get() === 1) {
        throw error;
      }
    }, signal);
    _bindEffect(scope, (state: Signal.State<number>) => {
      if (state.get() === 1) {
        throw error;
      }
    }, signal, undefined, undefined, [0]);
    addCleanup(scope, { dispose: () => undefined, suspend: () => { throw error; }, resume: () => { throw error; } });
    watch(scope, signal, runs);
    _bindSite(scope, { update: (_scope: _Context, state: Signal.State<number>) => {
      if (state.get() === 1) {
        throw error;
      }
    } }, signal);
    const tasks = new Array<() => void>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => { tasks.push(task); });

    try {
      suspendScope(scope);
      signal.set(1);
      resumeScope(scope);
    } finally {
      queue.mockRestore();
    }

    expect(runs).toEqual([0, 1]);
    expect(tasks).toHaveLength(5);
    tasks.forEach(task => expect(task).toThrow(error));
    clear(scope);
  });
});
