// @vitest-environment happy-dom
import type { ReadonlyResource, ResourceStatus } from '@xaendar/reactivity';
import { describe, expect, it, vi } from 'vitest';
import { BRANCH, CONTAINER_SLOTS, HEADER } from '../../costants';
import type { AwaitBlock } from '../../types/await/await-block.type';
import type { AwaitBranch } from '../../types/await/await-branch.type';
import type { _Context } from '../../types/context.type';
import type { Branch } from '../../types/if/branch.type';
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
vi.mock('../report-error/report-error.util', () => ({ reportError: vi.fn() }));

const { _bindEffect } = await import('../../signals/binding/binding');
const { _scope, STRUCTURAL_LAYOUT, ELEMENT_LAYOUT, clear, mountNode, refresh, update } = await import('../context/context.util');
const { _await, _selectAwaited } = await import('./await.util');
const { CREATE_NODES } = await import('../create-nodes/create-nodes.util');
const { _SSR_MARKERS, MAX_BLOCK_RENDERS } = await import('../../costants');
const { resource, signal } = await import('@xaendar/reactivity');
const { reportError } = await import('../report-error/report-error.util');
const { _try } = await import('../try/try.util');

type State = { readonly status: ResourceStatus, readonly value?: unknown, readonly error?: unknown };
type Fake = ReadonlyResource<unknown> & { readonly state: ReturnType<typeof signal<State>> };

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

function createRoot() {
  return _scope(null, STRUCTURAL_LAYOUT);
}

/**
 * A resource standing as its state says, read through one signal, as a resource is.
 */
function fake(initial: State): Fake {
  const state = signal(initial);
  const read = () => state().value;
  return Object.assign(read, {
    state,
    status: () => state().status,
    error: () => state().error,
    hasValue: () => state().value !== undefined
  }) as unknown as Fake;
}

/**
 * A branch rendering a `<span>` with its label in a scope of its own.
 */
function branch(label: string, effect?: () => void): Branch {
  return {
    block: vi.fn((parent: HTMLElement, parentContext: _Context, reference: Node | null) => {
      const context = _scope(parentContext, ELEMENT_LAYOUT);
      const element = document.createElement('span');
      element.textContent = label;
      mountNode(element, parent, context, reference as Comment | null, HEADER);
      effect?.();
      return context;
    })
  };
}

/**
 * The layout of the scope of an `@error` reading its error: the variable, then the `<span>` showing it.
 */
const ERROR_LAYOUT: _ScopeLayout = { size: HEADER + 2, nodes: HEADER + 1, variables: ['error'] };

/**
 * An `@error` reading its error as a variable, shown by a binding the variable refreshes.
 */
function errorBranch(renders: { count: number }): AwaitBranch {
  return {
    variable: HEADER,
    id: 7,
    block(parent: HTMLElement, parentContext: _Context, reference: Node | null, _strategy: NodeStrategy, error?: unknown) {
      renders.count++;
      const context = _scope(parentContext, ERROR_LAYOUT);
      context[HEADER] = error;
      const element = document.createElement('span');
      mountNode(element, parent, context, reference as Comment | null, HEADER + 1);
      _bindEffect(context, (scope: _Context, span: HTMLElement) => {
        span.textContent = `error: ${(scope[HEADER] as Error).message}`;
      }, context, element, undefined, [7]);
      return context;
    }
  };
}

/**
 * Builds the constant of an `@await`, as the compiler declares it in the module of the template.
 */
function awaitOf(resources: readonly ReadonlyResource<unknown>[], branches: AwaitBlock['branches'], extra?: Partial<AwaitBlock>): AwaitBlock {
  return { resources: resources.map(resource => () => resource), branches, ...extra };
}

const text = (parent: HTMLElement) => Array.from(parent.querySelectorAll('span')).map(span => span.textContent);

const RESOLVED: State = { status: 'resolved', value: 'Ada' };

describe('_await', () => {
  const all = () => [branch('content'), branch('loading'), branch('error')] as const;

  it.each<[string, State[], string[]]>([
    ['the content when every resource holds a value', [RESOLVED, { status: 'local', value: 1 }], ['content']],
    ['the content while a resource reloads with its value', [RESOLVED, { status: 'reloading', value: 2 }], ['content']],
    ['the content for an idle resource holding a value', [{ status: 'idle', value: [] }], ['content']],
    ['the @loading while a resource loads', [RESOLVED, { status: 'loading' }], ['loading']],
    ['the @loading while a resource reloads with no value', [{ status: 'reloading' }], ['loading']],
    ['the @error when a resource is in error, even while another one loads', [{ status: 'loading' }, { status: 'error', error: new Error('down') }], ['error']],
    ['nothing for an idle resource holding no value', [RESOLVED, { status: 'idle' }], []],
    ['nothing for a resource resolved to undefined', [{ status: 'resolved' }], []],
    ['the @loading rather than nothing', [{ status: 'idle' }, { status: 'loading' }], ['loading']]
  ])('renders %s', (_name, states, expected) => {
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf(states.map(fake), all()));
    expect(text(parent)).toEqual(expected);
  });

  it('follows its resources', async () => {
    const user = fake({ status: 'loading' });
    const posts = fake({ status: 'loading' });
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([user, posts], all()));
    expect(text(parent)).toEqual(['loading']);

    user.state.set(RESOLVED);
    await flush();
    expect(text(parent)).toEqual(['loading']);

    posts.state.set({ status: 'resolved', value: [] });
    await flush();
    expect(text(parent)).toEqual(['content']);

    posts.state.set({ status: 'error', value: [], error: new Error('down') });
    await flush();
    expect(text(parent)).toEqual(['error']);
  });

  it('keeps the nodes of its content while the next page of a resource with `keepValue` loads', async () => {
    const page = signal(1);
    const answers = new Array<(rows: string[]) => void>();
    const rows = resource(() => page(), () => new Promise<string[]>(resolve => answers.push(resolve)), { owner: null, keepValue: true });
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([rows], all()));
    expect(text(parent)).toEqual(['loading']);
    answers[0](['a']);
    await vi.waitFor(() => expect(text(parent)).toEqual(['content']));

    const content = parent.querySelector('span');
    page.set(2);
    await vi.waitFor(() => expect(rows.status()).toBe('reloading'));
    expect(parent.querySelector('span')).toBe(content);
    answers[1](['b']);
    await vi.waitFor(() => expect(rows()).toEqual(['b']));
    await flush();
    expect(parent.querySelector('span')).toBe(content);
    rows[Symbol.dispose]();
  });

  it('gets its block with the marker of an @await', () => {
    const blockOf = vi.spyOn(CREATE_NODES, 'block');
    const context = createRoot();
    const parent = document.createElement('div');

    _await(parent, context, null, awaitOf([fake(RESOLVED)], all(), { last: true, slot: 6 }));

    expect(blockOf).toHaveBeenCalledExactlyOnceWith(context, parent, null, 'await', _SSR_MARKERS.await, true, 6);
    blockOf.mockRestore();
  });

  it.each<[string, State, string]>([
    ['the content', RESOLVED, '0'],
    ['the @loading', { status: 'loading' }, '1'],
    ['the @error', { status: 'error', error: 1 }, '2'],
    ['no branch', { status: 'idle' }, '']
  ])('adopts the block of the server rendering %s', (_name, state, detail) => {
    const adopt = vi.fn((): NodeStrategy => CREATE_NODES);
    const claim: NodeStrategy = Object.assign(Object.create(CREATE_NODES) as NodeStrategy, { adopt });
    _await(document.createElement('div'), _scope(null, STRUCTURAL_LAYOUT, claim), null, awaitOf([fake(state)], [branch('content')]));
    expect(adopt).toHaveBeenCalledExactlyOnceWith(expect.anything(), expect.anything(), detail);
  });

  it('keeps the index of a branch it does not declare, rendering nothing for it', async () => {
    const user = fake({ status: 'loading' });
    const context = _scope(null, { size: HEADER + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER });
    const parent = document.createElement('div');
    const branches = [branch('content'), null, branch('error')] as const;
    _await(parent, context, null, awaitOf([user], branches));
    expect(text(parent)).toEqual([]);
    expect(context[HEADER + BRANCH]).toBe(1);

    user.state.set(RESOLVED);
    await flush();
    expect(text(parent)).toEqual(['content']);
    expect(context[HEADER + BRANCH]).toBe(0);
  });

  it('reports an error it has no @error for each time it starts showing one, never throwing it', async () => {
    vi.mocked(reportError).mockClear();
    const first = new Error('first');
    const user = fake({ status: 'error', error: first });
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([user], [branch('content'), branch('loading')]));
    expect(text(parent)).toEqual([]);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(first);

    // Another error while it shows one is not reported
    user.state.set({ status: 'error', error: new Error('again') });
    await flush();
    expect(reportError).toHaveBeenCalledOnce();

    user.state.set({ status: 'reloading' });
    await flush();
    expect(text(parent)).toEqual(['loading']);

    const second = new Error('second');
    user.state.set({ status: 'error', error: second });
    await flush();
    expect(text(parent)).toEqual([]);
    expect(reportError).toHaveBeenLastCalledWith(second);
    expect(reportError).toHaveBeenCalledTimes(2);
  });

  it('is not caught by an enclosing @try', () => {
    vi.mocked(reportError).mockClear();
    const parent = document.createElement('div');
    const error = new Error('down');
    const caught = vi.fn();
    _try(parent, createRoot(), null, {
      content: (node: HTMLElement, parentContext: _Context, anchor: Node | null) => {
        const context = _scope(parentContext, { size: HEADER + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER });
        _await(node, context, anchor as Comment | null, awaitOf([fake({ status: 'error', error })], [branch('content')]));
        return context;
      },
      catch: caught
    });

    expect(caught).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
  });

  it('gives the @error the error of the first resource in error, setting its variable when another one is selected', async () => {
    const renders = { count: 0 };
    const user = fake(RESOLVED);
    const posts = fake({ status: 'error', error: new Error('posts down') });
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([user, posts], [branch('content'), null, errorBranch(renders)]));
    expect(text(parent)).toEqual(['error: posts down']);

    // The first resource in error gives the error, the nodes kept
    user.state.set({ status: 'error', error: new Error('user down') });
    await flush();
    expect(text(parent)).toEqual(['error: user down']);

    // The same error refreshes nothing
    const span = parent.querySelector('span')!;
    span.textContent = 'untouched';
    posts.state.set({ status: 'error', error: new Error('posts down again') });
    await flush();
    expect(text(parent)).toEqual(['untouched']);
    expect(renders.count).toBe(1);
  });

  it('sets the variable of the @error when its render changes the error selected', () => {
    const renders = { count: 0 };
    const user = fake({ status: 'error', error: new Error('first') });
    const error = errorBranch(renders);
    const changing: AwaitBranch = {
      ...error,
      block: (...args) => {
        const context = error.block(...args);
        user.state.set({ status: 'error', error: new Error('second') });
        return context;
      }
    };
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([user], [branch('content'), null, changing]));
    expect(text(parent)).toEqual(['error: second']);
    expect(renders.count).toBe(1);
  });

  it('keeps nothing of an @error whose content destroys the component, selecting no other branch', async () => {
    const user = fake(RESOLVED);
    const context = createRoot();
    const error = errorBranch({ count: 0 });
    const destroying: AwaitBranch = {
      ...error,
      block: (...args) => {
        clear(context, false);
        const scope = error.block(...args);
        user.state.set(RESOLVED);
        return scope;
      }
    };
    const content = branch('content');
    const render = vi.spyOn(content, 'block');
    _await(document.createElement('div'), context, null, awaitOf([user], [content, null, destroying]));
    expect(render).toHaveBeenCalledOnce();

    user.state.set({ status: 'error', error: new Error('down') });
    await flush();

    expect(render).toHaveBeenCalledOnce();
    expect(context.slice(ELEMENT_LAYOUT.nodes).filter(Boolean)).toEqual([]);
  });

  it('leaves the variable of an @error reading no error alone', async () => {
    const user = fake({ status: 'error', error: new Error('first') });
    const parent = document.createElement('div');
    const error = branch('error');
    _await(parent, createRoot(), null, awaitOf([user], [branch('content'), null, error]));

    user.state.set({ status: 'error', error: new Error('second') });
    await flush();
    expect(text(parent)).toEqual(['error']);
    expect(error.block).toHaveBeenCalledOnce();
  });

  it('selects again when a branch it renders changes its resources', () => {
    const user = fake({ status: 'loading' });
    const loading = branch('loading', () => user.state.set(RESOLVED));
    const parent = document.createElement('div');
    _await(parent, createRoot(), null, awaitOf([user], [branch('content'), loading]));
    expect(text(parent)).toEqual(['content']);
  });

  it('follows the variables of the template its resources read', () => {
    const resources = [fake(RESOLVED), fake({ status: 'loading' })];
    const context = _scope(null, { size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER + 1, containers: HEADER + 1, variables: ['index'] });
    context[HEADER] = 0;
    const parent = document.createElement('div');
    _await(parent, context, null, { resources: [(scope: _Context) => resources[scope[HEADER] as number]], branches: all(), reads: [3] });
    expect(text(parent)).toEqual(['content']);

    update(context, HEADER, 1);
    refresh(context, [3]);
    expect(text(parent)).toEqual(['loading']);
  });

  it('throws once its branches keep selecting each other', () => {
    const user = fake({ status: 'loading' });
    const branches = [branch('content', () => user.state.set({ status: 'loading' })), branch('loading', () => user.state.set(RESOLVED))] as const;
    expect(() => _await(document.createElement('div'), createRoot(), null, awaitOf([user], branches)))
      .toThrow(`An @await rendered ${MAX_BLOCK_RENDERS} times in a row: the content of each branch changes the resources selecting another one`);
  });

  it('throws a short message in a build for production', () => {
    const user = fake({ status: 'loading' });
    const branches = [branch('content', () => user.state.set({ status: 'loading' })), branch('loading', () => user.state.set(RESOLVED))] as const;
    devMode.value = false;
    try {
      expect(() => _await(document.createElement('div'), createRoot(), null, awaitOf([user], branches))).toThrow(new Error('@await: endless renders'));
    } finally {
      devMode.value = true;
    }
  });
});

describe('_selectAwaited', () => {
  it.each<[string, State[], number | null]>([
    ['the content', [RESOLVED, { status: 'reloading', value: 1 }], 0],
    ['the @loading', [RESOLVED, { status: 'loading' }, { status: 'idle' }], 1],
    ['the @error', [{ status: 'loading' }, { status: 'error', error: 1 }], 2],
    ['no branch', [RESOLVED, { status: 'idle' }], null],
    ['the content for no resource', [], 0]
  ])('selects %s', (_name, states, expected) => {
    expect(_selectAwaited(states.map(fake))).toBe(expected);
  });
});
