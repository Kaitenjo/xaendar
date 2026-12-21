import { describe, expect, it, vi } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { defineExtension } from '../../../extension/utils/define-extension/define-extension.utils';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import { EXTENSION_API_VERSION } from '../../../costants/extension-api-version.constant';
import { TemplateError } from '../../../models/template-error/template-error.model';
import type { ElementNode } from '../../types/nodes/element-node.type';

/**
 * An extension reserving `tip`: it takes the attribute `tip` of an element into its data, and wants the content of the
 * elements marked to hold text.
 */
const tipExtension = (overrides: Partial<NonNullable<CompilerExtension['element']>> = {}): CompilerExtension => defineExtension({
  name: '@acme/tip',
  apiVersion: EXTENSION_API_VERSION,
  element: {
    names: ['tip'],
    attributes: ({ attributes }) => {
      const tip = attributes.find(({ name }) => name === 'tip');
      if (!tip) {
        return undefined;
      }

      attributes.splice(attributes.indexOf(tip), 1);
      return { tip: tip.value };
    },
    content: ({ tagName, nameSpan, children, data }) => {
      if (!children.length) {
        throw new Error(`<${tagName}> has a ${JSON.stringify(data)} and no content`, { cause: nameSpan });
      }
    },
    ...overrides
  }
});

const parse = (template: string, ...extensions: CompilerExtension[]) => parseTemplate(template, createRegistry(extensions)) as ElementNode[];

describe('the element functions of an extension', () => {
  it('take the attributes they reserve out of the attributes of the element, into the data it keeps under their name', () => {
    const [element] = parse('<p tip="hello" class="a">x</p>', tipExtension());

    expect(element.attributes.map(({ name }) => name)).toEqual(['class']);
    expect(element.extensions).toEqual({ '@acme/tip': { tip: 'hello' } });
  });

  it('leave an element they take nothing from without data, whose attributes stay as written', () => {
    const [element] = parse('<p title="a">x</p>', tipExtension());

    expect(element.extensions).toBeUndefined();
    expect(element.attributes.map(({ name }) => name)).toEqual(['title']);
  });

  it('see the tag name, the attributes and the conditional bindings of the element', () => {
    const attributes = vi.fn();

    parse('<my-card tip="a" @if (a) { title="x" }>y</my-card>', tipExtension({ attributes }));

    expect(attributes).toHaveBeenCalledWith({
      tagName: 'my-card',
      attributes: [expect.objectContaining({ name: 'tip' })],
      conditionalBindings: [expect.objectContaining({ branches: expect.any(Array) })]
    });
  });

  it('give the next extension the attributes the first one left', () => {
    const second = defineExtension({
      name: '@acme/second',
      apiVersion: EXTENSION_API_VERSION,
      element: { names: ['other'], attributes: ({ attributes }) => attributes.map(({ name }) => name) }
    });

    const [element] = parse('<p tip="a" other="b" class="c">x</p>', tipExtension(), second);

    expect(element.extensions).toEqual({ '@acme/tip': { tip: 'a' }, '@acme/second': ['other', 'class'] });
  });

  it('check the content of an element they took data from once parsed, a self-closing tag included', () => {
    const content = vi.fn();

    parse('<p tip="a"><b>x</b> y</p><br tip="b" />', tipExtension({ content }));

    expect(content).toHaveBeenCalledTimes(2);
    expect(content).toHaveBeenNthCalledWith(1, { tagName: 'p', nameSpan: { start: 1, end: 2 }, children: [expect.objectContaining({ tagName: 'b' }), expect.objectContaining({ value: ' y' })], data: { tip: 'a' } });
    expect(content).toHaveBeenNthCalledWith(2, expect.objectContaining({ tagName: 'br', children: [], data: { tip: 'b' } }));
  });

  it('check no content of an element they took nothing from', () => {
    const content = vi.fn();

    parse('<p>x</p>', tipExtension({ content }));

    expect(content).not.toHaveBeenCalled();
  });

  it('reject what they find, on the span they give', () => {
    const template = '<p tip="a"></p>';

    try {
      parse(template, tipExtension());
    } catch (error) {
      expect(error).toBeInstanceOf(TemplateError);
      expect((error as TemplateError).message).toContain('<p> has a {"tip":"a"} and no content');
      expect((error as TemplateError).span).toEqual({ start: 1, end: 2 });
      return;
    }

    expect.unreachable();
  });

  it('are optional: an extension giving only one of them, or only names, is read as well', () => {
    const [onlyContent] = parse('<p tip="a">x</p>', tipExtension({ attributes: undefined }));
    const [onlyNames] = parse('<p tip="a">x</p>', tipExtension({ attributes: undefined, content: undefined }));

    expect(onlyContent.extensions).toBeUndefined();
    expect(onlyNames.extensions).toBeUndefined();
    expect(onlyNames.attributes.map(({ name }) => name)).toEqual(['tip']);
  });

  it('leave the content function of an extension that took nothing uncalled, whatever the other ones took', () => {
    const content = vi.fn();
    const second = defineExtension({ name: '@acme/second', apiVersion: EXTENSION_API_VERSION, element: { content } });

    parse('<p tip="a">x</p>', tipExtension(), second);

    expect(content).not.toHaveBeenCalled();
  });

  it('see a <template> declaring a template, which keeps no data', () => {
    const attributes = vi.fn(() => 'data');

    const [declaration] = parse('<template row() title="x">y</template>', tipExtension({ attributes }));

    expect(attributes).toHaveBeenCalledWith(expect.objectContaining({ tagName: 'template' }));
    expect(declaration).not.toHaveProperty('extensions');
  });

  it('do not change the template of a compilation without the extension', () => {
    const [element] = parse('<p tip="a">x</p>');

    expect(element.extensions).toBeUndefined();
    expect(element.attributes.map(({ name }) => name)).toEqual(['tip']);
  });
});
