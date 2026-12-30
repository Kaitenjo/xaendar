// @vitest-environment happy-dom
import type { Constructor } from '@xaendar/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPONENT, INTERNAL_EXTENDS } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { StructuralDirective } from '../../models/structural-directive/structural-directive';
import type { _Context } from '../../types/context.type';

/**
 * A scoped registry, as a browser supporting them constructs it: happy-dom has none.
 */
class FakeRegistry {
  public readonly classes = new Map<string, CustomElementConstructor>();

  public define(name: string, klass: CustomElementConstructor): void {
    this.classes.set(name, klass);
  }

  public get(name: string): CustomElementConstructor | undefined {
    return this.classes.get(name);
  }

  public initialize(): void {
    // Nothing to give a registry to
  }
}

let Button: Constructor<CustomElement>;

let Tooltip: Constructor<CustomDirective>;

let Guard: Constructor<StructuralDirective>;

let Extending: Constructor<CustomElement>;

/**
 * Imports the module afresh, so that each test starts without scopes, along with the classes of the components and of
 * the directives, whose symbols the new modules create again.
 */
async function load(): Promise<typeof import('./element-scope.util')> {
  vi.resetModules();
  const { CustomElement: Element } = await import('../../models/custom-element/custom-element');
  const { CustomDirective: Directive } = await import('../../models/custom-directive/custom-directive');
  const { StructuralDirective: Structural } = await import('../../models/structural-directive/structural-directive');
  Button = class extends Element { };
  Tooltip = class extends Directive { };
  Guard = class extends Structural {
    public shouldRender(): boolean {
      return true;
    }
  };
  Extending = class Extending extends Element { };
  Object.defineProperty(Extending, Symbol.for('Symbol.metadata'), { value: { [INTERNAL_EXTENDS]: 'button' } });
  return import('./element-scope.util');
}

/**
 * Creates the context of a template rendered by a component whose element has a registry.
 */
function contextOf(registry: unknown): _Context {
  const context = [] as unknown as _Context;
  context[COMPONENT] = { customElementRegistry: registry } as unknown as _Context[typeof COMPONENT];
  return context;
}

describe('createScope', () => {
  beforeEach(() => {
    vi.stubGlobal('CustomElementRegistry', FakeRegistry);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defines the components in a registry of their own and keeps the directives by selector', async () => {
    const { createScope, _getScope } = await load();

    const scope = createScope('legacy', { elements: { 'acme-button': Button }, directives: { tooltip: Tooltip, guard: Guard } });

    expect(scope.name).toBe('legacy');
    expect(scope.registry.get('acme-button')).toBe(Button);
    expect(scope.directives?.get('tooltip')).toBe(Tooltip);
    expect(scope.directives?.get('guard')).toBe(Guard);
    expect(Object.isFrozen(scope)).toBe(true);
    expect(_getScope('legacy')).toBe(scope);
    expect(_getScope('missing')).toBeUndefined();
  });

  it('creates a scope without elements nor directives', async () => {
    const { createScope } = await load();

    expect(createScope('empty', {}).directives).toBeUndefined();
  });

  it('throws for an invalid name', async () => {
    const { createScope } = await load();

    expect(() => createScope('le:gacy', {})).toThrow('Scope name "le:gacy" is invalid');
  });

  it('throws in a browser without scoped registries', async () => {
    vi.stubGlobal('CustomElementRegistry', class { });
    const { createScope } = await load();

    expect(() => createScope('legacy', {})).toThrow(`createScope('legacy') needs the scoped custom element registries, which this browser lacks: load the polyfill @webcomponents/scoped-custom-element-registry before the application`);
    vi.stubGlobal('CustomElementRegistry', undefined);
    expect(() => createScope('legacy', {})).toThrow('needs the scoped custom element registries');
  });

  it('throws for an element that is not a component, or extends a native element', async () => {
    const { createScope } = await load();

    expect(() => createScope('legacy', { elements: { 'acme-div': class { } as unknown as Constructor<CustomElement> } })).toThrow('Element "acme-div" of scope "legacy" is not a component: give the class decorated with @WebComponent');
    expect(() => createScope('legacy', { elements: { 'acme-null': null as unknown as Constructor<CustomElement> } })).toThrow('is not a component');
    expect(() => createScope('legacy', { elements: { 'acme-copy': Extending } })).toThrow('Element "acme-copy" of scope "legacy" is Extending, a customized built-in element: it is created with the tag of a native element, which no scope holds');
  });

  it('throws for a directive that is neither a custom nor a structural one', async () => {
    const { createScope } = await load();

    expect(() => createScope('legacy', { directives: { tint: class { } as unknown as Constructor<CustomDirective> } })).toThrow('Directive "tint" of scope "legacy" is not a directive: give the class decorated with @Directive');
    expect(() => createScope('legacy', { directives: { tint: null as unknown as Constructor<CustomDirective> } })).toThrow('is not a directive');
  });

  it('replaces a scope created again with the same name, with a warning in development', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { createScope, _getScope } = await load();
    createScope('legacy', {});

    const again = createScope('legacy', {});

    expect(_getScope('legacy')).toBe(again);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Scope "legacy" is created again and replaces the one created before'));
    warn.mockRestore();
  });

  it('replaces a scope created again without a warning in production', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('__XAENDAR_DEV__', false);
    const { createScope } = await load();
    createScope('legacy', {});

    createScope('legacy', {});

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('_componentScope and _elementScope', () => {
  beforeEach(() => {
    vi.stubGlobal('CustomElementRegistry', FakeRegistry);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('find no scope while none exists', async () => {
    const { _componentScope, _elementScope } = await load();

    expect(_componentScope(contextOf(new FakeRegistry()))).toBeUndefined();
    expect(_elementScope(contextOf(new FakeRegistry()), 'acme-button', undefined)).toBeUndefined();
  });

  it('find the scope of the registry of the component rendering the context', async () => {
    const { createScope, _componentScope } = await load();
    const scope = createScope('legacy', { elements: { 'acme-button': Button } });

    expect(_componentScope(contextOf(scope.registry))).toBe(scope);
    expect(_componentScope(contextOf(new FakeRegistry()))).toBeUndefined();
    expect(_componentScope(contextOf(null))).toBeUndefined();
    expect(_componentScope([] as unknown as _Context)).toBeUndefined();
  });

  it('give an element the scope its tag names, else the one of its component holding its tag, else none', async () => {
    const { createScope, _elementScope } = await load();
    const scope = createScope('legacy', { elements: { 'acme-button': Button } });
    const other = createScope('other', {});

    expect(_elementScope(contextOf(null), 'acme-button', other)).toBe(other);
    expect(_elementScope(contextOf(scope.registry), 'acme-button', undefined)).toBe(scope);
    expect(_elementScope(contextOf(scope.registry), 'acme-icon', undefined)).toBeUndefined();
    expect(_elementScope(contextOf(null), 'acme-button', undefined)).toBeUndefined();
  });
});

describe('_matchScoped', () => {
  beforeEach(() => {
    vi.stubGlobal('CustomElementRegistry', FakeRegistry);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * An element of a class under a name, as a scoped registry creates it: happy-dom creates the global ones alone.
   */
  const elementOf = (Class: Constructor<HTMLElement>, localName: string): Element => Object.create(Class.prototype, { localName: { value: localName } }) as Element;

  it('leaves the selector of a component alone while no scope exists, and any other target always', async () => {
    const { createScope, _matchScoped } = await load();
    const component = { selector: 'acme-button', description: 'acme-button', component: Button };
    const other = { selector: 'acme-button', description: 'acme-button' };

    expect(_matchScoped(component)).toBe(component);
    createScope('legacy', {});
    expect(_matchScoped(component)).not.toBe(component);
    expect(_matchScoped(other)).toBe(other);
  });

  it('finds a component under every name the scopes give it, once each, and no other class with its selector', async () => {
    const { createScope, _matchScoped } = await load();
    class Old extends Button { }
    class New extends Button { }
    ['acme-button', 'acme-switch', 'acme-button'].forEach((tagName, i) => createScope(`legacy${i}`, { elements: { [tagName]: Old } }));
    const [old, renamed, current] = [elementOf(Old, 'acme-button'), elementOf(Old, 'acme-switch'), elementOf(New, 'acme-button')];

    const oldMatcher = _matchScoped({ selector: 'old-button', description: 'old-button', component: Old });
    expect(oldMatcher).toMatchObject({ selector: 'old-button,acme-button,acme-switch', description: 'old-button' });
    expect(oldMatcher.pick!([old, current, renamed])).toEqual([old, renamed]);

    const newMatcher = _matchScoped({ selector: 'acme-button', description: 'acme-button', component: New });
    expect(newMatcher.selector).toBe('acme-button');
    expect(newMatcher.pick!([old, current])).toEqual([current]);
  });

  it('keeps an element with the selector of the class not defined yet, and maps the elements to what is read', async () => {
    const { createScope, _matchScoped } = await load();
    createScope('legacy', { elements: { 'acme-switch': Button } });
    const [waiting, foreign] = [document.createElement('acme-button'), document.createElement('acme-switch')];
    const matcher = { selector: 'acme-button', description: 'acme-button', component: Button };

    expect(_matchScoped(matcher).pick!([waiting, foreign])).toEqual([waiting]);
    expect(_matchScoped({ ...matcher, pick: (elements: Element[]) => elements.map(({ localName }) => localName) }).pick!([foreign, waiting])).toEqual(['acme-button']);
  });
});

describe('_checkGlobals', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports a component or a directive the template imports while another class holds its name globally', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { _checkGlobals } = await load();
    const { _defineDirective } = await import('../directive-registry/directive-registry.util');
    class Global extends HTMLElement { }
    class Imported { }
    customElements.define('x-checked-global', Global);
    _defineDirective('checkedTip', Tooltip);

    _checkGlobals([['x-checked-global', Global], ['@@checkedTip', Tooltip], ['x-checked-missing', Imported]]);
    expect(error).not.toHaveBeenCalled();

    _checkGlobals([['x-checked-global', Imported], ['@@checkedTip', Imported]]);
    expect(error).toHaveBeenNthCalledWith(1, '<x-checked-global> is Global globally, while the template imports Imported: write it with the name of a scope holding Imported (createScope), e.g. <legacy:x-checked-global>, or import the class defined globally');
    expect(error).toHaveBeenNthCalledWith(2, `@@checkedTip is ${Tooltip.name} globally, while the template imports Imported: write it with the name of a scope holding Imported (createScope), e.g. @@legacy:checkedTip, or import the class defined globally`);
  });

  it('checks nothing in production', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('__XAENDAR_DEV__', false);
    const { _checkGlobals } = await load();
    class Other { }

    _checkGlobals([['x-checked-global', Other]]);

    expect(error).not.toHaveBeenCalled();
  });
});
