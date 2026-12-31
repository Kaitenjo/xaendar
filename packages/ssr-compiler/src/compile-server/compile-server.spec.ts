import type { ContextCache } from '@xaendar/compiler';
import { ASTNodeType, createRegistry } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { describe, expect, it, vi } from 'vitest';
import { compileServer } from './compile-server';

/**
 * A cache resolving every import to a symbol of the same module.
 */
const createCache = () => ({
  getImport: vi.fn(async () => ({ type: 'symbol' as const, modulePath: '/src/format.ts', reactive: false }))
}) as unknown as ContextCache & { getImport: ReturnType<typeof vi.fn> };

describe('compileServer', () => {
  it('compiles a template into the code rendering it on the server', async () => {
    const code = await compileServer('<p>{ title() }</p>', { signals: ['title'], cache: createCache() });

    expect(code).toContain('out.push(\'<p><!---->\' + _escapeText(this.title()) + \'</p>\');');
  });

  it('writes i18n and i18n.title as ordinary attributes without an extension', async () => {
    const code = await compileServer('<h1 i18n="a|b@@c" i18n.title="d" title="x">Hello</h1>', { signals: [], cache: createCache() });

    expect(code).toContain('i18n="a|b@@c" i18n.title="d" title="x"');
  });

  it('checks the URLs bound to the attributes holding one, on the elements written inline and by the runtime', async () => {
    const template = '<a href="{ link }" title="{ hint }" attr.formaction="{ link }"></a><a style.top="{ top }" href="{ link }"></a>';
    const code = await compileServer(template, { signals: [], cache: createCache() });

    expect(code).toContain('_ssrAttribute(\'href\', _checkLinkUrl(\'href\', this.link))');
    expect(code).toContain('_ssrAttribute(\'formaction\', _checkLinkUrl(\'formaction\', this.link))');
    expect(code).toContain('_ssrAttribute(\'title\', this.hint)');
    expect(code).toContain('{ name: \'href\', value: a1$href, setter: _setExpressionProperty, url: _checkLinkUrl }');
  });

  it('writes the scope of the elements and of the directives naming one, and leaves the shadow root without registry', async () => {
    const scope = { name: 'legacy', elements: [{ key: 'acme-button', imported: 'AcmeButton', local: 'AcmeButton', path: '@acme/v1', baseDir: '/src' }], directives: [{ key: 'tint', imported: 'Tint', local: 'Tint', path: '@acme/v1', baseDir: '/src' }] };
    const cache = {
      getImport: vi.fn(async (imported: string) => imported === 'old'
        ? { type: 'symbol', modulePath: '/src/scopes.ts', reactive: false, scope }
        : imported === 'AcmeButton'
          ? { type: 'component', className: 'AcmeButton', selector: 'acme-button', modulePath: '/v1/button.ts', properties: new Map(), events: new Map() }
          : { type: 'directive', className: 'Tint', selector: 'tint', modulePath: '/v1/tint.ts', properties: new Map(), events: new Map() })
    } as unknown as ContextCache;
    const template = '@import { old } from \'./scopes\';\n<legacy:acme-button></acme-button><p @@legacy:tint></p><p></p>';

    const code = await compileServer(template, { signals: [], templateDir: '/src', cache });

    expect(code).toContain('import { old as __import_old } from \'/src/scopes.ts\';');
    expect(code).toMatch(/tagName: 'acme-button',\s+scope: __import_old/);
    expect(code).toContain('{ selector: \'tint\', scope: __import_old }');
    expect(code).toContain('render.scoped = true;');
    expect(await compileServer('<p></p>', { signals: [], cache: createCache() })).not.toContain('render.scoped');
  });

  it('checks the origin of the URLs bound to the attributes loading a resource', async () => {
    const template = '<iframe src="{ page }"></iframe><iframe style.top="{ top }" src="{ page }"></iframe>';

    const code = await compileServer(template, { signals: [], cache: createCache() });
    expect(code).toContain('_ssrAttribute(\'src\', _checkUrl(\'src\', this.page, true))');
    expect(code).toContain('{ name: \'src\', value: iframe1$src, setter: _setExpressionProperty, url: _checkUrl, resource: true }');
  });

  it('writes an element with a style, static or bound, through the runtime, which moves it into the <style> of its tree', async () => {
    const code = await compileServer('<p style="color: red"></p><i style="{ layout }"></i><b title="b"></b>', { signals: [], cache: createCache() });

    expect(code).toContain('_ssrStartTag(out, context, p0$element);');
    expect(code).toContain('_ssrStartTag(out, context, i1$element);');
    expect(code).toContain('<b title="b"></b>');
    expect(code).not.toContain('style="');
  });

  it('writes nothing of the casts, which only the type-check reads', async () => {
    const code = await compileServer('<p title="{ title() as string }" (click)="pick($event as MouseEvent)">{ count() as number }</p>', { signals: ['title', 'count'], cache: createCache() });

    expect(code).not.toContain(' as ');
    expect(code).toContain('_escapeText(this.count())');
  });

  it('resolves the symbols the template imports relative to its directory, importing the ones an expression reads', async () => {
    const cache = createCache();
    const code = await compileServer('@import { format } from \'./format\';\n<p>{ format(1) }</p>', { signals: [], templateDir: '/src', cache });

    expect(cache.getImport).toHaveBeenCalledWith('format', 'format', '/src', './format');
    expect(code).toContain('import { format as __import_format } from \'/src/format.ts\';');
    expect(code).toContain('_escapeText(__import_format(1))');
  });

  it('writes the components the template imports rendering only in the browser through _ssrClientComponent', async () => {
    const metadata = { type: 'component', selector: 'x-map', clientOnly: {}, properties: new Map() };
    const other = { type: 'component', selector: 'x-card', properties: new Map() };
    const directive = { type: 'directive', selector: 'tip', properties: new Map() };
    const exportsByName: Record<string, unknown> = { Map: metadata, Card: other, Tip: directive };
    const cache = { getImport: vi.fn(async (imported: string) => exportsByName[imported]) } as unknown as ContextCache;
    const code = await compileServer('@import { Map } from \'./map\';\n@import { Card } from \'./card\';\n@import { Tip } from \'./tip\';\n<x-map></x-map><x-card></x-card>', { signals: [], templateDir: '/src', cache });

    expect(code).toContain('const x_map3$element = { tagName: \'x-map\' };');
    expect(code).toContain('_ssrClientComponent(out, context, x_map3$element, x_map3$client);');
    expect(code).toContain('const x_card4$element = { tagName: \'x-card\' };');
    expect(code).toContain('_ssrComponent(out, context, x_card4$element);');
  });

  it('reads every name from the component without the directory of the template', async () => {
    const cache = createCache();
    const code = await compileServer('@import { format } from \'./format\';\n<p>{ format(1) }</p>', { signals: [], cache });

    expect(cache.getImport).not.toHaveBeenCalled();
    expect(code).toContain('_escapeText(this.format(1))');
  });
});

describe('compileServer with extensions', () => {
  it('compiles the nodes of the extensions given, with their functions for the server', async () => {
    const code = await compileServer('@bang 2;', { signals: [], cache: createCache(), extensions: createRegistry([fakeExtension]) });

    expect(code).toContain('out.push(\'!!\')');
  });

  it('rejects the nodes of an extension it is not given', async () => {
    await expect(compileServer('@bang 2;', { signals: [], cache: createCache() })).rejects.toThrow('Unknown flow-control keyword');
  });
});

describe('compileServer with the transform of an extension', () => {
  const extensions = createRegistry([{
    name: '@acme/a',
    apiVersion: 1,
    transform: (ast, { options, report }) => {
      report({ message: 'careful', span: { start: 0, end: 1 } });
      (ast[0] as { children: unknown[] }).children = [{ type: ASTNodeType.Text, value: (options as { text: string }).text, span: { start: 0, end: 0 } }];
      return ast;
    }
  }]);

  it('writes the code from the nodes the transform returns, given the options of the extension, and reports its warnings', async () => {
    const onWarning = vi.fn();
    const code = await compileServer('<p>x</p>', { signals: [], cache: createCache(), extensions, extensionOptions: { '@acme/a': { text: 'translated' } }, onWarning });

    expect(code).toContain('<p>translated</p>');
    expect(onWarning).toHaveBeenCalledWith({ message: 'careful', span: { start: 0, end: 1 } });
  });

  it('writes the template as written without an entry for the extension', async () => {
    expect(await compileServer('<p>x</p>', { signals: [], cache: createCache(), extensions })).toContain('<p>x</p>');
  });
});
