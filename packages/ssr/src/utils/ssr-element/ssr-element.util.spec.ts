import type { _ScopeLayout } from '@xaendar/core';
import { describe, expect, it, vi } from 'vitest';
import type { ServerAttribute } from '../../types/server-attribute.type';
import type { ServerBindings } from '../../types/server-bindings.type';
import type { ServerElementConfig } from '../../types/server-element-config.type';
import type { ServerOutput } from '../../types/server-output.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { _defineDirective, _scope, _setExposedInput, _setExpressionExposedInput, _setExpressionInput, _setExpressionStyling, _setExpressionProperty, _setInput, _setProperty, createComponent, createScope, CustomDirective, CustomElement, HostAttribute, Property, Query } = await import('@xaendar/core');

/**
 * The layout of a scope holding its header alone, whose 5 slots the runtime reserves.
 */
const EMPTY_LAYOUT: _ScopeLayout = { size: 5, nodes: 5 };
type RenderConditionalBinding = import('@xaendar/core').RenderConditionalBinding<ServerBindings>;
const { _defineServerRender } = await import('../server-render-registry/server-render-registry.util');
const { _ssrClientComponent, _ssrComponent, _ssrForeignElement, _ssrIsland, _ssrStartTag } = await import('./ssr-element.util');
const { _ssrRenderTemplateRef } = await import('../ssr-template/ssr-template.util');
const { _createServerRuntime, _runOnServer } = await import('../server-runtime/server-runtime.util');

const context = _scope(null, EMPTY_LAYOUT);

/**
 * Describes an attribute written with a value known when the template is compiled.
 */
const literal = (name: string, value: string) => ({ name, value, setter: _setProperty }) as unknown as ServerAttribute;

/**
 * Describes an attribute written with the value of an expression.
 */
const expression = (name: string, value: unknown) => ({ name, value: () => value, setter: _setExpressionProperty }) as unknown as ServerAttribute;

/**
 * Describes an input set to a value known when the template is compiled, by the name of its property.
 */
const literalInput = (name: string, value: string) => ({ name, value, setter: _setInput }) as unknown as ServerAttribute;

/**
 * Describes an input set to the value of an expression, by the name of its property.
 */
const expressionInput = (name: string, value: unknown) => ({ name, value: () => value, setter: _setExpressionInput }) as unknown as ServerAttribute;

/**
 * Describes a class toggled by the value of an expression.
 */
const classBinding = (name: string, value: unknown, text?: string) => ({ name: 'class', text, statics: text ? [text, true] : undefined, keys: [name], values: [() => value], setter: _setExpressionStyling }) as unknown as ServerAttribute;

/**
 * The getter and the setter of the private storage of an accessor, one value per instance, as the ones a decorator of a
 * real `accessor` receives.
 */
function accessorStorage(): { get(this: object): unknown, set(this: object, value: unknown): void } {
  const values = new WeakMap<object, unknown>();
  return {
    get(this: object) {
      return values.get(this);
    },
    set(this: object, value: unknown) {
      values.set(this, value);
    }
  };
}

describe('_ssrStartTag', () => {
  it('writes the start tag with the attributes and the classes applied in order through the setters of the client', () => {
    const out: ServerOutput = [];

    _ssrStartTag(out, context, { tagName: 'div', attributes: [classBinding('on', 1, 'a'), expression('title', '"x" & <y>')] });

    expect(out).toEqual(['<div class="a on" title="&quot;x&quot; &amp; &lt;y&gt;">']);
  });

  it('applies the bindings of the branch each conditional binding selects, nested ones included', () => {
    const out: ServerOutput = [];
    const conditionalBindings: RenderConditionalBinding[] = [
      {
        branches: [
          { condition: () => false, attributes: [literal('title', 'no')] },
          {
            attributes: [literal('title', 'else')],
            conditionalBindings: [{
              expression: () => 2,
              branches: [
                { condition: [1], attributes: [literal('lang', 'one')] },
                { condition: null, attributes: [literal('lang', 'other')] }
              ]
            }]
          }
        ]
      },
      { branches: [{ condition: () => false, attributes: [literal('id', 'never')] }] }
    ];

    _ssrStartTag(out, context, { tagName: 'p', conditionalBindings });

    expect(out).toEqual(['<p title="else" lang="other">']);
  });
});

describe('_ssrClientComponent', () => {
  const options = { island: false };

  it('writes the attributes and the classes, not the inputs, without reading their expressions', () => {
    const out: ServerOutput = [];
    const read = vi.fn();
    const input = { name: 'centre', value: read, setter: _setExpressionInput } as unknown as ServerAttribute;

    _ssrClientComponent(out, context, { tagName: 'x-map', attributes: [literal('title', 'Map'), input, classBinding('zoom', 1)] }, options);

    expect(out).toEqual(['<x-map title="Map" class="zoom" data-xd-client="">']);
    expect(read).not.toHaveBeenCalled();
  });

  it('writes the inputs of an island into data-xd-inputs by the name of their property, the ones of the branch selected included', () => {
    const out: ServerOutput = [];
    const conditionalBindings: RenderConditionalBinding[] = [
      {
        branches: [
          { condition: () => false, attributes: [literalInput('zoom', 'no')] },
          { condition: () => true, attributes: [literal('title', 'Map')], conditionalBindings: [{ branches: [{ attributes: [expressionInput('zoom', 3)] }] }] }
        ]
      },
      { branches: [{ condition: () => false, attributes: [] }] }
    ];

    _ssrClientComponent(out, context, { tagName: 'x-map', attributes: [literalInput('centre', 'Rome')], conditionalBindings }, { ...options, island: true, hydrate: 'visible' });

    expect(out).toHaveLength(1);
    expect(out[0]).toContain('<x-map title="Map" data-xd-client="" data-xd-hydrate="visible" data-xd-inputs="');
    expect(out[0]).toContain('centre');
    expect(out[0]).toContain('Rome');
    expect(out[0]).not.toContain('center');
  });

  it('writes no trigger for load, which is the default', () => {
    const out: ServerOutput = [];

    _ssrClientComponent(out, context, { tagName: 'x-map' }, { ...options, hydrate: 'load' });

    expect(out).toEqual(['<x-map data-xd-client="">']);
  });
});

describe('_ssrComponent', () => {
  it('passes the templates written among the children of a component before it renders, which an island cannot receive', () => {
    const template = vi.fn((out: ServerOutput, _context: unknown) => out.push('<b>row</b>'));
    class TemplatedElement extends CustomElement {
      public row = (Query.contentTemplate('row') as unknown as (target: unknown, context: unknown) => { get(this: object): () => unknown })(accessorStorage(), { name: 'template', metadata: {} }).get.call(this);
    }
    customElements.define('x-templated', TemplatedElement);
    _defineServerRender(TemplatedElement, function (this: InstanceType<typeof CustomElement>, out: ServerOutput) {
      _ssrRenderTemplateRef(out, (this as TemplatedElement).row() as never, []);
    });
    const templates = [{ name: 'row', template }];
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'x-templated', templates });

    expect(out.join('')).toBe('<x-templated><template shadowrootmode="open"><b>row</b></template>');
    expect(template.mock.calls[0][1]).toBe(context);
    expect(() => _ssrIsland([], context, { tagName: 'x-templated', templates })).toThrow('<x-templated> is an interactive component a static one renders, which hydrates by itself in the browser: it cannot receive templates as content');
  });

  it('renders outside of a page, where no event contract collects the events', () => {
    class Outside extends CustomElement { }
    customElements.define('x-outside', Outside);
    const render = Object.assign(() => undefined, { events: ['click'] });
    _defineServerRender(Outside, render);
    const out: ServerOutput = [];

    expect(() => _ssrComponent(out, context, { tagName: 'x-outside' })).not.toThrow();
  });

  it('writes a custom element whose class is not defined as an element without shadow root', () => {
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'not-defined', attributes: [literal('title', 'x')] });

    expect(out).toEqual(['<not-defined title="x">']);
  });

  it('writes a component without a template compiled for the server as an element without shadow root, without constructing it', () => {
    const constructed = vi.fn();
    class ClientOnlyElement extends CustomElement {
      constructor() {
        super();
        constructed();
      }
    }
    customElements.define('client-only', ClientOnlyElement);
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'client-only', attributes: [literal('title', 'x')] });

    expect(out).toEqual(['<client-only title="x">']);
    expect(constructed).not.toHaveBeenCalled();
  });

  it('renders a component: its inputs set, onInit run before the template, its stylesheet first, and its host attributes written on the start tag', () => {
    const metadata: DecoratorMetadataObject = {};
    const label = (Property('default', { alias: 'card-label' }) as unknown as (target: unknown, context: unknown) => { get(this: object): () => string })(accessorStorage(), { name: 'label', metadata });
    (HostAttribute('role') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'role', static: false, metadata, access: { get: (owner: { role: string }) => owner.role } });

    class CardElement extends CustomElement {
      public label = label.get.call(this);
      public role = 'note';
      public calls = new Array<string>();

      public onInit(): void {
        this.calls.push(`onInit ${this.label()}`);
      }
    }
    Object.defineProperty(CardElement, Symbol.for('Symbol.metadata'), { value: metadata });
    customElements.define('ssr-card', CardElement);
    let rendered: CardElement | undefined;
    _defineServerRender(CardElement, function (this: InstanceType<typeof CustomElement>, out: ServerOutput) {
      rendered = this as CardElement;
      rendered.calls.push('render');
      out.push(`<span>${rendered.label()}</span>`);
    }, ':host { color: red } </style>');
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-card', attributes: [expressionInput('label', 'Ada'), literal('title', 'x')] });

    expect(out).toEqual([
      '<ssr-card title="x" role="note">',
      '<template shadowrootmode="open">',
      '<style>:host { color: red } <\\/style></style>',
      '<span>Ada</span>',
      '</template>'
    ]);
    expect(rendered!.calls).toEqual(['onInit Ada', 'render']);
  });

  it('renders a component without stylesheet', () => {
    class PlainElement extends CustomElement { }
    customElements.define('ssr-plain', PlainElement);
    _defineServerRender(PlainElement, (out: ServerOutput) => {
      out.push('x');
    });
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-plain' });

    expect(out).toEqual(['<ssr-plain>', '<template shadowrootmode="open">', 'x', '</template>']);
  });

  it('writes the trigger hydrating a component its @WebComponent declares, the default load excepted', () => {
    const define = (tagName: string, hydrate: string) => {
      class TriggeredElement extends CustomElement { }
      Object.defineProperty(TriggeredElement, Symbol.for('Symbol.metadata'), { value: { hydrate } });
      customElements.define(tagName, TriggeredElement);
      _defineServerRender(TriggeredElement, () => undefined);
    };
    define('ssr-visible', 'visible');
    define('ssr-load', 'load');
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-visible' });
    _ssrComponent(out, context, { tagName: 'ssr-load' });

    expect(out.filter(html => typeof html === 'string' && !html.startsWith('<template') && html !== '</template>')).toEqual(['<ssr-visible data-xd-hydrate="visible">', '<ssr-load>']);
  });
});

describe('the parent of an element', () => {
  const parents = new Array<ParentNode | null>();

  /**
   * A directive recording the parent of its element when it starts.
   */
  class ParentProbeDirective extends CustomDirective {
    public onInit(): void {
      parents.push(this.element.parentNode);
    }
  }
  _defineDirective('parentProbe', ParentProbeDirective);

  it('is the node of the page it is written into before its directives start, none outside of a page', () => {
    const runtime = _createServerRuntime(undefined);
    const config = { tagName: 'p', directives: [{ selector: 'parentProbe' }] } as unknown as ServerElementConfig;

    _runOnServer(runtime, () => _ssrStartTag([], context, config));
    _ssrStartTag([], context, config);

    expect(parents).toEqual([runtime.parent, null]);
  });

  it('is not given to the directives of a component the server does not render, without its class or its server render, which find it in the browser alone', () => {
    customElements.define('ssr-browser-only', class extends CustomElement { });
    const config = (tagName: string) => ({ tagName, directives: [{ selector: 'parentProbe' }] }) as unknown as ServerElementConfig;
    parents.length = 0;
    const out: ServerOutput = [];

    _ssrComponent(out, context, config('ssr-browser-only'));
    _ssrComponent(out, context, config('ssr-never-defined'));

    expect(parents).toEqual([]);
    expect(out).toEqual(['<ssr-browser-only>', '<ssr-never-defined>']);
  });
});

describe('the content a directive assigns', () => {
  /**
   * A directive filling its element.
   */
  class FillProbeDirective extends CustomDirective {
    public onInit(): void {
      this.element.innerHTML = '<b>filled</b>';
    }
  }
  _defineDirective('fillProbe', FillProbeDirective);

  it('is reported in development beside the children of the template, which the hydration keeps alone', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const config = { tagName: 'p', directives: [{ selector: 'fillProbe' }] } as unknown as ServerElementConfig;

    _ssrStartTag([], context, config);
    _ssrStartTag([], context, { ...config, directives: [{ selector: 'parentProbe' }], children: true });
    expect(warn).not.toHaveBeenCalled();

    _ssrStartTag([], context, { ...config, children: true });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('a directive of <p> writes its content, and the template gives it children too'));
    warn.mockRestore();
  });

  it('is told apart from the content a component assigns to itself', () => {
    class OwnContentElement extends CustomElement {
      public onInit(): void {
        this.textContent = 'own';
      }
    }
    customElements.define('ssr-own-content', OwnContentElement);
    _defineServerRender(OwnContentElement, () => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const config = (selector: string) => ({ tagName: 'ssr-own-content', directives: [{ selector }], children: true }) as unknown as ServerElementConfig;

    _ssrComponent([], context, config('parentProbe'));
    expect(warn).not.toHaveBeenCalled();

    _ssrComponent([], context, config('fillProbe'));
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('a directive of <ssr-own-content> writes its content'));
    warn.mockRestore();
  });
});

describe('the components a directive creates in its element', () => {
  type Options = Omit<Parameters<typeof createComponent>[1], 'owner'>;
  /**
   * What the directive does as it starts.
   */
  let start: (directive: InstanceType<typeof CustomDirective>) => void = () => undefined;

  /**
   * A directive running the code of each test.
   */
  class MakerProbeDirective extends CustomDirective {
    public onInit(): void {
      start(this);
    }
  }
  _defineDirective('makerProbe', MakerProbeDirective);

  class MadeElement extends CustomElement { }
  customElements.define('ssr-made', MadeElement);
  _defineServerRender(MadeElement, (out: ServerOutput) => {
    out.push('made');
  });
  const MADE = '<ssr-made data-xd-created=""><template shadowrootmode="open">made</template></ssr-made>';

  /**
   * Writes the start tag of an element applying the directive, in a page.
   */
  function write(config: Partial<ServerElementConfig> = {}, writer = _ssrStartTag) {
    const out: ServerOutput = [];
    const runtime = _createServerRuntime(undefined);
    _runOnServer(runtime, () => writer(out, context, { tagName: 'div', directives: [{ selector: 'makerProbe' }], ...config } as ServerElementConfig));
    return { html: out.join(''), runtime };
  }

  /**
   * Creates a component in the element of a directive.
   */
  const make = (owner: InstanceType<typeof CustomDirective>, options: object = {}, Component: typeof CustomElement = MadeElement) => createComponent(Component as new () => MadeElement, { ...options as Options, owner });

  it('are written after its start tag, in their order, a destroyed one taken out', () => {
    let parent: unknown;
    start = directive => {
      parent = make(directive).element.parentNode === (directive.element as unknown);
      const dropped = make(directive);
      dropped.destroy();
      dropped.destroy();
      make(directive);
    };

    expect(write().html).toBe(`<div>${MADE}${MADE}`);
    expect(parent).toBe(true);
  });

  it('are constructed alone in another target, in a void element, beside the content of a directive or of a foreign element, in a scope, and without a render on the server', () => {
    class UnrenderedElement extends CustomElement { }
    customElements.define('ssr-unrendered', UnrenderedElement);
    class ScopedMadeElement extends MadeElement { }
    const scope = createScope('ssr-made-scope', { elements: { 'made-scoped': ScopedMadeElement } });
    start = directive => {
      expect(make(directive, { target: {} }).element).toBeInstanceOf(MadeElement);
      expect(make(directive, {}, UnrenderedElement).element).toBeInstanceOf(UnrenderedElement);
      expect(make(directive, { scope }, ScopedMadeElement).element).toBeInstanceOf(ScopedMadeElement);
    };
    expect(write().html).toBe('<div>');

    start = directive => make(directive);
    expect(write({ tagName: 'input' }).html).toBe('<input>');

    start = directive => {
      make(directive);
      directive.element.innerHTML = '<b>own</b>';
    };
    expect(write().html).toBe('<div><b>own</b>');

    class ForeignMakerElement extends HTMLElement {
      public [Symbol.for('xaendar.serverContent')]() {
        return MadeElement;
      }
    }
    customElements.define('ssr-foreign-maker', ForeignMakerElement);
    start = directive => make(directive);
    expect(write({ tagName: 'ssr-foreign-maker' }, _ssrForeignElement).html).toBe('<ssr-foreign-maker><ssr-made><template shadowrootmode="open">made</template></ssr-made>');
  });

  it('are constructed alone when the directive of a component creates them, in it or as it renders', () => {
    class MakingElement extends CustomElement { }
    customElements.define('ssr-making', MakingElement);
    _defineServerRender(MakingElement, (out: ServerOutput) => {
      out.push('making');
    });
    let outer: InstanceType<typeof CustomDirective> | undefined;
    start = directive => {
      outer ??= directive;
      // Applied to the component, it creates another one in the element around while this one is written
      directive === outer ? make(directive, { directives: [MakerProbeDirective] }, MakingElement) : make(directive, { target: outer.element });
    };

    expect(write().html).toBe('<div><ssr-making data-xd-created=""><template shadowrootmode="open">making</template></ssr-making>');
  });

  it('hold the attributes of their directives, the ones without condition first, and tell the page the events they listen to', () => {
    class TitleProbeDirective extends CustomDirective {
      public declare text: () => string;
      public onInit(): void {
        this.element.setAttribute('title', `${this.element.getAttribute('title') ?? ''}${this.text()}`);
      }
    }
    const title = Property('plain') as unknown as (target: unknown, context: unknown) => { get(this: object): unknown };
    const metadata: DecoratorMetadataObject = {};
    const { get } = title(accessorStorage(), { name: 'text', metadata });
    Object.defineProperty(TitleProbeDirective.prototype, 'text', { get });
    Object.defineProperty(TitleProbeDirective, Symbol.for('Symbol.metadata'), { value: metadata });
    start = directive => make(directive, {
      events: [{ condition: () => false, click: () => undefined }],
      directives: [
        { directive: TitleProbeDirective, condition: () => true, properties: [{ text: () => ' last' }], events: [{ submit: () => undefined }] },
        { directive: TitleProbeDirective, condition: () => false },
        TitleProbeDirective
      ]
    });
    const { html, runtime } = write();

    expect(html).toContain('<ssr-made data-xd-created="" data-xd-submit="" title="plain last">');
    expect([...runtime.events]).toEqual(['click', 'submit']);
  });

  it('hold the is of a built-in element they customize, and the trigger of one rendering only in the browser', () => {
    class LocalMadeElement extends CustomElement { }
    Object.defineProperty(LocalMadeElement, Symbol.for('Symbol.metadata'), { value: { render: false, hydrate: 'visible' } });
    customElements.define('ssr-made-local', LocalMadeElement);
    class InputMadeElement extends CustomElement { }
    Object.defineProperty(InputMadeElement, Symbol.for('Symbol.metadata'), { value: { extends: 'input' } });
    customElements.define('ssr-made-input', InputMadeElement, { extends: 'input' });
    start = directive => {
      make(directive, {}, LocalMadeElement);
      make(directive, {}, InputMadeElement);
    };

    expect(write().html).toBe('<div><ssr-made-local data-xd-created="" data-xd-client="" data-xd-hydrate="visible"></ssr-made-local>'
      + '<input is="ssr-made-input" data-xd-created="" data-xd-client="">');
  });

  it('leave their parts rendered later when the directive throws, whose failure ends no process', async () => {
    class LaterMadeElement extends CustomElement { }
    customElements.define('ssr-later-made', LaterMadeElement);
    _defineServerRender(LaterMadeElement, (out: ServerOutput) => {
      out.push(Promise.reject(new Error('later')));
    });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    start = directive => {
      make(directive, {}, LaterMadeElement);
      throw new Error('start');
    };

    expect(() => write()).toThrow('start');
    await new Promise(resolve => setTimeout(resolve));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe('the parent of a component', () => {
  const parents = new Map<string, ParentNode | null>();

  class OuterProbeElement extends CustomElement {
    public onInit(): void {
      parents.set('outer', this.parentNode);
    }
  }
  class InnerProbeElement extends CustomElement {
    public onInit(): void {
      parents.set('inner', this.parentNode);
    }
  }
  customElements.define('outer-probe', OuterProbeElement);
  customElements.define('inner-probe', InnerProbeElement);
  _defineServerRender(InnerProbeElement, () => undefined);
  _defineServerRender(OuterProbeElement, (out: ServerOutput) => {
    _ssrComponent(out, context, { tagName: 'inner-probe' });
  });

  it('is the node of the page it is written into before its onInit, its template rendered with its shadow root as the parent, and its element is returned', () => {
    const runtime = _createServerRuntime(undefined);

    const outer = _runOnServer(runtime, () => _ssrComponent([], context, { tagName: 'outer-probe' }))!;

    expect(outer).toBeInstanceOf(OuterProbeElement);
    expect(parents.get('outer')).toBe(runtime.parent);
    expect(parents.get('inner')).toBe(outer.shadowRoot);
    expect(_runOnServer(runtime, () => _ssrIsland([], context, { tagName: 'inner-probe' }))).toBeInstanceOf(InnerProbeElement);
  });

  it('writes into data-xd-inputs the inputs bound to an island written without its class, the ones its host directives expose included', () => {
    const out: ServerOutput = [];
    const attributes = [
      { name: 'hint', value: 'a', setter: _setExposedInput },
      { name: 'tip', value: () => 'b', setter: _setExpressionExposedInput },
      { name: 'count', value: () => 2, setter: _setExpressionInput }
    ] as unknown as ServerAttribute[];

    _ssrIsland(out, context, { tagName: 'not-defined-island', attributes });

    expect(out).toEqual(['<not-defined-island data-xd-inputs="{&quot;hint&quot;:&quot;a&quot;,&quot;tip&quot;:&quot;b&quot;,&quot;count&quot;:2}">']);
  });

  it('is none outside of a page, and no element is returned for a component written as an element without shadow root', () => {
    expect(_ssrComponent([], context, { tagName: 'outer-probe' })!.parentNode).toBeNull();
    expect(_ssrComponent([], context, { tagName: 'not-defined-probe' })).toBeUndefined();
    expect(_ssrIsland([], context, { tagName: 'not-defined-probe' })).toBeUndefined();
  });
});

describe('scopes', () => {
  it('renders a component of the scope its tag names, its template creating in the scope the tags the scope holds', () => {
    class GlobalButton extends CustomElement { }
    class ScopedButton extends CustomElement { }
    class ScopedIcon extends CustomElement { }
    customElements.define('ssr-scoped-button', GlobalButton);
    const scope = createScope('ssr-legacy', { elements: { 'ssr-scoped-button': ScopedButton, 'ssr-scoped-icon': ScopedIcon } });
    _defineServerRender(ScopedButton, function (this: InstanceType<typeof CustomElement>, out: ServerOutput) {
      expect(this).toBeInstanceOf(ScopedButton);
      _ssrComponent(out, _scope(null, EMPTY_LAYOUT, undefined, this), { tagName: 'ssr-scoped-icon' });
      out.push('</ssr-scoped-icon>');
    });
    _defineServerRender(ScopedIcon, (out: ServerOutput) => {
      out.push('i');
    });
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-scoped-button', scope });

    expect(out.join('')).toBe('<ssr-scoped-button data-xd-scope="ssr-legacy"><template shadowrootmode="open" shadowrootcustomelementregistry><ssr-scoped-icon data-xd-scope="ssr-legacy"><template shadowrootmode="open" shadowrootcustomelementregistry>i</template></ssr-scoped-icon></template>');
  });

  it('leaves without registry the shadow root of a template naming scopes', () => {
    class Naming extends CustomElement { }
    customElements.define('ssr-naming-scopes', Naming);
    const render = Object.assign((out: ServerOutput) => {
      out.push('x');
    }, { scoped: true as const });
    _defineServerRender(Naming, render);
    const out: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-naming-scopes' });

    expect(out).toEqual(['<ssr-naming-scopes>', '<template shadowrootmode="open" shadowrootcustomelementregistry>', 'x', '</template>']);
  });

  it('writes the scope of a component of a scope written without its template, which the browser creates in the scope', () => {
    class LazyCard extends CustomElement { }
    const scope = createScope('ssr-lazy', { elements: { 'ssr-lazy-card': LazyCard } });
    const out: ServerOutput = [];
    const islandOut: ServerOutput = [];

    _ssrComponent(out, context, { tagName: 'ssr-lazy-card', scope, attributes: [literal('title', 'a')] });
    _ssrIsland(islandOut, context, { tagName: 'ssr-lazy-card', scope });

    expect(out).toEqual(['<ssr-lazy-card data-xd-scope="ssr-lazy" title="a">']);
    expect(islandOut).toEqual(['<ssr-lazy-card data-xd-scope="ssr-lazy" data-xd-inputs="{}">']);
  });

  it('writes the scope of a component rendering only in the browser', () => {
    const scope = createScope('ssr-client', {});
    const out: ServerOutput = [];

    _ssrClientComponent(out, context, { tagName: 'x-map', scope }, { island: false });

    expect(out).toEqual(['<x-map data-xd-scope="ssr-client" data-xd-client="">']);
  });
});

describe('_ssrForeignElement', () => {
  it('renders the content of a foreign element outside of a page, the element without parent', () => {
    const parents = new Array<unknown>();
    class LoneHolderElement extends HTMLElement {
      public [Symbol.for('xaendar.serverContent')](): unknown {
        parents.push((this as unknown as { parentNode: unknown }).parentNode);
        return LoneChildElement;
      }
    }
    class LoneChildElement extends HTMLElement { }
    customElements.define('lone-holder', LoneHolderElement);
    customElements.define('lone-child', LoneChildElement);
    const out: ServerOutput = [];

    _ssrForeignElement(out, context, { tagName: 'lone-holder', attributes: [{ name: 'title', value: 'x', setter: _setProperty }] });

    expect(out.join('')).toBe('<lone-holder title="x"><lone-child></lone-child>');
    expect(parents).toEqual([null]);
  });
});
