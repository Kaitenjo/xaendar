// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { HostAttribute } from '../../decorators/host-attribute/host-attribute.decorator';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { _scope, EMPTY_LAYOUT } from '../context/context.util';
import { _bindHost } from '../host-bindings/host-bindings.util';
import type { RenderElementAttributeTemplateValue } from '../../types/render-element-attribute-template-value.type';
import { _removeAttribute, _setExpressionProperty, _setProperty } from '../render-element/render-element.util';
import { _attributeValue, writeAttribute } from './write-attribute.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * The values of a binding the tests write.
 */
const VALUES: readonly unknown[] = [null, undefined, true, false, 'text'];

/**
 * An attribute of each kind: a boolean or plain one, an `aria-*` one, an enumerated one.
 */
const NAMES: readonly string[] = ['hidden', 'aria-expanded', 'draggable'];

/**
 * Writes a value through a binding of a template, returning the attribute the element holds.
 */
function throughTemplate(name: string, value: unknown): string | null {
  const element = document.createElement('div');
  const attribute: RenderElementAttributeTemplateValue = { name, value: () => value, setter: _setProperty };
  _setExpressionProperty(_scope(null, EMPTY_LAYOUT), element, attribute);
  return element.getAttribute(name);
}

/**
 * Writes a value through a `@HostAttribute` of a directive, returning the attribute its host element holds.
 */
function throughHostAttribute(name: string, value: unknown): string | null {
  const metadata: DecoratorMetadataObject = {};
  (HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'member', static: false, metadata, access: { get: () => value } });
  const Klass = class extends CustomDirective { };
  Object.defineProperty(Klass, Symbol.for('Symbol.metadata'), { value: metadata });
  const element = document.createElement('div');
  _bindHost(new Klass(), element, _scope(null, EMPTY_LAYOUT));
  return element.getAttribute(name);
}

describe('_attributeValue', () => {
  it('removes the attribute for null and undefined, whatever the attribute', () => {
    for (let i = 0; i < NAMES.length; i++) {
      expect(_attributeValue(NAMES[i], null)).toBeNull();
      expect(_attributeValue(NAMES[i], undefined)).toBeNull();
    }
  });

  it('adds an attribute empty for true and removes it for false', () => {
    expect(_attributeValue('hidden', true)).toBe('');
    expect(_attributeValue('hidden', false)).toBeNull();
    expect(_attributeValue('title', false)).toBeNull();
  });

  it('writes true and false as text on an aria-* attribute and on an enumerated one', () => {
    expect(_attributeValue('aria-expanded', true)).toBe('true');
    expect(_attributeValue('aria-expanded', false)).toBe('false');
    expect(_attributeValue('ARIA-Hidden', false)).toBe('false');
    expect(_attributeValue('draggable', false)).toBe('false');
    expect(_attributeValue('spellcheck', true)).toBe('true');
    expect(_attributeValue('contentEditable', false)).toBe('false');
    expect(_attributeValue('writingsuggestions', false)).toBe('false');
  });

  it('writes any other value with String', () => {
    expect(_attributeValue('title', 'text')).toBe('text');
    expect(_attributeValue('tabindex', 0)).toBe('0');
    expect(_attributeValue('aria-valuenow', 3)).toBe('3');
    expect(_attributeValue('title', { toString: () => 'object' })).toBe('object');
  });
});

describe('writeAttribute', () => {
  it('writes the value only when it differs, removing the attribute for the values that remove it', () => {
    const element = document.createElement('div');
    const setAttribute = vi.spyOn(element, 'setAttribute');

    writeAttribute(element, 'aria-expanded', false);
    writeAttribute(element, 'aria-expanded', 'false');
    expect(setAttribute).toHaveBeenCalledOnce();
    expect(element.getAttribute('aria-expanded')).toBe('false');

    writeAttribute(element, 'aria-expanded', null);
    expect(element.hasAttribute('aria-expanded')).toBe(false);
  });

  it('writes xlink: and xml: attributes of an element of an <svg> or of a <math> in their namespace, as the HTML parser does', () => {
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    const math = document.createElementNS('http://www.w3.org/1998/Math/MathML', 'mi');
    const div = document.createElement('div');
    const setAttributeNS = vi.spyOn(Element.prototype, 'setAttributeNS');
    try {
      writeAttribute(use, 'xlink:href', '#icon');
      writeAttribute(math, 'xml:lang', 'en');
      writeAttribute(use, 'href', '#other');
      writeAttribute(div, 'xml:lang', 'en');

      expect(setAttributeNS.mock.calls).toEqual([
        ['http://www.w3.org/1999/xlink', 'xlink:href', '#icon'],
        ['http://www.w3.org/XML/1998/namespace', 'xml:lang', 'en']
      ]);
    } finally {
      setAttributeNS.mockRestore();
    }

    expect(use.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#icon');
    expect(use.getAttribute('href')).toBe('#other');
    writeAttribute(use, 'xlink:href', null);
    expect(use.hasAttribute('xlink:href')).toBe(false);
  });

  it('writes the same attribute in a template and through @HostAttribute, for every value and every kind of attribute', () => {
    const expected: Record<string, Array<string | null>> = {
      'hidden': [null, null, '', null, 'text'],
      'aria-expanded': [null, null, 'true', 'false', 'text'],
      'draggable': [null, null, 'true', 'false', 'text']
    };

    for (let i = 0; i < NAMES.length; i++) {
      const name = NAMES[i];
      expect(VALUES.map(value => throughTemplate(name, value))).toEqual(expected[name]);
      expect(VALUES.map(value => throughHostAttribute(name, value))).toEqual(expected[name]);
    }
  });

  it.each(['video', 'audio'])('mutes a <%s> being created with its attribute, and writes only the attribute from then on', name => {
    const media = document.createElement(name) as HTMLMediaElement;
    // The property of happy-dom reflects the attribute, the one of the browsers does not
    Object.defineProperty(media, 'muted', { value: false, writable: true });

    writeAttribute(media, 'controls', true);
    expect(media.muted).toBe(false);

    writeAttribute(media, 'muted', true);
    expect([media.hasAttribute('muted'), media.muted]).toEqual([true, true]);

    document.createElement('div').append(media);
    writeAttribute(media, 'muted', false);
    expect([media.hasAttribute('muted'), media.muted]).toEqual([false, true]);

    // The person watching turned the sound on
    media.muted = false;
    writeAttribute(media, 'muted', true);
    expect([media.hasAttribute('muted'), media.muted]).toEqual([true, false]);
  });

  it('writes no property for the muted attribute of another element', () => {
    const element = document.createElement('x-player') as HTMLElement & { muted?: boolean };

    writeAttribute(element, 'muted', true);
    expect(element.getAttribute('muted')).toBe('');
    expect(element.muted).toBeUndefined();
  });

  it('leaves the sound of a <video> as it is when the branch muting it goes', () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const video = document.createElement('video');
    Object.defineProperty(video, 'muted', { value: false, writable: true });
    const attribute: RenderElementAttributeTemplateValue = { name: 'muted', value: () => true, setter: _setProperty };
    _setExpressionProperty(context, video, attribute);
    document.createElement('div').append(video);

    _removeAttribute(context, video, attribute);
    expect([video.hasAttribute('muted'), video.muted]).toEqual([false, true]);
  });
});
