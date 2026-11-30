// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { MATHML_NS, SVG_NS } from '../../costants';
import { closeTryScope, openTryScope } from '../try-scope/try-scope.util';
import { _createElement, _createMATHMLElement, _createSVGElement, createNamespacedElement } from './create-element.util';

const HTML_NS = 'http://www.w3.org/1999/xhtml';

describe('createNamespacedElement', () => {
  it('creates an element in the namespace the constant of the element names, HTML when it names none', () => {
    expect(createNamespacedElement('a', undefined).namespaceURI).toBe(HTML_NS);
    expect(createNamespacedElement('a', 1).namespaceURI).toBe(SVG_NS);
    expect(createNamespacedElement('mi', 2).namespaceURI).toBe(MATHML_NS);
  });

  it('creates an HTML element with the selector of the customized built-in element it is', () => {
    expect(createNamespacedElement('button', undefined, 'x-namespaced-button').getAttribute('is')).toBe('x-namespaced-button');
  });

  it('constructs an HTML custom element through _createElement, so that a @try catches the error of its constructor', () => {
    const failure = new Error('constructor');
    customElements.define('x-namespaced-failing', class extends HTMLElement {
      constructor() {
        super();
        throw failure;
      }
    });
    const scope = openTryScope();

    try {
      expect(() => createNamespacedElement('x-namespaced-failing', undefined)).toThrow(failure);
    } finally {
      closeTryScope(scope);
    }
  });
});

describe('element factories', () => {
  it('creates an HTML element', () => {
    expect(_createElement('section').tagName).toBe('SECTION');
  });

  it('constructs a custom element defined by its class in the content of a @try, so that the error of its constructor is thrown', () => {
    const failure = new Error('constructor');
    let fails = false;
    class Failing extends HTMLElement {
      constructor() {
        super();
        if (fails) {
          throw failure;
        }
      }
    }
    customElements.define('x-factory-failing', Failing);
    const create = vi.spyOn(document, 'createElement');
    const scope = openTryScope();

    try {
      expect(_createElement('x-factory-failing')).toBeInstanceOf(Failing);
      expect(_createElement('x-factory-undefined').localName).toBe('x-factory-undefined');
      fails = true;
      expect(() => _createElement('x-factory-failing')).toThrow(failure);
    } finally {
      closeTryScope(scope);
    }

    expect(create.mock.calls).toEqual([['x-factory-undefined']]);
    create.mockRestore();
  });

  it('creates a customized built-in element with its selector as is, and writes the is attribute', () => {
    class Copy extends HTMLButtonElement { }
    customElements.define('x-factory-copy', Copy, { extends: 'button' });

    const element = _createElement('button', 'x-factory-copy');

    expect(element).toBeInstanceOf(Copy);
    expect(element.localName).toBe('button');
    expect(element.getAttribute('is')).toBe('x-factory-copy');
  });

  it('constructs a customized built-in element by its class in the content of a @try, writing the is attribute', () => {
    class Constructed extends HTMLInputElement { }
    customElements.define('x-factory-constructed', Constructed, { extends: 'input' });
    const create = vi.spyOn(document, 'createElement');
    const scope = openTryScope();

    try {
      const element = _createElement('input', 'x-factory-constructed');

      expect(element).toBeInstanceOf(Constructed);
      expect(element.getAttribute('is')).toBe('x-factory-constructed');
      expect(_createElement('li', 'x-factory-not-defined').getAttribute('is')).toBe('x-factory-not-defined');
    } finally {
      closeTryScope(scope);
    }

    expect(create.mock.calls).toEqual([['li', { is: 'x-factory-not-defined' }]]);
    create.mockRestore();
  });

  it('creates an element of a scope with the registry of the scope', () => {
    const registry = { get: () => undefined } as unknown as CustomElementRegistry;
    const createElement = vi.spyOn(document, 'createElement');

    const element = createNamespacedElement('acme-button', undefined, undefined, registry);

    expect(createElement).toHaveBeenCalledWith('acme-button', { customElementRegistry: registry });
    expect(element.localName).toBe('acme-button');
    createElement.mockRestore();
  });

  it('creates an element of a scope with its registry in the content of a @try, when the scope does not define its tag', () => {
    const registry = { get: () => undefined } as unknown as CustomElementRegistry;
    const createElement = vi.spyOn(document, 'createElement');
    const scope = openTryScope();

    try {
      _createElement('acme-plain', undefined, registry);
    } finally {
      closeTryScope(scope);
    }

    expect(createElement).toHaveBeenCalledWith('acme-plain', { customElementRegistry: registry });
    createElement.mockRestore();
  });

  it('throws the error the constructor of a component of a scope reports while created in the content of a @try', () => {
    const failure = new Error('scoped constructor');
    const registry = { get: () => class { } } as unknown as CustomElementRegistry;
    const createElement = vi.spyOn(document, 'createElement').mockImplementation(() => {
      const event = new ErrorEvent('error', { error: failure, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      return document.createElementNS(HTML_NS, 'span') as HTMLElement;
    });
    const scope = openTryScope();

    try {
      expect(() => _createElement('acme-failing', undefined, registry)).toThrow(failure);
      createElement.mockImplementation(() => document.createElementNS(HTML_NS, 'acme-working') as HTMLElement);
      expect(_createElement('acme-working', undefined, registry).localName).toBe('acme-working');
    } finally {
      closeTryScope(scope);
      createElement.mockRestore();
    }
  });

  it('stops listening to the errors of window when the creation of an element of a scope throws', () => {
    const failure = new Error('creation');
    const registry = { get: () => class { } } as unknown as CustomElementRegistry;
    const removeEventListener = vi.spyOn(window, 'removeEventListener');
    const createElement = vi.spyOn(document, 'createElement').mockImplementation(() => {
      throw failure;
    });
    const scope = openTryScope();

    try {
      expect(() => _createElement('acme-throwing', undefined, registry)).toThrow(failure);
    } finally {
      closeTryScope(scope);
      createElement.mockRestore();
    }

    expect(removeEventListener).toHaveBeenCalledWith('error', expect.any(Function));
    removeEventListener.mockRestore();
  });

  it('creates an SVG element in the SVG namespace', () => {
    expect(_createSVGElement('circle').namespaceURI).toBe(SVG_NS);
  });

  it('creates a MathML element in the MathML namespace', () => {
    expect(_createMATHMLElement('mi').namespaceURI).toBe(MATHML_NS);
  });
});
