// @vitest-environment happy-dom
import { DEV_SOURCE } from '@xaendar/internals';
import { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_APPLY_ATTRIBUTE_INPUTS, INTERNAL_ATTRIBUTE_INPUTS, INTERNAL_EXTENDS, INTERNAL_HOST_DIRECTIVES, INTERNAL_HYDRATE, INTERNAL_RENDER, INTERNAL_SELECTOR, INTERNAL_SHADOW_ROOT } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { ShadowRootOptions } from '../../types/web-component/shadow-root-options.type';
import type { WebComponentOptions } from '../../types/web-component/web-component-options.type';
import { _applyAttributeInputs } from '../../utils/attribute-inputs/attribute-inputs.util';
import { customElementOf } from '../../utils/custom-element-of/custom-element-of.util';
import { _defineRender, _markTemplate } from '../../utils/render-registry/render-registry.util';
import { WebComponent } from './web-component.decorator';

type Initializer = (this: Constructor<CustomElement>) => void;

/**
 * Applies the decorator as the runtime does: the decorator first, then the static fields (`setStaticFields`),
 * then the initializers the decorator added.
 */
function decorate(selector: string, klass: Constructor<CustomElement>, metadata: object = {}, hostDirectives?: WebComponentOptions['hostDirectives'], setStaticFields?: () => void): void {
  const initializers = new Array<Initializer>();
  const context = { metadata, addInitializer: (initializer: Initializer) => initializers.push(initializer) };
  WebComponent({ selector, hostDirectives, templateUrl: './x.html' })(klass, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
  setStaticFields?.();
  for (let i = 0; i < initializers.length; i++) {
    initializers[i].call(klass);
  }
}

describe('WebComponent decorator', () => {
  it('registers the class under its selector', () => {
    class Single extends CustomElement { }
    decorate('x-single', Single);

    expect(customElements.get('x-single')).toBe(Single);
  });

  it('registers the class only once its static fields are set, so that the registry reads observedAttributes', () => {
    const changed = vi.fn();
    class Observing extends CustomElement {
      public attributeChangedCallback(name: string): void {
        changed(name);
      }
    }
    decorate('x-observing', Observing, {}, undefined, () => {
      expect(customElements.get('x-observing')).toBeUndefined();
      Object.assign(Observing, { observedAttributes: ['disabled'] });
    });

    document.createElement('x-observing').setAttribute('disabled', '');

    expect(changed).toHaveBeenCalledWith('disabled');
  });

  it('stores the selector in the class metadata', () => {
    const metadata = {};
    decorate('x-with-metadata', class extends CustomElement { }, metadata);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-with-metadata' });
  });

  it('stores the host directives in the class metadata', () => {
    class Directive extends CustomDirective { }
    const hostDirectives = [Directive, { directive: Directive, properties: ['text'] }];
    const metadata = {};
    decorate('x-with-host-directives', class extends CustomElement { }, metadata, hostDirectives);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-with-host-directives', [INTERNAL_HOST_DIRECTIVES]: hostDirectives });
  });

  it('throws for host directives none of which is a custom directive, before any component installed what applies them', async () => {
    // Fresh modules: no component of this spec has installed the host directives yet
    vi.resetModules();
    const { WebComponent: FreshWebComponent } = await import('./web-component.decorator');
    const { CustomElement: FreshElement } = await import('../../models/custom-element/custom-element');
    const { StructuralDirective } = await import('../../models/structural-directive/structural-directive');
    /**
     * A structural directive declared as a host directive.
     */
    class Repeat extends StructuralDirective {
      public shouldRender(): boolean {
        return true;
      }
    }
    const declare = (hostDirectives: WebComponentOptions['hostDirectives']) => () => FreshWebComponent({ selector: 'x-invalid-host', hostDirectives, templateUrl: './x.html' })(class Invalid extends FreshElement { }, { metadata: {}, addInitializer: () => undefined } as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(declare([Repeat as never])).toThrow('Invalid declares Repeat among its hostDirectives, which is not a custom directive: a host directive extends CustomDirective, never StructuralDirective');
    expect(declare([{ directive: Repeat as never }])).toThrow('Invalid declares Repeat among its hostDirectives, which is not a custom directive');
  });

  it('stores no host directives when it declares none', () => {
    const metadata = {};
    decorate('x-without-host-directives', class extends CustomElement { }, metadata, []);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-without-host-directives' });
  });

  it('stores the trigger hydrating the component in the class metadata', () => {
    const metadata = {};
    const context = { metadata, addInitializer: () => undefined };
    WebComponent({ selector: 'x-hydrated', ssr: { hydrate: 'visible' }, templateUrl: './x.html' })(class extends CustomElement { }, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-hydrated', [INTERNAL_HYDRATE]: 'visible' });
  });

  it('stores in the metadata that the component renders only in the browser', () => {
    const metadata = {};
    const context = { metadata, addInitializer: () => undefined };

    WebComponent({ selector: 'x-browser', ssr: { render: false }, templateUrl: './x.html' })(class extends CustomElement { }, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-browser', [INTERNAL_RENDER]: false });
  });

  it('gives a subclass its own way of rendering on the server and its own extended tag, never its parent\'s', () => {
    const context = (metadata: object) => ({ metadata, addInitializer: () => undefined }) as unknown as ClassDecoratorContext<Constructor<CustomElement>>;
    const parent = {};
    WebComponent({ selector: 'x-parent-browser', extends: 'button', ssr: { render: false, hydrate: 'visible' } })(class extends CustomElement { }, context(parent));
    const child: Record<string, unknown> = Object.create(parent);
    WebComponent({ selector: 'x-child-server', templateUrl: './x.html' })(class extends CustomElement { }, context(child));

    expect(child[INTERNAL_RENDER]).toBeUndefined();
    expect(child[INTERNAL_HYDRATE]).toBeUndefined();
    expect(child[INTERNAL_EXTENDS]).toBeUndefined();
  });

  it('observes the attributes writing the inputs of the class before defining it', () => {
    class Meter extends CustomElement { }
    const metadata = { [INTERNAL_ATTRIBUTE_INPUTS]: { value: { property: 'value', convert: Number, reflects: false } }, [INTERNAL_APPLY_ATTRIBUTE_INPUTS]: _applyAttributeInputs };
    Object.defineProperty(Meter, Symbol.for('Symbol.metadata'), { value: metadata });

    decorate('x-attribute-meter', Meter, metadata);

    expect((Meter as unknown as { observedAttributes: string[] }).observedAttributes).toEqual(['value']);
    expect(typeof (Meter.prototype as unknown as { attributeChangedCallback: unknown }).attributeChangedCallback).toBe('function');
  });

  it('stores the options of the shadow root in the class metadata', () => {
    const metadata = {};
    const context = { metadata, addInitializer: () => undefined };
    const shadowRoot = { delegatesFocus: true };

    WebComponent({ selector: 'x-delegating', shadowRoot, templateUrl: './x.html' })(class extends CustomElement { }, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-delegating', [INTERNAL_SHADOW_ROOT]: shadowRoot });
  });

  it('rejects a shadow root declaring clonable, which a clone would copy rendered before its constructor runs', () => {
    const context = { metadata: {}, addInitializer: () => undefined };
    const shadowRoot = { clonable: false } as ShadowRootOptions;

    expect(() => WebComponent({ selector: 'x-clonable', shadowRoot, templateUrl: './x.html' })(class extends CustomElement { }, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>))
      .toThrow('x-clonable declares shadowRoot.clonable: a clone would hold a copy of the rendered shadow root, which the component could not tell from the one of the server. Remove it: a clone renders its template into a shadow root of its own');
  });

  it('accepts the options of the shadow root of a customized built-in element with a template', () => {
    class Panel extends customElementOf(HTMLElement) { }
    _defineRender(Panel, () => undefined as never);
    const initializers = new Array<Initializer>();
    const context = { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) };

    WebComponent({ selector: 'x-focus-panel', extends: 'section', templateUrl: './x.html', shadowRoot: { delegatesFocus: true } })(Panel, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
    initializers[0].call(Panel);

    expect(customElements.get('x-focus-panel')).toBe(Panel);
  });

  it('accepts the options of the shadow root of a customized built-in element whose template the server renders', () => {
    class Panel extends customElementOf(HTMLElement) { }
    _markTemplate(Panel);
    const initializers = new Array<Initializer>();
    const context = { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) };

    WebComponent({ selector: 'x-server-panel', extends: 'section', templateUrl: './x.html', shadowRoot: { delegatesFocus: true } })(Panel, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
    initializers[0].call(Panel);

    expect(customElements.get('x-server-panel')).toBe(Panel);
  });

  it('rejects the options of the shadow root of a customized built-in element without a template, which has none', () => {
    class Panel extends customElementOf(HTMLElement) { }
    const initializers = new Array<Initializer>();
    const context = { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) };

    WebComponent({ selector: 'x-empty-panel', extends: 'section', shadowRoot: { delegatesFocus: true } })(Panel, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(() => initializers[0].call(Panel)).toThrow('Panel extends <section> without a template and declares shadowRoot: the element has no shadow root, which only a templateUrl gives it');
    expect(customElements.get('x-empty-panel')).toBeUndefined();
  });

  it('defines a customized built-in element on the tag it extends, storing the tag in the class metadata', () => {
    class CopyButton extends customElementOf(HTMLButtonElement) { }
    const metadata = {};
    const initializers = new Array<Initializer>();
    const context = { metadata, addInitializer: (initializer: Initializer) => initializers.push(initializer) };

    WebComponent({ selector: 'x-copy-button', extends: 'button' })(CopyButton, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
    initializers[0].call(CopyButton);

    expect(metadata).toEqual({ [INTERNAL_SELECTOR]: 'x-copy-button', [INTERNAL_EXTENDS]: 'button' });
    expect(customElements.get('x-copy-button')).toBe(CopyButton);
    expect(document.createElement('button', { is: 'x-copy-button' })).toBeInstanceOf(CopyButton);
  });

  it('makes form-associated a component declaring a host directive with a form callback, forwarding it the callbacks', () => {
    const calls = new Array<string>();
    class FormControl extends CustomDirective {
      public formResetCallback(): void {
        calls.push('reset');
      }
    }
    class Rating extends CustomElement { }
    const metadata = {};
    Object.defineProperty(Rating, Symbol.for('Symbol.metadata'), { value: metadata });

    decorate('x-form-rating', Rating, metadata, [FormControl]);

    expect((Rating as unknown as { formAssociated: boolean }).formAssociated).toBe(true);
    (document.createElement('x-form-rating') as unknown as { formResetCallback(): void }).formResetCallback();
    expect(calls).toEqual(['reset']);
  });

  it('rejects a customized built-in element declaring static formAssociated = true, which the browser cannot give internals', () => {
    class FormButton extends customElementOf(HTMLButtonElement) {
      public static formAssociated = true;
    }
    const initializers = new Array<Initializer>();
    const context = { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) };

    WebComponent({ selector: 'x-form-button', extends: 'button' })(FormButton, context as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    expect(() => initializers[0].call(FormButton)).toThrow('FormButton extends <button> and is form-associated (a host directive declaring a form callback, or a static formAssociated): a customized built-in element cannot be');
    expect(customElements.get('x-form-button')).toBeUndefined();
  });

  it('leaves the selector to the component defining it when another component declares it, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    class Version1 extends CustomElement { }
    class Version2 extends CustomElement { }
    decorate('x-duplicated', Version1);

    decorate('x-duplicated', Version2);

    expect(customElements.get('x-duplicated')).toBe(Version1);
    expect(warn).toHaveBeenCalledWith('<x-duplicated> is already defined by Version1: Version2 is not defined globally, use it through a scope (createScope)');
    warn.mockRestore();
  });

  it('defines again a class of the file of the one defined, as the development server evaluates it again', () => {
    const define = vi.spyOn(customElements, 'define').mockImplementation(() => undefined);
    const get = vi.spyOn(customElements, 'get').mockReturnValue(class extends CustomElement {
      public static readonly [DEV_SOURCE] = '/src/x.ts';
    });
    class Reevaluated extends CustomElement {
      public static readonly [DEV_SOURCE] = '/src/x.ts';
    }

    decorate('x-reevaluated', Reevaluated);

    expect(define).toHaveBeenCalledWith('x-reevaluated', Reevaluated);
    define.mockRestore();
    get.mockRestore();
  });

  it.each([[true, 1], [false, 0]])('compares the files of the classes in production on the server alone (server: %s)', async (server, times) => {
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.stubGlobal('__XAENDAR_SERVER__', server);
    vi.resetModules();
    const { WebComponent: ProductionWebComponent } = await import('./web-component.decorator');
    const { CustomElement: ProductionElement } = await import('../../models/custom-element/custom-element');
    class Defined extends ProductionElement {
      public static readonly [DEV_SOURCE] = '/src/x.ts';
    }
    class Reevaluated extends ProductionElement {
      public static readonly [DEV_SOURCE] = '/src/x.ts';
    }
    const define = vi.spyOn(customElements, 'define').mockImplementation(() => undefined);
    const get = vi.spyOn(customElements, 'get').mockReturnValue(Defined);
    const initializers = new Array<Initializer>();
    ProductionWebComponent({ selector: 'x-production-reevaluated', templateUrl: './x.html' })(Reevaluated, { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) } as unknown as ClassDecoratorContext<Constructor<CustomElement>>);

    initializers[0].call(Reevaluated);

    expect(define).toHaveBeenCalledTimes(times);
    vi.unstubAllGlobals();
    define.mockRestore();
    get.mockRestore();
  });

  it('throws when the same class is defined twice, as the registry does', () => {
    class Twice extends CustomElement { }
    decorate('x-twice', Twice);

    expect(() => decorate('x-twice-again', Twice)).toThrow();
  });

  it('leaves the selector without a warning in production', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    const { WebComponent: ProductionWebComponent } = await import('./web-component.decorator');
    const { CustomElement: ProductionElement } = await import('../../models/custom-element/custom-element');
    const register = (klass: Constructor<CustomElement>): void => {
      const initializers = new Array<Initializer>();
      ProductionWebComponent({ selector: 'x-production', templateUrl: './x.html' })(klass, { metadata: {}, addInitializer: (initializer: Initializer) => initializers.push(initializer) } as unknown as ClassDecoratorContext<Constructor<CustomElement>>);
      initializers[0].call(klass);
    };
    register(class extends ProductionElement { });

    register(class extends ProductionElement { });

    expect(warn).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    warn.mockRestore();
  });
});
