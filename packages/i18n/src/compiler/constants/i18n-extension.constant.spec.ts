import { compile, createRegistry, type ContextCache } from '@xaendar/compiler';
import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import { describe, expect, it, vi } from 'vitest';
import { I18N_EXTENSION_NAME } from './i18n-extension-name.constant';
import { i18nExtension } from './i18n-extension.constant';

const component = { type: 'component', selector: 'a-b', className: 'AB', modulePath: '/base/a-b.ts', properties: new Map(), events: new Map() };
const createCache = () => ({ getOrInsert: vi.fn(async () => component as never), getImport: vi.fn(async () => component as never), set: vi.fn() }) satisfies ContextCache;
const registry = createRegistry([i18nExtension]);
const marked = '<h1 i18n="a|b@@c">Hello, { name() }!</h1><button i18n.title="Close it" title="Close" type="button" i18n>Go <b>on</b></button><a-b i18n.title="d" title="x"><i i18n>Text</i></a-b>';
const plain = '<h1>Hello, { name() }!</h1><button title="Close" type="button">Go <b>on</b></button><a-b title="x"><i>Text</i></a-b>';

describe('i18nExtension', () => {
  it('is the extension named after the package, reserving the i18n attribute', () => {
    expect(i18nExtension.name).toBe(I18N_EXTENSION_NAME);
    expect(I18N_EXTENSION_NAME).toBe('@xaendar/i18n');
    expect(registry.findReservedAttributeName('I18N.title')).toBe('I18N');
  });

  it('compiles a template with the markers as the same template without them, for the browser', async () => {
    const { javascript, typescript } = await compile(marked, { baseDir: '/base', signals: ['name'], customElements: ['a-b'], cache: createCache(), extensions: registry });
    const expected = await compile(plain, { baseDir: '/base', signals: ['name'], customElements: ['a-b'], cache: createCache(), extensions: registry });

    expect(javascript).toBe(expected.javascript);
    expect(typescript.text).toBe(expected.typescript.text);
  });

  it('compiles a template with the markers as the same template without them, for the server', async () => {
    const options = { signals: ['name'], cache: createCache(), extensions: registry };

    expect(await compileServer(marked, options)).toBe(await compileServer(plain, options));
  });

  it('reports what the parser rejects as a diagnostic of the template', async () => {
    const { diagnostics, client } = await compileWith([i18nExtension], '<p i18n.title>Hello</p>');

    expect(client).toBeUndefined();
    expect(diagnostics).toEqual([expect.objectContaining({ message: expect.stringContaining('i18n.title marks the attribute title, which <p> does not write') })]);
  });

  it('compiles the same template for both sides through the testing helper', async () => {
    const { client, server, diagnostics } = await compileWith([i18nExtension], '<h1 i18n>Hello, { name() }!</h1>', { signals: ['name'], server: compileServer });
    const expected = await compileWith([i18nExtension], '<h1>Hello, { name() }!</h1>', { signals: ['name'], server: compileServer });

    expect(diagnostics).toEqual([]);
    expect(client).toBe(expected.client);
    expect(server).toBe(expected.server);
  });
});
