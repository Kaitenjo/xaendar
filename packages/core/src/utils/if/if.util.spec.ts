// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTAINER_SLOTS, HEADER, LEAVE_HANDLER } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { BlockConfig } from '../../types/if/block-config.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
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

const { _bindEffect } = await import('../../signals/binding/binding');
const { _scope, STRUCTURAL_LAYOUT, clear, ELEMENT_LAYOUT, mountNode, refresh, update } = await import('../context/context.util');
const { markLeavingScope } = await import('../leaving/leaving.util');
const { _if } = await import('./if.util');
const { CREATE_NODES } = await import('../create-nodes/create-nodes.util');
const { _SSR_MARKERS, MAX_BLOCK_RENDERS } = await import('../../costants');
const { signal } = await import('@xaendar/reactivity');
const { CustomDirective } = await import('../../models/custom-directive/custom-directive');
const { _defineDirective } = await import('../directive-registry/directive-registry.util');
const { onLeave } = await import('../on-leave/on-leave.util');
const { _renderElement } = await import('../render-element/render-element.util');

type Context = _Context;

/**
 * The signal the conditions and the content of a branch both read.
 */
const user = signal<{ name: string } | null>(null);

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

function createRoot() {
  return _scope(null, STRUCTURAL_LAYOUT);
}

/**
 * The layout of a scope declaring some variables, then holding a block.
 */
const layoutOf = (count: number): _ScopeLayout => ({ size: HEADER + count + CONTAINER_SLOTS, nodes: HEADER + count, containers: HEADER + count });

function branch(label: string, condition?: (context: Context) => unknown) {
  const block = vi.fn((parent: HTMLElement, parentContext: Context, reference: Node | null) => {
    const context = _scope(parentContext, ELEMENT_LAYOUT);
    const element = document.createElement('span');
    element.textContent = label;
    mountNode(element, parent, context, reference as Comment | null, HEADER);
    return context;
  });
  return { condition, block };
}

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

const text = (parent: HTMLElement) => Array.from(parent.querySelectorAll('span')).map(span => span.textContent);

describe('_if', () => {
  it('inserts an anchor comment', () => {
    const parent = document.createElement('div');
    _if(parent, createRoot(), null, { branches: [branch('a', () => false)] });
    expect(parent.lastChild?.textContent).toBe('if');
  });

  it('gets the block with the marker of an @if, unless another one is given', () => {
    const block = vi.spyOn(CREATE_NODES, 'block');
    const context = createRoot();
    const parent = document.createElement('div');

    _if(parent, context, null, { branches: [], slot: HEADER });
    _if(parent, context, null, { branches: [] }, _SSR_MARKERS.switch);
    _if(parent, context, null, { branches: [], last: true });

    expect(block.mock.calls).toEqual([
      [context, parent, null, 'if', _SSR_MARKERS.if, undefined, HEADER],
      [context, parent, null, 'if', _SSR_MARKERS.switch, undefined, undefined],
      [context, parent, null, 'if', _SSR_MARKERS.if, true, undefined]
    ]);
    block.mockRestore();
  });

  it('renders the last block of its parent without anchor, appending every branch it switches to at the end of the parent', async () => {
    const parent = document.createElement('div');
    parent.appendChild(document.createElement('i')).textContent = 'i';
    const value = signal(1);
    const nodes = () => Array.from(parent.childNodes).map(node => `${node.nodeName}:${node.textContent}`);
    _if(parent, createRoot(), null, { branches: [branch('a', () => value() === 1), branch('b', () => value() === 2)], last: true });

    expect(nodes()).toEqual(['I:i', 'SPAN:a']);

    value.set(2);
    await flush();
    expect(nodes()).toEqual(['I:i', 'SPAN:b']);

    value.set(9);
    await flush();
    expect(nodes()).toEqual(['I:i']);

    value.set(1);
    await flush();
    expect(nodes()).toEqual(['I:i', 'SPAN:a']);
  });

  describe('single branch', () => {
    it('renders the branch when the condition is true', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => true)] });
      expect(text(parent)).toEqual(['a']);
    });

    it('renders nothing when the condition is false', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => false)] });
      expect(text(parent)).toEqual([]);
    });

    it('toggles the branch reactively', async () => {
      const parent = document.createElement('div');
      const show = signal(true);
      const a = branch('a', () => show());
      _if(parent, createRoot(), null, { branches: [a] });

      show.set(false);
      await flush();
      expect(text(parent)).toEqual([]);

      show.set(true);
      await flush();
      expect(text(parent)).toEqual(['a']);
      expect(a.block).toHaveBeenCalledTimes(2);
    });

    it('does not re-render the branch when it stays active', async () => {
      const parent = document.createElement('div');
      const value = signal(1);
      const a = branch('a', () => value() > 0);
      _if(parent, createRoot(), null, { branches: [a] });

      value.set(2);
      await flush();

      expect(a.block).toHaveBeenCalledOnce();
    });
  });

  describe('if / else', () => {
    it('renders the if branch when the condition is true', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => true), branch('b')] });
      expect(text(parent)).toEqual(['a']);
    });

    it('renders the else branch when the condition is false', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => false), branch('b')] });
      expect(text(parent)).toEqual(['b']);
    });

    it('swaps the branches reactively, destroying the previous one', async () => {
      const parent = document.createElement('div');
      const flag = signal(true);
      _if(parent, createRoot(), null, { branches: [branch('a', () => flag()), branch('b')] });

      flag.set(false);
      await flush();
      expect(text(parent)).toEqual(['b']);

      flag.set(true);
      await flush();
      expect(text(parent)).toEqual(['a']);
    });
  });

  describe('if / else if', () => {
    it('renders the if branch when its condition is true', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => true), branch('b', () => true)] });
      expect(text(parent)).toEqual(['a']);
    });

    it('renders the else if branch when only its condition is true', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => false), branch('b', () => true)] });
      expect(text(parent)).toEqual(['b']);
    });

    it('renders nothing when no condition is true, since the second branch is not an else', () => {
      const parent = document.createElement('div');
      const b = branch('b', () => false);
      _if(parent, createRoot(), null, { branches: [branch('a', () => false), b] });

      expect(text(parent)).toEqual([]);
      expect(b.block).not.toHaveBeenCalled();
    });

    it('destroys the active branch when no condition is true anymore', async () => {
      const parent = document.createElement('div');
      const value = signal(2);
      const b = branch('b', () => value() === 2);
      _if(parent, createRoot(), null, { branches: [branch('a', () => value() === 1), b] });
      expect(text(parent)).toEqual(['b']);

      value.set(9);
      await flush();
      expect(text(parent)).toEqual([]);

      value.set(2);
      await flush();
      expect(text(parent)).toEqual(['b']);
      expect(b.block).toHaveBeenCalledTimes(2);
    });
  });

  describe('branches without a condition', () => {
    it('renders a single branch without a condition', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a')] });
      expect(text(parent)).toEqual(['a']);
    });

    it.each([
      ['a branch with a condition', () => true],
      ['another branch without a condition', undefined]
    ])('renders a branch without a condition even when it is followed by %s', (_description, condition) => {
      const parent = document.createElement('div');
      const b = branch('b', condition);
      _if(parent, createRoot(), null, { branches: [branch('a'), b] });

      expect(text(parent)).toEqual(['a']);
      expect(b.block).not.toHaveBeenCalled();
    });
  });

  describe('if / else if / else', () => {
    const config = (value: () => number): BlockConfig => ({
      branches: [
        branch('a', () => value() === 1),
        branch('b', () => value() === 2),
        branch('c')
      ]
    });

    it('renders the first matching branch', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, config(() => 2));
      expect(text(parent)).toEqual(['b']);
    });

    it('falls back to the branch without condition', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, config(() => 3));
      expect(text(parent)).toEqual(['c']);
    });

    it('renders nothing when no branch matches', () => {
      const parent = document.createElement('div');
      _if(parent, createRoot(), null, { branches: [branch('a', () => false), branch('b', () => false), branch('c', () => false)] });
      expect(text(parent)).toEqual([]);
    });

    it('destroys the active branch when no branch matches anymore', async () => {
      const parent = document.createElement('div');
      const value = signal(1);
      const a = branch('a', () => value() === 1);
      _if(parent, createRoot(), null, { branches: [a, branch('b', () => value() === 2), branch('c', () => value() === 3)] });

      value.set(9);
      await flush();
      expect(text(parent)).toEqual([]);

      value.set(1);
      await flush();
      expect(text(parent)).toEqual(['a']);
      expect(a.block).toHaveBeenCalledTimes(2);
    });

    it('switches branch reactively', async () => {
      const parent = document.createElement('div');
      const value = signal(1);
      _if(parent, createRoot(), null, config(() => value()));

      value.set(2);
      await flush();
      expect(text(parent)).toEqual(['b']);

      value.set(3);
      await flush();
      expect(text(parent)).toEqual(['c']);
    });
  });

  it('honours the reference node', () => {
    const parent = document.createElement('div');
    const reference = document.createComment('ref');
    parent.appendChild(reference);

    _if(parent, createRoot(), reference, { branches: [branch('a', () => true)] });

    expect(Array.from(parent.childNodes).map(node => node.textContent)).toEqual(['a', 'if', 'ref']);
  });

  it('destroys the active branch and stops reacting with the parent context', async () => {
    const parent = document.createElement('div');
    const context = createRoot();
    const show = signal(true);
    const a = branch('a', () => show());
    _if(parent, context, null, { branches: [a], slot: HEADER });

    clear(context);
    show.set(false);
    show.set(true);
    await flush();

    expect(parent.childNodes.length).toBe(0);
    expect(a.block).toHaveBeenCalledOnce();
  });

  it('calls the conditions with the component of the context as this and the context', () => {
    const component = { visible: true };
    const context = _scope(createRoot(), layoutOf(0), undefined, component);
    const condition = vi.fn(function (this: typeof component, _context: Context) {
      return this.visible;
    });
    const parent = document.createElement('div');

    _if(parent, context, null, { branches: [branch('a', condition)] });

    expect(text(parent)).toEqual(['a']);
    // Once to select the branch, once more after rendering it
    expect(condition.mock.contexts).toEqual([component, component]);
    expect(condition.mock.calls).toEqual([[context], [context]]);
  });

  it('follows a variable of the template its conditions read when the scope is refreshed with it', () => {
    const context = _scope(createRoot(), layoutOf(1));
    context[HEADER] = true;
    const parent = document.createElement('div');
    _if(parent, context, null, { branches: [branch('a', scope => scope[HEADER]), branch('b')], reads: [0] });

    update(context, HEADER, false);
    refresh(context, [0]);

    expect(text(parent)).toEqual(['b']);
  });

  it('shares the same config and the same conditions between two instances of the block, each reading its own context, without writing into the config', () => {
    const condition = vi.fn((scope: Context) => scope[HEADER]);
    const a = branch('a', condition);
    const b = branch('b');
    const config = deepFreeze<BlockConfig>({ branches: [a, b], reads: [0] });
    const first = _scope(createRoot(), layoutOf(1));
    const second = _scope(createRoot(), layoutOf(1));
    first[HEADER] = true;
    second[HEADER] = false;
    const firstParent = document.createElement('div');
    const secondParent = document.createElement('div');

    _if(firstParent, first, null, config);
    _if(secondParent, second, null, config);

    const scopes = new Map([[first, 'first'], [second, 'second']]);
    expect(text(firstParent)).toEqual(['a']);
    expect(text(secondParent)).toEqual(['b']);
    expect(condition.mock.calls.map(call => scopes.get(call[0]))).toEqual(['first', 'first', 'second', 'second']);

    update(second, HEADER, true);
    refresh(second, [0]);
    update(first, HEADER, false);
    refresh(first, [0]);

    expect(text(firstParent)).toEqual(['b']);
    expect(text(secondParent)).toEqual(['a']);
    expect(condition.mock.calls.map(call => scopes.get(call[0]))).toEqual(['first', 'first', 'second', 'second', 'second', 'second', 'first', 'first']);
    expect(a.block.mock.calls.map(call => scopes.get(call[1]))).toEqual(['first', 'second']);
    expect(b.block.mock.calls.map(call => scopes.get(call[1]))).toEqual(['second', 'first']);
  });
});

describe('_if run again by a variable of the template', () => {
  it.each([
    ['read a signal', (context: Context) => user() && context[HEADER]],
    ['read no signal', (context: Context) => context[HEADER] === 1 || user()]
  ])('removes its content before the bindings of the content run with a state it rules out, its first run having %s', async (_, condition) => {
    user.set({ name: 'Ada' });
    const names = new Array<string>();
    const { block } = branch('a');
    const context = _scope(null, { ...layoutOf(1), variables: ['row'] });
    context[HEADER] = 1;
    const parent = document.createElement('div');
    _if(parent, context, null, {
      reads: [0],
      branches: [{
        condition,
        block: (parent: HTMLElement, parentContext: Context, reference: Node | null) => {
          const content = block(parent, parentContext, reference);
          _bindEffect(content, () => names.push(user()?.name ?? 'no user'), null);
          return content;
        }
      }]
    });

    update(context, HEADER, 2);
    refresh(context, [0]);
    expect(text(parent)).toEqual(['a']);

    user.set(null);
    await flush();

    expect(text(parent)).toEqual([]);
    expect(names).toEqual(['Ada']);
  });
});

describe('_if with a branch writing its conditions', () => {
  /**
   * A branch writing a signal when it renders, as the input of a component or the onInit of a directive would.
   */
  function writing(label: string, condition: ((context: Context) => unknown) | undefined, write: () => void) {
    const { block } = branch(label);
    return {
      condition,
      block: vi.fn((parent: HTMLElement, parentContext: Context, reference: Node | null) => {
        const context = block(parent, parentContext, reference);
        write();
        return context;
      })
    };
  }

  it('selects its branch again when the branch it renders in a later run writes what the conditions read', async () => {
    const on = signal(false);
    const parent = document.createElement('div');
    _if(parent, createRoot(), null, { branches: [writing('a', () => on(), () => on.set(false)), branch('b')] });
    expect(text(parent)).toEqual(['b']);

    on.set(true);
    await flush();
    expect(text(parent)).toEqual(['b']);
    expect(on()).toBe(false);

    // Still listening: the next change renders the branch again
    on.set(true);
    await flush();
    expect(text(parent)).toEqual(['b']);
  });

  it('selects its branch again in its first run', () => {
    const on = signal(true);
    const parent = document.createElement('div');
    _if(parent, createRoot(), null, { branches: [writing('a', () => on(), () => on.set(false)), branch('b')] });
    expect(text(parent)).toEqual(['b']);
  });

  it('tracks the conditions it reads only once a branch has written the first one', async () => {
    const first = signal(false);
    const second = signal(false);
    const parent = document.createElement('div');
    _if(parent, createRoot(), null, { branches: [writing('a', () => first(), () => first.set(false)), branch('b', () => second()), branch('c')] });

    first.set(true);
    await flush();
    expect(text(parent)).toEqual(['c']);

    second.set(true);
    await flush();
    expect(text(parent)).toEqual(['b']);
  });

  it('renders nothing again when the branch it renders writes the condition of no other branch', async () => {
    const on = signal(false);
    const other = signal(0);
    const parent = document.createElement('div');
    const config = { branches: [writing('a', () => on(), () => other.set(1)), branch('b')] };
    _if(parent, createRoot(), null, config);

    on.set(true);
    await flush();
    expect(text(parent)).toEqual(['a']);
    expect(config.branches[0].block).toHaveBeenCalledTimes(1);
  });

  it('throws once its branches keep selecting each other', () => {
    const on = signal(true);
    const parent = document.createElement('div');
    expect(() => _if(parent, createRoot(), null, { branches: [writing('a', () => on(), () => on.set(false)), writing('b', undefined, () => on.set(true))] }))
      .toThrow(`An @if or a @switch rendered ${MAX_BLOCK_RENDERS} times in a row: the content of each branch changes the conditions selecting another one`);
  });

  it('throws a short message in a build for production', () => {
    const on = signal(true);
    devMode.value = false;
    try {
      expect(() => _if(document.createElement('div'), createRoot(), null, { branches: [writing('a', () => on(), () => on.set(false)), writing('b', undefined, () => on.set(true))] }))
        .toThrow(new Error('@if: endless renders'));
    } finally {
      devMode.value = true;
    }
  });
});

/**
 * Captures the errors the effects throw, which escape their microtask.
 */
function captureErrors(): unknown[] {
  const errors = new Array<unknown>();
  const queue = queueMicrotask;
  vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
    try {
      task();
    } catch (error) {
      errors.push(error);
    }
  }));
  return errors;
}

describe('_if with a branch throwing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * The layout of a scope holding a branch rendered inline, of one node and its cleanups, and the block of the branch.
   */
  const INLINE_LAYOUT: _ScopeLayout = { size: HEADER + 2 + CONTAINER_SLOTS, nodes: HEADER, bindings: HEADER, containers: HEADER + 2 };

  /**
   * A branch rendering a `<span>` whose text an effect writes from a signal, counting its runs, then throwing while
   * `failing` says so: in a scope of its own, or inline.
   */
  function throwing(label: string, condition: () => boolean, state: { failing: boolean, runs: number, source: () => number }, inline = false) {
    const render = (parent: HTMLElement, context: Context, reference: Node | null) => {
      const element = document.createElement('span');
      element.textContent = label;
      mountNode(element, parent, context, reference as Comment | null, inline ? 0 : HEADER);
      _bindEffect(context, () => {
        state.source();
        state.runs++;
      }, undefined);
      if (state.failing) {
        throw new Error(`${label} failed`);
      }
    };

    return inline ? {
      condition,
      base: HEADER,
      size: 2,
      nodes: [0],
      cleanup: 1,
      block: (parent: HTMLElement, context: Context, reference: Node | null) => {
        render(parent, context, reference);
        return undefined;
      }
    } : {
      condition,
      block: (parent: HTMLElement, parentContext: Context, reference: Node | null) => {
        const context = _scope(parentContext, ELEMENT_LAYOUT);
        render(parent, context, reference);
        return context;
      }
    };
  }

  for (const inline of [false, true]) {
    it(`clears a branch ${inline ? 'rendered inline' : 'in a scope of its own'} whose render throws in an update, showing none until a run selects it again`, async () => {
      const errors = captureErrors();
      const { signal: create } = await import('@xaendar/reactivity');
      const state = { failing: true, runs: 0, source: create(0) };
      const selected = signal('b');
      const parent = document.createElement('div');
      _if(parent, _scope(null, INLINE_LAYOUT), null, { branches: [throwing('a', () => selected() === 'a', state, inline), branch('b')] });

      selected.set('a');
      await flush();
      expect(errors).toEqual([new Error('a failed')]);
      expect(text(parent)).toEqual([]);
      // Its effect no longer runs
      state.source.set(1);
      await flush();
      expect(state.runs).toBe(1);

      // Selected again once another branch was shown, it renders again
      state.failing = false;
      selected.set('b');
      await flush();
      selected.set('a');
      await flush();
      expect(text(parent)).toEqual(['a']);
    });

    it(`renders again a branch ${inline ? 'rendered inline' : 'in a scope of its own'} which threw when the next run selects it again`, async () => {
      const errors = captureErrors();
      const state = { failing: true, runs: 0, source: () => 0 };
      const selected = signal('b');
      const other = signal(0);
      const parent = document.createElement('div');
      _if(parent, _scope(null, INLINE_LAYOUT), null, { branches: [throwing('a', () => selected() === 'a' && other() >= 0, state, inline), branch('b')] });

      selected.set('a');
      await flush();
      expect(text(parent)).toEqual([]);
      state.failing = false;
      other.set(1);
      await flush();

      expect(errors).toEqual([new Error('a failed')]);
      expect(text(parent)).toEqual(['a']);
    });

    it(`keeps the nodes of a branch ${inline ? 'rendered inline' : 'in a scope of its own'} adopting the ones of the server whose render throws, stopping its effects`, async () => {
      const { signal: create } = await import('@xaendar/reactivity');
      const state = { failing: true, runs: 0, source: create(0) };
      // The strategy of a hydration, which the branch adopts its nodes with
      const claim: NodeStrategy = Object.assign(Object.create(CREATE_NODES) as NodeStrategy, { adopt: () => claim });
      const parent = document.createElement('div');

      expect(() => _if(parent, _scope(null, INLINE_LAYOUT, claim), null, { branches: [throwing('a', () => true, state, inline)] })).toThrow('a failed');

      expect(text(parent)).toEqual(['a']);
      state.source.set(1);
      await flush();
      expect(state.runs).toBe(1);
    });
  }
});

describe('_if with a branch throwing after changing its conditions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * A branch selecting another one as it renders, then throwing.
   */
  const leaving = (context: () => Context | undefined, selected: { (): string, set(value: string): void }, next: string) => ({
    condition: () => selected() === 'a',
    block: (parentNode: HTMLElement, parentContext: Context, reference: Node | null) => {
      const scope = _scope(parentContext, ELEMENT_LAYOUT);
      mountNode(document.createElement('span'), parentNode, scope, reference as Comment | null, HEADER);
      selected.set(next);
      const holder = context();
      if (holder) {
        clear(holder, false);
      }

      throw new Error('a failed');
    }
  });

  it('renders in a later run the branch the conditions select now, reporting the error, and follows them', async () => {
    const errors = captureErrors();
    const selected = signal('b');
    const parent = document.createElement('div');
    _if(parent, createRoot(), null, { branches: [leaving(() => undefined, selected, 'c'), branch('b', () => selected() === 'b'), branch('c')] });

    selected.set('a');
    await flush();
    expect(text(parent)).toEqual(['c']);
    expect(errors).toEqual([new Error('a failed')]);

    selected.set('b');
    await flush();
    expect(text(parent)).toEqual(['b']);
  });

  it('throws in the first run, whose error is the one of what renders the block', () => {
    const selected = signal('a');
    expect(() => _if(document.createElement('div'), createRoot(), null, { branches: [leaving(() => undefined, selected, 'b'), branch('b')] })).toThrow('a failed');
  });

  it('renders nothing once the scope holding it was cleared meanwhile', async () => {
    const errors = captureErrors();
    const selected = signal('b');
    const parent = document.createElement('div');
    const context = createRoot();
    _if(parent, context, null, { branches: [leaving(() => context, selected, 'c'), branch('b', () => selected() === 'b'), branch('c')] });

    selected.set('a');
    await flush();
    expect(text(parent)).not.toContain('c');
    expect(errors).toEqual([new Error('a failed')]);
  });
});

describe('_if with branches leaving', () => {
  /**
   * Registers on an element a handler whose exit settles once the test calls the function it pushes, and marks the
   * scope tracking it, as `onLeave` does from a directive starting.
   */
  function leaveLater(element: Element, scope: Context, exits: Array<() => void>): void {
    (element as Element & Record<typeof LEAVE_HANDLER, LeaveHandler>)[LEAVE_HANDLER] = () => new Promise<void>(resolve => exits.push(resolve));
    markLeavingScope(scope);
  }

  it('inserts the branch selected at the anchor while the ones replaced leave, removing every copy once it has left', async () => {
    const exits = new Array<() => void>();
    const leaving = (label: string, condition: () => boolean) => ({
      condition,
      block: (parent: HTMLElement, parentContext: Context, reference: Node | null) => {
        const context = _scope(parentContext, ELEMENT_LAYOUT);
        const element = document.createElement('span');
        element.textContent = label;
        mountNode(element, parent, context, reference as Comment | null, HEADER);
        leaveLater(element, context, exits);
        return context;
      }
    });
    const parent = document.createElement('div');
    const selected = signal('a');
    _if(parent, createRoot(), null, { branches: [leaving('a', () => selected() === 'a'), leaving('b', () => selected() === 'b')] });

    selected.set('b');
    await flush();
    selected.set('a');
    await flush();
    selected.set('b');
    await flush();

    expect(text(parent)).toEqual(['a', 'b', 'a', 'b']);
    expect(parent.lastChild?.textContent).toBe('if');
    exits[1]();
    await flush();
    expect(text(parent)).toEqual(['a', 'a', 'b']);
    exits[0]();
    exits[2]();
    await flush();
    expect(text(parent)).toEqual(['b']);
  });

  it('lets an element at the top of a branch leave with the handler a directive of its template registered, the directive stopped at once', async () => {
    const exits = new Array<() => void>();
    const destroyed = vi.fn();
    _defineDirective('leavingBranch', class extends CustomDirective {
      public onInit(): void {
        onLeave(this.element, () => new Promise<void>(resolve => exits.push(resolve)));
      }

      public onDestroy(): void {
        destroyed();
      }
    });
    const leaving = (label: string, condition: () => boolean) => ({
      condition,
      block: (parent: HTMLElement, parentContext: Context, reference: Node | null) => {
        const context = _scope(parentContext, ELEMENT_LAYOUT);
        _renderElement(parent, context, reference as Comment | null, { tagName: 'span', slot: HEADER, directives: [{ selector: 'leavingBranch' }], children: element => void element.append(label) });
        return context;
      }
    });
    const parent = document.createElement('div');
    const selected = signal('a');
    _if(parent, createRoot(), null, { branches: [leaving('a', () => selected() === 'a'), leaving('b', () => selected() === 'b')] });

    selected.set('b');
    await flush();

    expect(destroyed).toHaveBeenCalledOnce();
    expect(text(parent)).toEqual(['a', 'b']);
    exits[0]();
    await flush();
    expect(text(parent)).toEqual(['b']);
  });

  it('lets the nodes of a branch rendered inline leave', async () => {
    const exits = new Array<() => void>();
    const layout: _ScopeLayout = { size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER + 1 };
    const inline = (label: string, condition: () => boolean) => ({
      condition,
      base: HEADER,
      size: 1,
      nodes: [0],
      block: (parent: HTMLElement, context: Context, reference: Node | null) => {
        const element = document.createElement('span');
        element.textContent = label;
        mountNode(element, parent, context, reference as Comment | null, 0);
        leaveLater(element, context, exits);
        return undefined;
      }
    });
    const parent = document.createElement('div');
    const selected = signal('a');
    _if(parent, _scope(null, layout), null, { branches: [inline('a', () => selected() === 'a'), inline('b', () => selected() === 'b')] });

    selected.set('b');
    await flush();

    expect(text(parent)).toEqual(['a', 'b']);
    exits[0]();
    await flush();
    expect(text(parent)).toEqual(['b']);
  });
});
