// @vitest-environment happy-dom
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { CLEANUP, CONTAINER_SLOTS, HEADER, LAYOUT, MAX_BLOCK_RENDERS, PARENT } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { LetBinding } from '../../types/let-binding.type';
import type { RenderTemplateConfig } from '../../types/render-template-config.type';
import type { RenderTemplateRefConfig } from '../../types/render-template-ref-config.type';
import type { _ScopeLayout } from '../../types/scope-layout.type';
import type { _Template } from '../../types/template.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

const { _read, _scope, addCleanup, forEachChild, clear, mountNode, refresh, resumeScope, suspendScope, update } = await import('../context/context.util');
const { CREATE_NODES } = await import('../create-nodes/create-nodes.util');
const { _parameter, _renderTemplate, _renderTemplateRef, _runRenderRef, _templateRef } = await import('./template.util');
const { _for } = await import('../for/for.util');
const { _runLet } = await import('../let/let.util');
const { _bindEffect } = await import('../../signals/binding/binding');
const { effect, signal } = await import('@xaendar/reactivity');

/**
 * The nodes a context tracks, in the order of their slots.
 */
const nodesOf = (context: _Context): Node[] => context.slice(context[LAYOUT].nodes).filter(Boolean) as Node[];

/**
 * The scopes a scope holds: the ones of its containers, then the ones its cleanups hold, as the branch of a conditional
 * binding or the scope of a component created in code.
 */
function childrenOf(context: _Context): _Context[] {
  const children = new Array<_Context>();
  forEachChild(context, (child, list) => list.push(child), children);
  const cleanup = context[CLEANUP];
  const cleanups = Array.isArray(cleanup) ? cleanup : cleanup ? [cleanup] : [];
  for (let i = 0; i < cleanups.length; i++) {
    const item = cleanups[i];
    if (typeof item !== 'function' && 'scope' in item) {
      children.push(item.scope as _Context);
    }
  }

  return children;
}

/**
 * The layout of a scope declaring the variables named.
 */
const layoutOf = (...variables: string[]): _ScopeLayout => ({ size: HEADER + variables.length, nodes: HEADER + variables.length, variables });

/**
 * The layout of a scope holding no variable, and the containers of two blocks.
 */
const HOLDER: _ScopeLayout = { size: HEADER + 2, nodes: HEADER, containers: HEADER };

/**
 * The layout of the content of the template `row`: its parameters `label` and `count`, then its `<span>`.
 */
const ROW_LAYOUT: _ScopeLayout = { size: HEADER + 3, nodes: HEADER + 2, variables: ['label', 'count'] };

/**
 * The identifiers of the parameters of the template `row`.
 */
const LABEL = 10;
const COUNT = 11;

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/**
 * Creates the scope of a row reading `item`, a child of the scope declaring the template.
 */
function createRow(declarationContext: _Context, item: unknown): _Context {
  const row = _scope(declarationContext, { ...layoutOf('item'), size: HEADER + 2, containers: HEADER + 1 });
  row[HEADER] = item;
  return row;
}

/**
 * Creates the template `row`, declaring the parameters `label` and `count` in the first slots of the context of an
 * instance, which renders a `<span>` whose text reads them through a binding, as the generated code does.
 */
function createTemplate() {
  const instances = new Array<_Context>();
  const texts = new Array<string>();
  const render = vi.fn((parentNode: Element, parentContext: _Context, referenceNode: Node | null, params: readonly unknown[]) => {
    const context = _scope(parentContext, ROW_LAYOUT);
    context[HEADER] = params[0];
    context[HEADER + 1] = params[1];
    instances.push(context);
    const span = document.createElement('span');
    mountNode(span, parentNode, context, referenceNode, HEADER + 2);
    _bindEffect(context, (scope: _Context) => {
      span.textContent = `${String(scope[HEADER])} ${String(scope[HEADER + 1])}`;
      texts.push(span.textContent);
    }, context, undefined, undefined, [LABEL, COUNT]);
    return context;
  });

  const template: _Template = { render, parameters: [LABEL, COUNT] };
  return { render, instances, template, texts };
}

/**
 * Creates the template `titled(label = <default>, count)`, as the generated code writes it: the binding of the default
 * value of `label`, the first one of its content, then a `<span>` whose text reads both parameters.
 */
function createDefaultedTemplate(value: (scope: _Context) => string) {
  const site: LetBinding = { value: vi.fn(value), variable: HEADER, id: LABEL, update: _runLet, effect: 0 };
  const layout: _ScopeLayout = { size: HEADER + 4, nodes: HEADER + 2, bindings: HEADER + 3, sites: [site], variables: ['label', 'count'] };
  const instances = new Array<_Context>();
  const render = (parentNode: Element, parentContext: _Context, referenceNode: Node | null, params: readonly unknown[]) => {
    const context = _scope(parentContext, layout);
    instances.push(context);
    _parameter(context, params, site);
    context[HEADER + 1] = params[1];
    const span = document.createElement('span');
    mountNode(span, parentNode, context, referenceNode, HEADER + 2);
    _bindEffect(context, (scope: _Context) => {
      span.textContent = `${String(scope[HEADER])} ${String(scope[HEADER + 1])}`;
    }, context, undefined, undefined, [LABEL, COUNT]);
    return context;
  };

  const template: _Template = { render, parameters: [LABEL, COUNT] };
  return { template, instances, value: site.value };
}

describe('_parameter', () => {
  it('writes the value of the argument when the @render passes it, null included, in the slot of the parameter', () => {
    const context = _scope(null, { size: HEADER + 4, nodes: HEADER + 2, bindings: HEADER + 2, variables: ['first', 'second'] });
    _parameter(context, ['a', null], { variable: HEADER, id: 0, value: () => 'default', effect: 0 });
    _parameter(context, ['a', null], { variable: HEADER + 1, id: 1, value: () => 'default', effect: 1 });

    expect(context[HEADER]).toBe('a');
    expect(context[HEADER + 1]).toBeNull();
  });

  it('declares the default value when the @render passes undefined, as a JavaScript function takes it', () => {
    const context = _scope(null, layoutOf('item', 'label'));
    _parameter(context, [undefined, undefined], { variable: HEADER, id: 0, value: () => 'item' });
    _parameter(context, [undefined, undefined], { variable: HEADER + 1, id: 1, value: () => 'label' });

    expect(context.slice(HEADER)).toEqual(['item', 'label']);
  });

  it('declares the default value when the @render leaves the argument out, computed again when a parameter it reads changes', () => {
    const context = _scope(null, layoutOf('item', 'label'));
    context[HEADER] = 'a';
    _parameter(context, ['a'], { variable: HEADER + 1, id: 1, value: scope => `${String(scope[HEADER])}!`, reads: [0] });
    expect(context[HEADER + 1]).toBe('a!');

    update(context, HEADER, 'b');
    refresh(context, [0]);

    expect(context[HEADER + 1]).toBe('b!');
  });

  it('computes the default value again when a signal it reads changes', async () => {
    const suffix = signal('!');
    const context = _scope(null, layoutOf('label'));
    _parameter(context, [], { variable: HEADER, id: 0, value: () => `a${suffix()}` });

    suffix.set('?');
    await flush();

    expect(context[HEADER]).toBe('a?');
  });
});

describe('_renderTemplate', () => {
  it('renders an instance before the reference node, in the context of the scope declaring the template, owned by the rendering one', () => {
    const declarationContext = _scope(null, HOLDER);
    const renderingContext = _scope(declarationContext, HOLDER);
    const { render, template } = createTemplate();
    const parent = document.createElement('div');
    const anchor = document.createComment('anchor');
    parent.append(anchor);

    _renderTemplate(parent, renderingContext, anchor, { template, depth: 1, args: () => ['a', 1] });

    expect(parent.innerHTML).toBe('<span>a 1</span><!--anchor-->');
    expect(render).toHaveBeenCalledWith(parent, declarationContext, anchor, ['a', 1], CREATE_NODES);
    const [instance] = childrenOf(renderingContext);
    clear(renderingContext);
    expect(nodesOf(instance)).toEqual([]);
    expect(parent.innerHTML).toBe('<!--anchor-->');
  });

  it('renders the row of a @for before the first node of the next one, an element or a text', async () => {
    const render = (parentNode: Element, parentContext: _Context, referenceNode: Node | null, [label]: readonly unknown[]) => {
      const context = _scope(parentContext, ROW_LAYOUT);
      const node = label === 'b' ? document.createTextNode('b') : document.createElement('i');
      node.textContent = String(label);
      mountNode(node, parentNode, context, referenceNode, HEADER + 2);
      return context;
    };
    const items = signal(['b', 'd']);
    const list = document.createElement('ul');
    const context = _scope(null, { size: HEADER + 4, nodes: HEADER, containers: HEADER + 1 });
    _for(list, context, null, {
      items: () => items(),
      track: (_scope, item) => item as string,
      block: (parentNode, parentContext, values, index, referenceNode) => {
        const row = _scope(parentContext, HOLDER);
        _renderTemplate(parentNode, row, referenceNode, { template: { render, parameters: [LABEL] }, depth: 1, args: () => [values[index]] });
        return row;
      },
      slot: HEADER
    });

    items.set(['a', 'b', 'c', 'd', 'e']);
    await flush();

    expect(list.innerHTML).toBe('<i>a</i>b<i>c</i><i>d</i><i>e</i><!--for-->');
  });

  it('holds no node of the next row once the instance is rendered', () => {
    const { template } = createTemplate();
    const parent = document.createElement('ul');
    const next = parent.appendChild(document.createElement('li'));
    const context = _scope(null, HOLDER);

    _renderTemplate(parent, context, next, { template, args: () => ['a', 1] });

    expect(parent.innerHTML).toBe('<span>a 1</span><li></li>');
    expect(context).not.toContain(next);
  });

  it('passes over the separator the server wrote before the instance, once', () => {
    const { template } = createTemplate();
    const separator = vi.spyOn(CREATE_NODES, 'separator');

    _renderTemplate(document.createElement('div'), _scope(null, HOLDER), null, { template, args: () => ['a', 1], separated: true });

    expect(separator).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLDivElement), true);
    separator.mockRestore();
  });

  it('updates the parameters of the instance when an argument reading a signal changes, instead of rendering it again', async () => {
    const label = signal('a');
    const { render, template, texts } = createTemplate();
    const parent = document.createElement('div');

    _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [label(), 1] });

    label.set('b');
    await flush();

    expect(render).toHaveBeenCalledOnce();
    expect(texts).toEqual(['a 1', 'b 1']);
    expect(parent.innerHTML).toBe('<span>b 1</span>');
  });

  it('leaves out the arguments past the parameters of the template, as the first render does, keeping the nodes of the instance', async () => {
    const label = signal('a');
    const index = signal(0);
    const span = document.createElement('span');
    const render = vi.fn((parentNode: Element, parentContext: _Context, referenceNode: Node | null, params: readonly unknown[]) => {
      const context = _scope(parentContext, { size: HEADER + 2, nodes: HEADER + 1, variables: ['label'] });
      context[HEADER] = params[0];
      mountNode(span, parentNode, context, referenceNode, HEADER + 1);
      _bindEffect(context, (scope: _Context) => {
        span.textContent = String(scope[HEADER]);
      }, context, undefined, undefined, [LABEL]);
      return context;
    });
    const holder = _scope(null, HOLDER);
    const parent = document.createElement('div');

    _renderTemplate(parent, holder, null, { template: { render, parameters: [LABEL] }, args: () => [label(), index()] });
    label.set('b');
    index.set(1);
    await flush();

    expect(parent.innerHTML).toBe('<span>b</span>');
    expect(childrenOf(holder)[0][HEADER + 1]).toBe(span);
    clear(holder);
    expect(parent.innerHTML).toBe('');
  });

  it('updates the parameters of the instance when its scope is refreshed with a variable an argument reads', () => {
    const declarationContext = _scope(null, HOLDER);
    const rowContext = createRow(declarationContext, { name: 'a', count: 1 });
    const { render, template } = createTemplate();
    const parent = document.createElement('div');

    _renderTemplate(parent, rowContext, null, { template, depth: 1, args: scope => [(scope[HEADER] as { name: string }).name, (scope[HEADER] as { count: number }).count], reads: [0] });
    update(rowContext, HEADER, { name: 'b', count: 1 });
    refresh(rowContext, [0]);

    expect(render).toHaveBeenCalledOnce();
    expect(parent.innerHTML).toBe('<span>b 1</span>');
  });

  it('refreshes the instance once with the identifiers of every parameter whose argument changed', async () => {
    const label = signal('a');
    const count = signal(1);
    const { template, texts } = createTemplate();
    const parent = document.createElement('div');

    _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [label(), count()] });

    label.set('b');
    count.set(2);
    await flush();

    expect(texts).toEqual(['a 1', 'b 2']);
    expect(parent.innerHTML).toBe('<span>b 2</span>');
  });

  it('does not refresh the instance when the arguments computed again keep their values', () => {
    const declarationContext = _scope(null, HOLDER);
    const rowContext = createRow(declarationContext, { name: 'a' });
    const { template, texts } = createTemplate();

    _renderTemplate(document.createElement('div'), rowContext, null, { template, depth: 1, args: scope => [(scope[HEADER] as { name: string }).name], reads: [0] });
    update(rowContext, HEADER, { name: 'a' });
    refresh(rowContext, [0]);

    expect(texts).toEqual(['a undefined']);
  });

  it('does not make the signals read while rendering the instance dependencies of the code rendering it', async () => {
    const label = signal('a');
    const { template } = createTemplate();
    const renders = vi.fn();
    const stop = effect(() => {
      renders();
      _renderTemplate(document.createElement('div'), _scope(null, HOLDER), null, { template, args: () => ['x', label()] });
    });

    label.set('b');
    await flush();
    stop();
    expect(renders).toHaveBeenCalledTimes(1);
  });

  it('renders the instances of a @render passing no argument with the same frozen empty array', () => {
    const declarationContext = _scope(null, HOLDER);
    const { render, template } = createTemplate();
    // Two @render of the same scope, each holding its instance in its own container
    _renderTemplate(document.createElement('div'), declarationContext, null, { template });
    _renderTemplate(document.createElement('div'), declarationContext, null, { template, container: 1 });

    const [firstValues, secondValues] = render.mock.calls.map(call => call[3]);
    expect(firstValues).toEqual([]);
    expect(Object.isFrozen(firstValues)).toBe(true);
    expect(secondValues).toBe(firstValues);
  });

  it('renders the instance far from the declaration as a child of the scope declaring the template, whose variables its content reads, not the ones of the scopes between them named alike', () => {
    const declarationContext = _scope(null, layoutOf('title'));
    declarationContext[HEADER] = 'declared';
    const { template } = createTemplate();
    const middleContext = _scope(declarationContext, layoutOf('title'));
    middleContext[HEADER] = 'shadowed';
    const renderingContext = _scope(_scope(middleContext, HOLDER), HOLDER);
    const parent = document.createElement('div');

    _renderTemplate(parent, renderingContext, null, { template, depth: 3, args: () => ['a', 1] });

    const [instance] = childrenOf(renderingContext);
    expect(_read(instance, 1, HEADER)).toBe('declared');
    expect(parent.innerHTML).toBe('<span>a 1</span>');
  });

  it('calls the arguments with the component of the context as this and the context', () => {
    const component = { label: 'a' };
    const declarationContext = _scope(null, HOLDER, undefined, component);
    const { template } = createTemplate();
    const args = vi.fn(function (this: typeof component, _context: _Context) {
      return [this.label, 1];
    });
    const parent = document.createElement('div');

    _renderTemplate(parent, declarationContext, null, { template, args });

    expect(parent.innerHTML).toBe('<span>a 1</span>');
    expect(args.mock.contexts[0]).toBe(component);
    expect(args.mock.calls[0][0]).toBe(declarationContext);
  });

  it('shares the same config and the same arguments between two instances of the @render, each reading its own context, without writing into the config', () => {
    const declarationContext = _scope(null, HOLDER);
    const { render, template } = createTemplate();
    const args = vi.fn((scope: _Context) => [scope[HEADER], 1]);
    const config: RenderTemplateConfig = Object.freeze({ template, depth: 1, args, separated: false, reads: Object.freeze([0]) });
    const first = createRow(declarationContext, 'a');
    const second = createRow(declarationContext, 'b');
    const firstParent = document.createElement('div');
    const secondParent = document.createElement('div');

    _renderTemplate(firstParent, first, null, config);
    _renderTemplate(secondParent, second, null, config);
    update(second, HEADER, 'c');
    refresh(second, [0]);

    const scopes = new Map([[first, 'first'], [second, 'second']]);
    expect(firstParent.innerHTML).toBe('<span>a 1</span>');
    expect(secondParent.innerHTML).toBe('<span>c 1</span>');
    expect(args.mock.calls.map(call => scopes.get(call[0]))).toEqual(['first', 'second', 'second']);
    expect(render).toHaveBeenCalledTimes(2);
    expect(render.mock.calls.map(call => call[1] === declarationContext)).toEqual([true, true]);
  });
});

describe('a @render whose content writes what it reads', () => {
  /**
   * Creates a template writing its parameter into an `<i>`, and calling `write` with it at each render and refresh, as an
   * `onInit` or the input of a component does.
   */
  const writing = (write: (label: unknown) => void): _Template => ({
    render: (parentNode, parentContext, referenceNode, [label]) => {
      const context = _scope(parentContext, ROW_LAYOUT);
      context[HEADER] = label;
      const node = document.createElement('i');
      mountNode(node, parentNode, context, referenceNode, HEADER + 2);
      _bindEffect(context, () => {
        node.textContent = String(context[HEADER]);
        write(context[HEADER]);
      }, undefined, undefined, undefined, [LABEL]);
      return context;
    },
    parameters: [LABEL]
  });

  /**
   * Renders a template through each kind of `@render`, with the argument given.
   */
  const kinds: Array<[string, (parent: HTMLElement, template: _Template, arg: () => unknown) => void]> = [
    ['calling it by name', (parent, template, arg) => _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [arg()] })],
    ['of an expression', (parent, template, arg) => {
      const scope = _scope(null, HOLDER);
      _renderTemplateRef(parent, scope, null, { ref: () => _templateRef(scope, 0, template), args: () => [arg()], last: true });
    }]
  ];

  it.each(kinds)('gives the instance the arguments its render, or its refresh, changed: a @render %s', async (_case, render) => {
    const count = signal(0);
    const parent = document.createElement('div');
    render(parent, writing(label => label === 0 ? count.set(1) : label === 5 && count.set(6)), () => count());
    expect(parent.innerHTML).toBe('<i>1</i>');

    count.set(5);
    await flush();
    expect(parent.innerHTML).toBe('<i>6</i>');

    count.set(7);
    await flush();
    expect(parent.innerHTML).toBe('<i>7</i>');
  });

  it.each(kinds)('gives the instance once an argument built at each read: a @render %s', async (_case, render) => {
    const count = signal(0);
    const given = vi.fn();
    render(document.createElement('div'), writing(given), () => ({ count: count() }));
    expect(given.mock.calls).toEqual([[{ count: 0 }]]);

    count.set(1);
    await flush();
    expect(given.mock.calls).toEqual([[{ count: 0 }], [{ count: 1 }]]);
  });

  it.each(kinds)('takes an argument differing at each read, as the time, for a change only when a signal it reads changed: a @render %s', async (_case, render) => {
    let time = 0;
    const count = signal(0);
    const given = vi.fn();
    render(document.createElement('div'), writing(given), () => `${count()} at ${++time}`);
    await flush();
    expect(given.mock.calls).toEqual([['0 at 1']]);

    count.set(1);
    await flush();
    expect(given.mock.calls).toEqual([['0 at 1'], ['1 at 2']]);
  });

  it.each(kinds)('throws once the content keeps changing the arguments, with a short message in a build for production: a @render %s', (_case, render) => {
    const count = signal(0);
    expect(() => render(document.createElement('div'), writing(label => count.set(Number(label) + 1)), () => count()))
      .toThrow(`A @render rendered ${MAX_BLOCK_RENDERS} times in a row: its content keeps changing its template or its arguments`);

    devMode.value = false;
    try {
      expect(() => render(document.createElement('div'), writing(label => count.set(Number(label) + 1)), () => count())).toThrow(new Error('@render: endless renders'));
    } finally {
      devMode.value = true;
    }
  });

  it('renders the template its content chooses, with its own arguments', async () => {
    const scope = _scope(null, HOLDER);
    const shown = signal('a');
    const templates: Record<string, _Template> = { a: writing(() => shown.set('b')), b: writing(() => undefined) };
    const parent = document.createElement('div');
    _renderTemplateRef(parent, _scope(null, HOLDER), null, { ref: () => _templateRef(scope, 0, templates[shown()]), args: () => [shown()], last: true });
    expect(parent.innerHTML).toBe('<i>b</i>');

    shown.set('a');
    await flush();
    expect(parent.innerHTML).toBe('<i>b</i>');
  });
});

describe('_renderTemplate with arguments no signal changes', () => {
  it('computes them again with the variables of the template they read, looking for no signal', () => {
    const { template } = createTemplate();
    const context = _scope(null, { size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER + 1, containers: HEADER + 1, variables: ['item'] });
    context[HEADER] = 'a';
    const parent = document.createElement('div');
    const settled = vi.spyOn(Signal.subtle, 'introspectSources');
    onTestFinished(() => settled.mockRestore());

    _renderTemplate(parent, context, null, { template, args: scope => [scope[HEADER], 1], plain: true, reads: [0] });
    expect(parent.textContent).toBe('a 1');

    update(context, HEADER, 'b');
    refresh(context, [0]);

    expect(parent.textContent).toBe('b 1');
    expect(settled).not.toHaveBeenCalled();
  });
});

describe('_renderTemplate of a template with a default value', () => {
  it('gives the parameter its default value while the argument is undefined, computed again with the signals it reads, and stops it once the argument gives a value', async () => {
    const label = signal<string | undefined>('a');
    const suffix = signal('!');
    const { template } = createDefaultedTemplate(() => `default${suffix()}`);
    const parent = document.createElement('div');
    _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [label(), 1] });
    expect(parent.textContent).toBe('a 1');

    label.set(undefined);
    await flush();
    expect(parent.textContent).toBe('default! 1');

    suffix.set('?');
    await flush();
    expect(parent.textContent).toBe('default? 1');

    label.set('b');
    await flush();
    suffix.set('.');
    await flush();
    expect(parent.textContent).toBe('b 1');

    label.set(undefined);
    await flush();
    expect(parent.textContent).toBe('default. 1');
  });

  it('stops at a default value destroying the component, following no signal it read and computing no other one', async () => {
    const label = signal<string | undefined>('a');
    const suffix = signal('!');
    const rendering = _scope(null, HOLDER);
    const destroying = vi.fn(() => {
      clear(rendering, false);
      return suffix();
    });
    const next = vi.fn(() => 'next');
    const sites: LetBinding[] = [destroying, next].map((value, i) => ({ value, variable: HEADER + i, id: i, update: _runLet, effect: i }));
    const template: _Template = { parameters: [0, 1], render: (_parentNode, parentContext, _referenceNode, params) => {
      const context = _scope(parentContext, { size: HEADER + 4, nodes: HEADER + 2, bindings: HEADER + 2, sites, variables: ['label', 'count'] });
      sites.forEach(site => _parameter(context, params, site));
      return context;
    } };
    _renderTemplate(document.createElement('div'), rendering, null, { template, args: () => [label(), label()] });

    label.set(undefined);
    await flush();
    suffix.set('?');
    await flush();

    expect(destroying).toHaveBeenCalledOnce();
    expect(next).not.toHaveBeenCalled();
  });

  it('takes the value of the argument when the unwatched callback of a signal its default value read throws, reporting the error', async () => {
    const label = signal<string | undefined>(undefined);
    const suffix = signal('!', { unwatched: () => { throw new Error('closing'); } });
    const { template } = createDefaultedTemplate(() => `default${suffix()}`);
    const parent = document.createElement('div');
    _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [label(), 1] });
    const schedule = queueMicrotask;
    const errors = new Array<unknown>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => schedule(() => {
      try {
        task();
      } catch (error) {
        errors.push(error);
      }
    }));

    label.set('b');
    await flush();
    await flush();
    queue.mockRestore();

    expect(parent.textContent).toBe('b 1');
    expect(errors).toEqual([new Error('closing')]);
  });

  it('keeps the default value running while the argument stays undefined, an argument after it changing', async () => {
    const count = signal(1);
    const { template, value } = createDefaultedTemplate(() => 'default');
    const parent = document.createElement('div');
    _renderTemplate(parent, _scope(null, HOLDER), null, { template, args: () => [undefined, count()] });

    count.set(2);
    await flush();

    expect(parent.textContent).toBe('default 2');
    expect(value).toHaveBeenCalledOnce();
  });

  it('computes again the default value reading a parameter before it while it runs, never once the argument gives a value', () => {
    const site: LetBinding = { value: scope => `count ${String(scope[HEADER])}`, variable: HEADER + 1, id: LABEL, reads: [COUNT], update: _runLet, effect: 0 };
    const layout: _ScopeLayout = { size: HEADER + 3, nodes: HEADER + 2, bindings: HEADER + 2, sites: [site], variables: ['count', 'label'] };
    const render = (_parentNode: Element, parentContext: _Context, _referenceNode: Node | null, params: readonly unknown[]) => {
      const context = _scope(parentContext, layout);
      context[HEADER] = params[0];
      _parameter(context, params, site);
      return context;
    };
    const rowContext = createRow(_scope(null, HOLDER), { count: 1 });
    _renderTemplate(document.createElement('div'), rowContext, null, { template: { render, parameters: [COUNT, LABEL] }, depth: 1, args: scope => [(scope[HEADER] as { count: number }).count, (scope[HEADER] as { label?: string }).label], reads: [0] });
    const instance = childrenOf(rowContext)[0];
    expect(instance[HEADER + 1]).toBe('count 1');

    update(rowContext, HEADER, { count: 2 });
    refresh(rowContext, [0]);
    expect(instance[HEADER + 1]).toBe('count 2');

    update(rowContext, HEADER, { count: 3, label: 'a' });
    refresh(rowContext, [0]);
    expect(instance[HEADER + 1]).toBe('a');

    refresh(instance, [COUNT]);
    expect(instance[HEADER + 1]).toBe('a');
  });

  it('writes and refreshes the parameters before a default value throwing, then throws its error', () => {
    const errors = new Array<unknown>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    });
    let broken = false;
    const site: LetBinding = {
      value: () => {
        if (broken) {
          throw new Error('broken');
        }

        return 'default';
      },
      variable: HEADER + 1,
      id: LABEL,
      update: _runLet,
      effect: 0
    };
    const layout: _ScopeLayout = { size: HEADER + 4, nodes: HEADER + 2, bindings: HEADER + 3, sites: [site], variables: ['count', 'label'] };
    const render = (parentNode: Element, parentContext: _Context, referenceNode: Node | null, params: readonly unknown[]) => {
      const context = _scope(parentContext, layout);
      context[HEADER] = params[0];
      _parameter(context, params, site);
      const span = document.createElement('span');
      mountNode(span, parentNode, context, referenceNode, HEADER + 2);
      _bindEffect(context, (scope: _Context) => {
        span.textContent = `${String(scope[HEADER])} ${String(scope[HEADER + 1])}`;
      }, context, undefined, undefined, [COUNT, LABEL]);
      return context;
    };
    const rowContext = createRow(_scope(null, HOLDER), { count: 1, label: 'a' });
    const parent = document.createElement('div');
    _renderTemplate(parent, rowContext, null, { template: { render, parameters: [COUNT, LABEL] }, depth: 1, args: scope => [(scope[HEADER] as { count: number }).count, (scope[HEADER] as { label?: string }).label], reads: [0] });

    broken = true;
    update(rowContext, HEADER, { count: 2 });
    refresh(rowContext, [0]);
    expect(errors).toEqual([new Error('broken')]);
    expect(parent.textContent).toBe('2 a');

    update(rowContext, HEADER, { count: 2, label: 'b' });
    refresh(rowContext, [0]);
    queue.mockRestore();
    expect(parent.textContent).toBe('2 b');
  });

  it('keeps the value of the parameter when its default value throws, and computes it at the next undefined argument', () => {
    const errors = new Array<unknown>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    });
    let broken = true;
    const declarationContext = _scope(null, HOLDER);
    const rowContext = createRow(declarationContext, 'a');
    const { template, instances } = createDefaultedTemplate(() => {
      if (broken) {
        throw new Error('broken');
      }

      return 'default';
    });
    const parent = document.createElement('div');
    _renderTemplate(parent, rowContext, null, { template, depth: 1, args: scope => [scope[HEADER], 1], reads: [0] });

    update(rowContext, HEADER, undefined);
    refresh(rowContext, [0]);
    queue.mockRestore();
    expect(errors).toEqual([new Error('broken')]);
    expect(instances[0][HEADER]).toBe('a');
    expect(parent.textContent).toBe('a 1');

    broken = false;
    update(rowContext, HEADER, 'b');
    refresh(rowContext, [0]);
    update(rowContext, HEADER, undefined);
    refresh(rowContext, [0]);
    expect(parent.textContent).toBe('default 1');
  });
});

describe('_templateRef', () => {
  it('gives the template and the scope declaring it, depth scopes up, the same value each time it is read there', () => {
    const declarationContext = _scope(null, HOLDER);
    const reading = _scope(_scope(declarationContext, HOLDER), HOLDER);
    const { template } = createTemplate();
    const other = createTemplate().template;

    const bound = _templateRef(reading, 2, template);

    expect(bound).toEqual({ template, context: declarationContext });
    expect(Object.isFrozen(bound)).toBe(true);
    expect(_templateRef(declarationContext, 0, template)).toBe(bound);
    const second = _templateRef(declarationContext, 0, other);
    expect(second).toEqual({ template: other, context: declarationContext });
    expect(_templateRef(declarationContext, 0, other)).toBe(second);
    expect(_templateRef(declarationContext, 0, template)).toBe(bound);
    expect(_templateRef(_scope(null, HOLDER), 0, template)).not.toBe(bound);
  });
});

describe('_renderTemplateRef', () => {
  it('renders the template the expression gives, in the scope declaring it, owned by the rendering context', () => {
    const declarationContext = _scope(null, HOLDER, undefined, { name: 'declaring' });
    const renderingContext = _scope(null, HOLDER, undefined, { name: 'rendering' });
    const { render, template } = createTemplate();
    const bound = _templateRef(declarationContext, 0, template);
    const ref = vi.fn(() => bound);
    const parent = document.createElement('div');

    _renderTemplateRef(parent, renderingContext, null, { ref, args: () => ['a', 1], last: true });

    expect(parent.innerHTML).toBe('<span>a 1</span>');
    expect(ref.mock.contexts[0]).toEqual({ name: 'rendering' });
    expect(render).toHaveBeenCalledWith(parent, declarationContext, null, ['a', 1], CREATE_NODES);
    clear(renderingContext);
    expect(parent.innerHTML).toBe('');
  });

  it('renders nothing while the expression gives no template', async () => {
    const shown = signal<unknown>(null);
    const { template } = createTemplate();
    const bound = _templateRef(_scope(null, HOLDER), 0, template);
    const parent = document.createElement('div');

    _renderTemplateRef(parent, _scope(null, HOLDER), null, { ref: () => shown() as never, args: () => ['a', 1], last: true });
    expect(parent.innerHTML).toBe('');

    shown.set(undefined);
    await flush();
    expect(parent.innerHTML).toBe('');

    shown.set(bound);
    await flush();
    expect(parent.innerHTML).toBe('<span>a 1</span>');
  });

  it('clears an instance whose render throws halfway, its nodes and its effects, and renders the next template given', async () => {
    const errors = new Array<unknown>();
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    });
    const tick = signal(0);
    let runs = 0;
    const broken: _Template = {
      render: (parentNode: Element, parentContext: _Context, referenceNode: Node | null) => {
        const context = _scope(parentContext, { size: HEADER + 1, nodes: HEADER });
        mountNode(document.createElement('i'), parentNode, context, referenceNode, HEADER);
        _bindEffect(context, () => {
          tick();
          runs++;
        }, context);
        throw new Error('broken');
      },
      parameters: []
    };
    const { template } = createTemplate();
    const declarationContext = _scope(null, HOLDER);
    const rowContext = createRow(declarationContext, 'ok');
    const refs: Record<string, unknown> = { ok: _templateRef(declarationContext, 0, template), broken: _templateRef(declarationContext, 0, broken), none: null };
    const parent = document.createElement('div');
    _renderTemplateRef(parent, rowContext, null, { ref: scope => refs[scope[HEADER] as string] as never, args: () => ['a', 1], reads: [0], last: true });

    update(rowContext, HEADER, 'broken');
    refresh(rowContext, [0]);
    queue.mockRestore();
    expect(errors).toEqual([new Error('broken')]);
    expect(parent.innerHTML).toBe('');
    tick.set(1);
    await flush();
    expect(runs).toBe(1);

    update(rowContext, HEADER, 'none');
    refresh(rowContext, [0]);
    update(rowContext, HEADER, 'ok');
    refresh(rowContext, [0]);
    expect(parent.innerHTML).toBe('<span>a 1</span>');
  });

  it('renders again a template whose render threw, at the next change of what the @render reads', () => {
    const declarationContext = _scope(null, HOLDER);
    const { render, template } = createTemplate();
    const rowContext = createRow(declarationContext, null);
    const parent = document.createElement('div');
    _renderTemplateRef(parent, rowContext, null, { ref: scope => scope[HEADER] ? _templateRef(declarationContext, 0, template) : null, args: scope => [scope[HEADER], 1], reads: [0], last: true });
    render.mockImplementationOnce(() => {
      throw new Error('broken');
    });
    // The error of the refresh is reported in a microtask
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(() => undefined);
    update(rowContext, HEADER, 'a');
    refresh(rowContext, [0]);
    expect(queue).toHaveBeenCalledOnce();
    queue.mockRestore();
    expect(parent.innerHTML).toBe('');

    update(rowContext, HEADER, 'b');
    refresh(rowContext, [0]);
    expect(parent.innerHTML).toBe('<span>b 1</span>');
  });

  it('clears an instance whose first render throws halfway, then throws its error', () => {
    const render = (parentNode: Element, parentContext: _Context, referenceNode: Node | null) => {
      const context = _scope(parentContext, { size: HEADER + 1, nodes: HEADER });
      mountNode(document.createElement('i'), parentNode, context, referenceNode, HEADER);
      throw new Error('broken');
    };
    const holder = _scope(null, HOLDER);
    const parent = document.createElement('div');

    expect(() => _renderTemplateRef(parent, holder, null, { ref: () => _templateRef(holder, 0, { render, parameters: [] }) as never, last: true })).toThrow('broken');
    expect(parent.innerHTML).toBe('');
    expect(childrenOf(holder)).toEqual([]);
  });

  it('renders another template in its place, before what follows the @render: another node, or the next row of a @for, itself inserted before', async () => {
    const declarationContext = _scope(null, HOLDER);
    const element = (tag: string): _Template => ({
      render: (parentNode, parentContext, referenceNode, [label]) => {
        const context = _scope(parentContext, ROW_LAYOUT);
        const node = document.createElement(tag);
        node.textContent = String(label);
        mountNode(node, parentNode, context, referenceNode, HEADER + 2);
        return context;
      },
      parameters: [LABEL]
    });
    const [plain, bold] = [_templateRef(declarationContext, 0, element('i')), _templateRef(declarationContext, 0, element('b'))];
    const shown = signal<typeof plain | null>(null);
    const items = signal(['b', 'd']);
    const list = document.createElement('div');
    _renderTemplateRef(list, _scope(null, HOLDER), null, { ref: () => shown(), args: () => ['head'] });
    _for(list, _scope(null, { size: HEADER + 4, nodes: HEADER, containers: HEADER + 1 }), null, {
      items: () => items(),
      track: (_scope, item) => item as string,
      block: (parentNode, parentContext, values, index, referenceNode) => {
        const row = _scope(parentContext, { size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER + 1 });
        _renderTemplateRef(parentNode, row, referenceNode as Comment | null, { ref: () => shown(), args: () => [values[index]], slot: HEADER });
        return row;
      },
      slot: HEADER
    });
    expect(list.innerHTML).toBe('<!--render--><!--render--><!--render--><!--for-->');

    shown.set(plain);
    await flush();
    items.set(['d', 'c', 'b']);
    await flush();
    shown.set(bold);
    await flush();

    expect(list.innerHTML).toBe('<b>head</b><!--render--><b>d</b><!--render--><b>c</b><!--render--><b>b</b><!--render--><!--for-->');
  });

  it('refreshes an instance another scope renders with the scope declaring the template, until the instance is cleared', () => {
    // The template reads `item`, a variable of the scope declaring it (identifier 0), as a content template reads the
    // item of the @for around its declaration
    const declarationContext = _scope(null, layoutOf('item'));
    declarationContext[HEADER] = 'a';
    const render = vi.fn((parentNode: Element, parentContext: _Context, referenceNode: Node | null) => {
      const context = _scope(parentContext, { size: HEADER + 1, nodes: HEADER });
      const span = document.createElement('span');
      mountNode(span, parentNode, context, referenceNode, HEADER);
      _bindEffect(context, (scope: _Context) => {
        span.textContent = String(scope[PARENT]![HEADER]);
      }, context, undefined, undefined, [0]);
      return context;
    });
    const bound = _templateRef(declarationContext, 0, { render, parameters: [] } as _Template);
    const firstHolder = _scope(null, HOLDER);
    const secondHolder = _scope(null, HOLDER);
    const first = document.createElement('div');
    const second = document.createElement('div');
    _renderTemplateRef(first, firstHolder, null, { ref: () => bound as never, last: true });
    _renderTemplateRef(second, secondHolder, null, { ref: () => bound as never, last: true });
    // A scope declaring no instance rendered elsewhere is refreshed as before
    refresh(_scope(null, layoutOf('other')), [0]);

    update(declarationContext, HEADER, 'b');
    refresh(declarationContext, [0]);
    expect(first.innerHTML).toBe('<span>b</span>');
    expect(second.innerHTML).toBe('<span>b</span>');

    clear(firstHolder);
    update(declarationContext, HEADER, 'c');
    refresh(declarationContext, [0]);
    expect(first.innerHTML).toBe('');
    expect(second.innerHTML).toBe('<span>c</span>');

    clear(secondHolder);
    update(declarationContext, HEADER, 'd');
    refresh(declarationContext, [0]);
    expect(second.innerHTML).toBe('');
    expect(render).toHaveBeenCalledTimes(2);
  });

  describe('an instance another scope renders', () => {
    /**
     * Declares a scope with two variables and a template showing the first one and a signal, whose bindings record their
     * runs.
     */
    function declare() {
      const owner = _scope(null, layoutOf('item', 'other'));
      owner[HEADER] = 'a';
      const tick = signal(0);
      const runs = new Array<string>();
      const template: _Template = {
        parameters: [],
        render: (parentNode, parentContext, referenceNode) => {
          const context = _scope(parentContext, { size: HEADER + 1, nodes: HEADER });
          const span = document.createElement('span');
          mountNode(span, parentNode, context, referenceNode, HEADER);
          _bindEffect(context, (scope: _Context) => {
            span.textContent = String(_read(scope, 1, HEADER));
            runs.push(`item ${span.textContent}`);
          }, context, undefined, undefined, [0]);
          _bindEffect(context, () => runs.push(`other ${String(_read(context, 1, HEADER + 1))}`), null, undefined, undefined, [1]);
          _bindEffect(context, () => runs.push(`tick ${tick()}`), null);
          return context;
        }
      };
      return { owner, tick, runs, bound: _templateRef(owner, 0, template) };
    }

    /**
     * Renders the instance in the scope of a component, whose element is in the document.
     */
    function renderIn(bound: unknown) {
      const holder = _scope(null, HOLDER);
      const parent = document.createElement('div');
      document.body.append(parent);
      onTestFinished(() => parent.remove());
      _renderTemplateRef(parent, holder, null, { ref: () => bound as never, last: true });
      return { holder, parent };
    }

    it('is refreshed as it resumes with the variables of the declaring scope changed while it was suspended, and with no other', () => {
      const { owner, runs, bound } = declare();
      const { holder, parent } = renderIn(bound);
      const other = renderIn(bound);
      suspendScope(holder);
      suspendScope(holder);
      runs.length = 0;
      update(owner, HEADER, 'b');
      refresh(owner, [0]);
      expect(runs).toEqual(['item b']);
      expect(parent.textContent).toBe('a');

      resumeScope(holder);
      resumeScope(holder);
      expect(runs).toEqual(['item b', 'item b']);
      expect(parent.textContent).toBe('b');

      // Nothing changed since: the second suspension misses nothing
      suspendScope(holder);
      resumeScope(holder);
      expect(runs).toHaveLength(2);

      clear(other.holder);
      update(owner, HEADER, 'c');
      refresh(owner, [0]);
      expect(runs).toEqual(['item b', 'item b', 'item c']);
      clear(holder);
    });

    it('is refreshed no more once cleared while suspended', () => {
      const { owner, runs, bound } = declare();
      const { holder } = renderIn(bound);
      suspendScope(holder);
      clear(holder);
      runs.length = 0;
      update(owner, HEADER, 'b');
      refresh(owner, [0]);
      expect(runs).toEqual([]);
    });

    it('is collected when it is suspended and never resumed, while the scope declaring the template lives', async () => {
      setFlagsFromString('--expose-gc');
      const collect: () => void = runInNewContext('gc');
      const { owner, bound } = declare();
      const suspended = (() => {
        const holder = _scope(null, HOLDER);
        _renderTemplateRef(document.createElement('div'), holder, null, { ref: () => bound as never, last: true });
        suspendScope(holder);
        // Its nodes lead to the component rendering it
        return new WeakRef(childrenOf(holder)[0]);
      })();
      await new Promise(resolve => setTimeout(resolve, 5));
      collect();
      expect(suspended.deref()).toBeUndefined();
      expect(owner[HEADER]).toBe('a');
    });

    it('keeps what it shows when the scope declaring the template is cleared while the component rendering it leaves, which may render the template again', async () => {
      const { owner, tick, runs, bound } = declare();
      const { holder, parent } = renderIn(bound);
      clear(owner);
      runs.length = 0;
      tick.set(1);
      await flush();
      expect(runs).toEqual([]);
      expect(parent.textContent).toBe('a');

      expect(renderIn(bound).parent.textContent).toBe('a');
      clear(holder);
      expect(parent.textContent).toBe('');
    });

    it('is not suspended when the scope declaring the template is cleared with the component rendering it, out of the document already', () => {
      const { owner, bound } = declare();
      const { holder, parent } = renderIn(bound);
      const suspend = vi.fn();
      const instance = childrenOf(holder)[0];
      addCleanup(instance, { dispose: vi.fn(), suspend });
      parent.remove();
      clear(owner);
      expect(suspend).not.toHaveBeenCalled();
      clear(holder);
    });
  });

  it('refreshes once an instance rendered inside the scope declaring the template, which holds it in its containers', () => {
    const declarationContext = _scope(null, { ...layoutOf('item'), size: HEADER + 1 + CONTAINER_SLOTS, containers: HEADER + 1 });
    declarationContext[HEADER] = 'a';
    const texts = new Array<string>();
    const render = vi.fn((parentNode: Element, parentContext: _Context, referenceNode: Node | null) => {
      const context = _scope(parentContext, { size: HEADER + 1, nodes: HEADER });
      const span = document.createElement('span');
      mountNode(span, parentNode, context, referenceNode, HEADER);
      _bindEffect(context, (scope: _Context) => {
        texts.push(span.textContent = String(scope[PARENT]![HEADER]));
      }, context, undefined, undefined, [0]);
      return context;
    });
    const bound = _templateRef(declarationContext, 0, { render, parameters: [] } as _Template);
    const parent = document.createElement('div');
    _renderTemplateRef(parent, declarationContext, null, { ref: () => bound as never, last: true });

    update(declarationContext, HEADER, 'b');
    refresh(declarationContext, [0]);

    expect(parent.innerHTML).toBe('<span>b</span>');
    expect(texts).toEqual(['a', 'b']);
    clear(declarationContext);
  });

  it('replaces the instance when the template changes, removes it when there is none, and updates its parameters while it stays', async () => {
    const declarationContext = _scope(null, HOLDER);
    const first = createTemplate();
    const second = createTemplate();
    const current = signal<unknown>(_templateRef(declarationContext, 0, first.template));
    const label = signal('a');
    const parent = document.createElement('div');
    const anchor = parent.appendChild(document.createComment('anchor'));

    _renderTemplateRef(parent, _scope(null, HOLDER), anchor, { ref: () => current() as never, args: () => [label(), 1] });
    const [instance] = first.instances;

    label.set('b');
    await flush();
    expect(first.render).toHaveBeenCalledOnce();
    expect(parent.innerHTML).toBe('<span>b 1</span><!--render--><!--anchor-->');

    current.set(_templateRef(declarationContext, 0, second.template));
    await flush();
    expect(nodesOf(instance)).toEqual([]);
    expect(second.render).toHaveBeenCalledOnce();
    expect(parent.innerHTML).toBe('<span>b 1</span><!--render--><!--anchor-->');
    expect(parent.firstChild).not.toBe(first.instances[0][HEADER + 2]);

    current.set(_templateRef(declarationContext, 0, second.template));
    label.set('c');
    await flush();
    expect(second.render).toHaveBeenCalledOnce();
    expect(second.texts.at(-1)).toBe('c 1');

    current.set(null);
    await flush();
    expect(parent.innerHTML).toBe('<!--render--><!--anchor-->');
  });

  it.each(['anchor', null])('renders another template in its place when a refresh of its scope gives it: before the anchor, or at the end of the element (%s)', anchorText => {
    const declarationContext = _scope(null, HOLDER);
    const templates = [createTemplate().template, createTemplate().template];
    let shown = 0;
    // The binding in a slot of the scope, as the compiler writes it, which a refresh runs again without its target
    const config: RenderTemplateRefConfig = { ref: () => _templateRef(declarationContext, 0, templates[shown]), args: () => [shown, 1], reads: [0], effect: 0, update: _runRenderRef, ...(anchorText ? {} : { last: true }) };
    const scope = _scope(null, { size: HEADER + 4, nodes: HEADER, sites: [config], bindings: HEADER, containers: HEADER + 1 });
    const parent = document.createElement('div');
    const anchor = anchorText ? parent.appendChild(document.createComment(anchorText)) : null;
    _renderTemplateRef(parent, scope, anchor, config);

    shown = 1;
    refresh(scope, [0]);

    expect(parent.innerHTML).toBe(`<span>1 1</span>${anchorText ? '<!--render--><!--anchor-->' : ''}`);
  });
});
