// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { _Context } from '../../types/context.type';
import type { RenderElement } from '../../types/render-element.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

/**
 * The number of the tags already named, each class being defined once.
 */
let tags = 0;

describe('the element of a component', () => {
  /** The runtime, loaded again for each test: the first host attribute declared installs the merge for the whole page. */
  let core: typeof import('../../public-api');
  let root: _Context;
  let parent: HTMLElement;
  let tag: string;

  beforeEach(async () => {
    vi.resetModules();
    core = await import('../../public-api');
    root = core._scope(null, { size: 5, nodes: 5 });
    parent = document.createElement('div');
    document.body.append(parent);
    tag = `x-merged-${tags++}`;
  });

  afterEach(() => {
    parent.remove();
  });

  /**
   * Defines the class of a component whose members are the given ones, bound by `@HostAttribute` as `bindings` names them.
   */
  function define(bindings: Record<string, string>, members: Record<string, unknown>): void {
    const metadata: DecoratorMetadataObject = {};
    for (const [member, name] of Object.entries(bindings)) {
      (core.HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: member, static: false, metadata, access: { get: () => members[member] } });
    }

    const Component = class extends core.CustomElement { };
    Object.defineProperty(Component, Symbol.for('Symbol.metadata'), { value: metadata });
    core._defineRender(Component, () => core._scope(null, { size: 5, nodes: 5 }));
    customElements.define(tag, Component);
  }

  /**
   * Renders the element as the template describes it.
   */
  function render(members: Omit<RenderElement, 'tagName'>): Element {
    core._renderComponentElement(parent, root, null, { tagName: tag, ...members });
    return parent.firstElementChild!;
  }

  it('is written by the template alone when no class declares host attributes', async () => {
    define({}, {});
    const title = signal<string | null>('a');
    const element = render({
      attributes: [
        { name: 'title', value: () => title(), setter: core._setReactiveAttribute, update: core._setExpressionAttribute, shared: true },
        { name: 'class', text: 'card', statics: ['card', true], setter: core._setStyling }
      ],
      shared: ['title'],
      styling: 8,
      ref: 'card',
      refSlot: 5
    });

    expect(root[5]).toBe(element);
    expect(element.outerHTML).toBe(`<${tag} title="a" class="card"></${tag}>`);
    title.set(null);
    await flush();
    expect(element.hasAttribute('title')).toBe(false);
  });

  it('merges what the template and the component write, the template first', async () => {
    define({ title: 'title', tone: 'class.quiet', size: 'class.small' }, { title: 'own', tone: true, size: true });
    const title = signal<string | null>('given');
    const element = render({
      attributes: [
        { name: 'title', value: () => title(), setter: core._setReactiveAttribute, update: core._setExpressionAttribute, shared: true },
        { name: 'class', keys: ['quiet'], values: [() => false], setter: core._setExpressionStyling }
      ],
      shared: ['title'],
      styling: 8
    });

    expect(element.getAttribute('title')).toBe('given');
    expect(element.className).toBe('small');
    title.set(null);
    await flush();
    expect(element.getAttribute('title')).toBe('own');
  });

  it('merges them on an element rendered before the class declaring the first host attributes of the page', async () => {
    const title = signal<string | null>('given');
    const quiet = signal(false);
    const evaluated = vi.fn(() => 5);
    const element = render({
      attributes: [
        { name: 'title', value: () => title(), setter: core._setReactiveAttribute, update: core._setExpressionAttribute, shared: true },
        { name: 'lang', value: 'it', setter: core._setAttribute, shared: true },
        { name: 'count', value: evaluated, setter: core._setExpressionInput },
        { name: 'class', keys: ['quiet'], values: [() => quiet()], setter: core._setReactiveStyling, update: core._setExpressionStyling }
      ],
      shared: ['title', 'lang'],
      styling: 8
    });
    expect(element.outerHTML).toBe(`<${tag} title="given" lang="it"></${tag}>`);

    define({ title: 'title', lang: 'lang', role: 'role', tone: 'class.quiet', size: 'class.small' }, { title: 'own', lang: 'en', role: 'note', tone: true, size: true });
    expect(element.getAttribute('title')).toBe('given');
    expect(element.getAttribute('lang')).toBe('it');
    expect(element.getAttribute('role')).toBe('note');
    expect(element.className).toBe('small');
    expect(evaluated).toHaveBeenCalledOnce();

    title.set(null);
    quiet.set(true);
    await flush();
    expect(element.getAttribute('title')).toBe('own');
    expect(element.className.split(' ').sort()).toEqual(['quiet', 'small']);
    quiet.set(false);
    await flush();
    expect(element.className).toBe('small');
  });

  it('merges the styling alone, or the attributes alone, of such an element', () => {
    const element = render({ attributes: [{ name: 'class', keys: ['quiet'], values: [() => false], setter: core._setExpressionStyling }], styling: 8 });
    define({ tone: 'class.quiet' }, { tone: true });
    expect(element.classList.contains('quiet')).toBe(false);

    parent.replaceChildren();
    tag = `x-merged-${tags++}`;
    const titled = render({ attributes: [{ name: 'title', value: 'given', setter: core._setAttribute, shared: true }], shared: ['title'] });
    define({ title: 'title' }, { title: 'own' });
    expect(titled.getAttribute('title')).toBe('given');
  });

  it('keeps what the server wrote on such an element adopted, while its template gives no value, until it changes', async () => {
    const { ClaimNodes } = await import('../claim-nodes/claim-nodes.util');
    const { setAdopted } = await import('../hydrating-components/hydrating-components.util');
    root = core._scope(null, { size: 5, nodes: 5 }, new ClaimNodes('x-host'));
    parent.innerHTML = `<${tag} title="own" role="note" lang="it"></${tag}>`;
    const adopted = parent.firstElementChild;
    const role = signal<string | null>('row');
    const element = render({
      attributes: [
        { name: 'title', value: () => null, setter: core._setExpressionAttribute, shared: true },
        { name: 'role', value: () => role(), setter: core._setReactiveAttribute, update: core._setExpressionAttribute, shared: true }
      ],
      shared: ['title', 'role']
    });

    expect(element).toBe(adopted);
    expect(element.outerHTML).toBe(`<${tag} title="own" role="row" lang="it"></${tag}>`);
    // The hydration of the component rendering it ends
    setAdopted(null);
    role.set(null);
    await flush();
    expect(element.outerHTML).toBe(`<${tag} title="own" lang="it"></${tag}>`);
  });
});
