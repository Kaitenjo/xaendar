import { compile, createRegistry, formatTemplate, getKeywordContext, parseTemplate, type ContextCache, type ExtensionNode } from '@xaendar/compiler';
import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import * as typescript from 'typescript';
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

describe('the @plural and @select blocks of i18nExtension', () => {
  const options = { indent: '  ', indentWidth: 2, printWidth: 80 };
  const template = '@plural (count()) { @one { One } @other { Many } }\n@select (name()) { @case (\'a\') { A } @other { B } }';

  it('does not know them without the extension, as any other keyword', async () => {
    await expect(compile(template, { signals: ['count', 'name'], cache: createCache() })).rejects.toThrow('Unknown flow-control keyword');
    await expect(compileServer(template, { signals: ['count', 'name'], cache: createCache() })).rejects.toThrow('Unknown flow-control keyword');
    expect(() => parseTemplate('@one { }', registry)).toThrow('@one must be written between the braces of a @plural');
  });

  it('compiles for both sides, which the diagnostics of the template do not object to', async () => {
    const { client, server, diagnostics } = await compileWith([i18nExtension], template, { signals: ['count', 'name'], server: compileServer });

    expect(diagnostics).toEqual([]);
    expect(client).toContain('_switch(root, context, null, plural0$plural);');
    expect(server).toContain('plural0$selector.call(this, context)');
    expect(client).toContain('import { pluralCategory as _pluralCategory } from \'@xaendar/i18n\';');
    expect(server).toContain('import { pluralCategory as _pluralCategory } from \'@xaendar/i18n\';');
  });

  it('imports the runtime of the package for a @plural only', async () => {
    const select = '@select (name()) { @other { B } }';

    expect((await compileWith([i18nExtension], select, { signals: ['name'], server: compileServer })).client).not.toContain('@xaendar/i18n');
    expect((await compileWith([i18nExtension], select, { signals: ['name'], server: compileServer })).server).not.toContain('@xaendar/i18n');
    expect((await compileWith([i18nExtension], '<p i18n>x</p>', { server: compileServer })).server).not.toContain('@xaendar/i18n');
  });

  it('counts as interactive, the selection reading the locale', () => {
    const [plural, select] = parseTemplate('@plural (3) { @other { x } }\n@select (\'a\') { @other { y } }', registry) as ExtensionNode[];

    expect(registry.isInteractive(plural)).toBe(true);
    expect(registry.isInteractive(select)).toBe(true);
  });

  describe('the editor', () => {
    const context = (source: string) => getKeywordContext(source, source.length, registry);
    const at = (source: string) => context(source)?.extensions;

    it('proposes the blocks in the content, with their snippet', () => {
      const proposals = at('<p></p>\n@');

      expect(proposals?.map(({ keyword }) => keyword)).toEqual(['plural', 'select']);
      expect(proposals?.find(({ keyword }) => keyword === 'plural')).toMatchObject({ detail: expect.any(String), insert: 'plural (${1:count}) {\n\t@one { $2 }\n\t@other { $3 }\n}' });
      expect(proposals?.find(({ keyword }) => keyword === 'select')?.insert).toBe('select (${1:value}) {\n\t@case (\'${2:key}\') { $3 }\n\t@other { $4 }\n}');
    });

    it('proposes the branches between the braces of the block, the case and the ones it does not write yet', () => {
      expect(at('@plural (n) { @one { } @')?.map(({ keyword }) => keyword)).toEqual(['zero', 'two', 'few', 'many', 'other']);
      expect(context('@plural (n) { @one { } @')?.keywords).toEqual(['case']);
      expect(at('@select (n) { @case (\'a\') { } @')?.map(({ keyword }) => keyword)).toEqual(['other']);
      expect(context('@select (n) { @case (\'a\') { } @other { } @')).toMatchObject({ keywords: ['case'], extensions: [] });
      expect(at('@plural (n) { @')?.every(({ detail }) => detail)).toBe(true);
    });

    it('formats them as a @switch: the branches one under another', () => {
      expect(formatTemplate('@plural(count()){@case(0){None}@one{One}@other{Many <b>x</b>}}', options, registry)).toBe([
        '@plural (count()) {',
        '  @case (0) {None}',
        '  @one {One}',
        '  @other {Many <b>x</b>',
        '  }',
        '}',
        ''
      ].join('\n'));
      expect(formatTemplate('@plural(count()){@one{One}}', options)).toBeUndefined();
    });
  });
});

describe('the module transform of i18nExtension', () => {
  it('is listed by the registry for the tools transforming the modules of a project', () => {
    expect(registry.moduleTransforms.map(({ extension }) => extension)).toEqual([I18N_EXTENSION_NAME]);
  });

  it('replaces the msg of a module as the catalog translates it, through the registry as a tool runs it', () => {
    const [{ transformModule }] = registry.moduleTransforms;
    const result = transformModule({ code: 'import { msg } from \'@xaendar/i18n\';\nexport const a = msg({ id: \'a\' })`Hello, ${name}!`;', fileName: 'a.ts' }, { options: { locale: 'it', catalog: { a: 'Ciao, {name}!' } }, typescript, report: vi.fn() });

    expect(result?.code).toBe('import { msg } from \'@xaendar/i18n\';\nexport const a = `Ciao, ${(name) ?? \'\'}!`;');
    expect(result?.map).toMatchObject({ version: 3, sources: ['a.ts'] });
  });
});
