import { afterEach, describe, expect, it, vi } from 'vitest';
import { TemplateError } from '../models/template-error/template-error.model';
import { Parser } from '../parser/parser/parser';
import { ASTNode } from '../parser/types/ast.type';
import { ASTNodeType } from '../parser/types/node.enum';
import type { ContextCache } from '../types/context-cache.type';
import type { ImportedSymbol } from '../types/imported-symbol.type';
import { compile, parseTemplate, transformTemplate, typeCheckTemplate, typeCheckTemplateTolerant } from './compile';
import type { CompilerExtension } from '../extension/types/compiler-extension.type';
import type { ElementNode } from '../parser/types/nodes/element-node.type';
import { createRegistry } from '../extension/utils/create-registry/create-registry.utils';
import { fakeExtension } from '../testing/fake-extension/fake-extension.constant';

const component = { type: 'component', selector: 'a-b', className: 'AB', modulePath: '/base/a-b.ts', properties: new Map(), events: new Map() };
const createCache = () => ({ getOrInsert: vi.fn(async () => component as never), getImport: vi.fn(async () => component as never), set: vi.fn() }) satisfies ContextCache;

/**
 * A cache resolving every import as a symbol of `/base/utils.ts`, reactive for the given names.
 */
const createSymbolCache = (...reactive: string[]) => ({
  ...createCache(),
  getImport: vi.fn(async (imported: string): Promise<ImportedSymbol> => ({ type: 'symbol', modulePath: '/base/utils.ts', reactive: reactive.includes(imported) }))
}) satisfies ContextCache;

describe('compile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads i18n and i18n.title as ordinary attributes, and i18n as the name of an input, without an extension', async () => {
    const cache = { ...createCache(), getOrInsert: vi.fn(async () => ({ ...component, properties: new Map([['i18n', { name: 'i18n' }]]) }) as never) };
    const template = '<h1 i18n="a|b@@c" i18n.title="d" title="x">Hello</h1><a-b i18n="{ mode }"></a-b>';

    const code = await compile(template, { signals: ['mode'], customElements: ['a-b'], cache });

    // The attributes of the heading are written as any other, the binding of the component is an input
    expect(code).toContain("statics: ['i18n', 'a|b@@c', 'i18n.title', 'd', 'title', 'x']");
    expect(code).toMatch(/name: 'i18n',\s+value: a_b1\$i18n,\s+setter: _setReactiveProperty,/);
  });

  it('generates only javascript when no base directory is provided', async () => {
    const result = await compile('hello', { signals: [], cache: createCache() });
    expect(result).toContain('function render(nodeStrategy) {');
  });

  it('generates only the type-check result when signals are not provided', async () => {
    const cache = createCache();
    const result = await compile('@import { A, default as D } from \'./a\'\n{heading}', { baseDir: '/base', cache });

    expect(result).toMatchObject({ text: 'function typeCheck() {\n  root.heading;\n}' });
    expect(cache.getImport).toHaveBeenCalledWith('A', 'A', '/base', './a');
    expect(cache.getImport).toHaveBeenCalledWith('default', 'D', '/base', './a');
  });

  it('imports the module an @import names with escapes, read as JavaScript reads the string', async () => {
    const cache = createCache();
    await compile('@import { A } from \'./\\u0061\';\n<p>{ A }</p>', { baseDir: '/base', cache });

    expect(cache.getImport).toHaveBeenCalledWith('A', 'A', '/base', './a');
  });

  it('compiles the custom elements of other libraries matching the customElements patterns like native elements', async () => {
    const template = '<sl-button @if (cond) { variant="primary" } (sl-click)="f($event)"></sl-button>';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: [], customElements: ['sl-*'], cache: createCache() });

    expect(javascript).toContain('unbind: _removeAttribute');
    expect(typescript.text).toContain('let $event!: (globalThis.HTMLElementEventMap extends { \'sl-click\': infer Event } ? Event : any);');
    await expect(compile(template, { signals: [], customElements: ['sl-*'], cache: createCache() })).resolves.toContain('unbind: _removeAttribute');
    await expect(compile(template, { baseDir: '/base', customElements: ['sl-*'], cache: createCache() })).resolves.toMatchObject({ text: expect.stringContaining('sl-click') });
  });

  it('writes the casts only in the type-check, as written in the template', async () => {
    const template = '<p title="{ title() as string }" (click)="pick($event as MouseEvent)">{ count as number }</p>';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: ['title'], cache: createCache() });

    expect(javascript).not.toContain(' as ');
    expect(javascript).toContain('function p0$on_click(context, $event) {\n  this.pick($event);\n}');
    expect(javascript).toContain('function p0$title(context) {\n  return this.title();\n}');
    expect(typescript.text).toContain('((root.title()) as string);');
    expect(typescript.text).toContain('root.pick((($event) as MouseEvent));');
    expect(typescript.text).toContain('((root.count) as number);');
  });

  it('writes the casts of the arguments of the calls only in the type-check, the ones of a @render included', async () => {
    const template = '<template row(item: Row)><b>{ item.id }</b></template>@render row(selected() as Row)<p>{ format(count as number) }</p>';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: ['selected'], cache: createCache() });

    expect(javascript).not.toContain(' as ');
    expect(javascript).toContain('function render1$args(context) {\n  return [this.selected()];\n}');
    expect(javascript).toContain('function p2$text0(context) {\n  return this.format(this.count);\n}');
    expect(typescript.text).toContain('__render(row, 1)(root.selected() as Row);');
    expect(typescript.text).toContain('root.format(root.count as number);');
  });

  it('generates both outputs when base directory and signals are provided', async () => {
    const result = await compile('{count}', { baseDir: '/base', signals: ['count'], cache: createCache() });

    expect(result).toMatchObject({ javascript: expect.stringContaining('function root$text0(context) {\n  return this.count;\n}'), typescript: { text: expect.stringContaining('root.count;') } });
  });

  it('rejects the blocks of the rendering on the server only when the project does not render there, in the type-check', async () => {
    const template = '@client { <p></p> }';
    const message = '@client is only for a project rendering on the server';

    await expect(compile(template, { baseDir: '/base', ssr: false, cache: createCache() })).rejects.toThrow(message);
    await expect(compile(template, { baseDir: '/base', signals: [], ssr: false, cache: createCache() })).rejects.toThrow(message);
    await expect(compile(template, { baseDir: '/base', ssr: true, cache: createCache() })).resolves.toBeDefined();
    await expect(compile(template, { baseDir: '/base', cache: createCache() })).resolves.toBeDefined();
    await expect(compile(template, { signals: [], ssr: false, cache: createCache() })).resolves.toContain('_client');
  });

  it('returns every error of the template with the tolerant option, and throws the one of a template that cannot be parsed', async () => {
    const options = { baseDir: '/base', tolerant: true, cache: createCache() } as const;
    const { text, errors } = await compile('<x-one></x-one>\n<x-two></x-two>\n<p>{ heading }</p>', options);

    expect(errors.map(({ message }) => message)).toEqual([expect.stringContaining('x-one'), expect.stringContaining('x-two')]);
    expect(text).toContain('heading');
    await expect(compile('<p>', options)).rejects.toThrow();
  });

  it('rejects the bindings of the attributes the browser runs in the type-check, unless security allows them', async () => {
    const template = '<div onclick="{ code }"></div>';
    const message = 'Binding onclick writes code the browser runs';

    await expect(compile(template, { baseDir: '/base', cache: createCache() })).rejects.toThrow(message);
    await expect(compile(template, { baseDir: '/base', signals: [], security: { urls: 'off' }, cache: createCache() })).rejects.toThrow(message);
    await expect(compile(template, { baseDir: '/base', security: { rejectUnsafeBindings: false }, cache: createCache() })).resolves.toMatchObject({ text: expect.stringContaining('root.code;') });
    await expect(typeCheckTemplateTolerant(template, parseTemplate(template), [], [], [], [], [], undefined, true, false)).resolves.toMatchObject({ errors: [] });
    await expect(typeCheckTemplateTolerant(template, parseTemplate(template), [])).resolves.toMatchObject({ errors: [expect.objectContaining({ message: expect.stringContaining(message) })] });
  });

  it('flags the URLs bound to the attributes holding one, not the static ones nor the inputs', async () => {
    const template = '<a href="{ link }" title="{ hint }" attr.formAction="{ link }" @if (on) { src="{ link }" }></a><a href="/static"></a><a-b href="{ link }"></a-b>';
    const cache = { ...createCache(), getOrInsert: vi.fn(async () => ({ ...component, properties: new Map([['href', { name: 'href' }]]) }) as never) };

    const checked = await compile(template, { signals: [], cache });
    expect(checked).toMatch(/name: 'href',\s+value: a0\$href,\s+url: _checkLinkUrl,/);
    expect(checked).toMatch(/name: 'formAction',\s+value: a0\$attr_formAction,\s+url: _checkLinkUrl,/);
    expect(checked).toMatch(/name: 'src',\s+value: a0\$src,\s+url: _checkMediaUrl,/);
    // Neither the title, nor the static href, nor the input href of the component
    expect(checked.match(/url: /g)).toHaveLength(3);
    // The runtime checks them as the project asks: the security of the template changes nothing
    await expect(compile(template, { signals: [], security: { urls: 'off' }, cache })).resolves.toBe(checked);
  });

  it('flags the URLs bound to the attributes loading a resource, the srcset and the ping too', async () => {
    const template = '<iframe src="{ page }"></iframe><img src="{ page }" srcset="{ images }" /><a ping="{ tracker }"></a><link href="{ sheet }" />';

    const checked = await compile(template, { signals: [], cache: createCache() });
    expect(checked).toMatch(/name: 'src',\s+value: iframe0\$src,\s+url: _checkUrl,\s+resource: true,/);
    expect(checked).toMatch(/name: 'href',\s+value: link3\$href,\s+url: _checkUrl,\s+resource: true,/);
    expect(checked.match(/resource: /g)).toHaveLength(2);
    expect(checked).toMatch(/name: 'src',\s+value: img1\$src,\s+url: _checkMediaUrl,\s+setter/);
    expect(checked).toMatch(/name: 'srcset',\s+value: img1\$srcset,\s+url: _checkUrl,/);
    expect(checked).toMatch(/name: 'ping',\s+value: a2\$ping,\s+url: _checkUrl,/);
  });

  it('compiles the elements and the directives of a scope the template imports, by the name of the scope', async () => {
    const button = { ...component, className: 'AcmeButton', selector: 'acme-button', modulePath: '/v1/button.ts', properties: new Map([['label', { name: 'label', type: 'string' }]]) };
    const tooltip = { type: 'directive', className: 'Tooltip', selector: 'tooltip', modulePath: '/v1/tooltip.ts', properties: new Map(), events: new Map() };
    const scope = { name: 'legacy', elements: [{ key: 'acme-button', imported: 'AcmeButton', local: 'AcmeButton', path: '@acme/v1', baseDir: '/base' }], directives: [{ key: 'tooltip', imported: 'Tooltip', local: 'Tooltip', path: '@acme/v1', baseDir: '/base' }] };
    const cache: ContextCache = {
      getOrInsert: async selector => ({ ...component, selector }) as never,
      getImport: async imported => (imported === 'old' ? { type: 'symbol', modulePath: '/base/scopes.ts', reactive: false, scope } : imported === 'AcmeButton' ? button : tooltip) as never,
      set: () => undefined
    };
    const template = '@import { old } from \'./scopes\';\n<legacy:acme-button label="{ 1 }" @@legacy:tooltip *legacy:tooltip>x</acme-button>';

    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: [], cache });

    expect(javascript).toContain('import { old as __import_old } from \'/base/scopes.ts\';');
    expect(javascript).toMatch(/tagName: 'acme-button',\s+scope: __import_old,/);
    expect(javascript).toContain('directives: [{ selector: \'tooltip\', scope: __import_old }]');
    expect(javascript).toContain('structuralDirectives: [{ selector: \'tooltip\', scope: __import_old }]');
    expect(typescript.text).toContain('(1) satisfies string;');
    // The generator alone finds the other components in the cache of the project
    const generated = await compile(`${template}<x-y title="a"></x-y>`, { templateDir: '/base', signals: [], cache });
    expect(generated).toContain('scope: __import_old');
    expect(await compile('<x-y title="a"></x-y>', { templateDir: '/base', signals: [], cache })).not.toContain('scope:');
  });

  it('rejects two scopes the template imports with the same name, and an element of a scope that is not a component', async () => {
    const scope = { name: 'legacy', elements: [{ key: 'acme-button', imported: 'Tooltip', local: 'Tooltip', path: '@acme/v1', baseDir: '/base' }], directives: [] };
    const cache: ContextCache = {
      getOrInsert: async selector => ({ ...component, selector }) as never,
      getImport: async imported => (imported === 'Tooltip' ? { type: 'directive', selector: 'tooltip' } : { type: 'symbol', modulePath: '/base/scopes.ts', reactive: false, scope: { ...scope, elements: [] } }) as never,
      set: () => undefined
    };

    await expect(compile('@import { first, second } from \'./scopes\';\n<p></p>', { baseDir: '/base', signals: [], cache })).rejects.toThrow('first and second are both the scope "legacy": a template names each scope once, before its tags and its selectors');
    const wrong = { ...cache, getImport: async (imported: string) => (imported === 'Tooltip' ? { type: 'directive', selector: 'tooltip' } : { type: 'symbol', modulePath: '/base/scopes.ts', reactive: false, scope }) as never };
    await expect(compile('@import { first } from \'./scopes\';\n<p></p>', { baseDir: '/base', signals: [], cache: wrong })).rejects.toThrow('Element "acme-button" of the scope "legacy" is Tooltip, which is not a component');
    const directives = { ...cache, getImport: async (imported: string) => (imported === 'Tooltip' ? { type: 'component', selector: 'acme-tip' } : { type: 'symbol', modulePath: '/base/scopes.ts', reactive: false, scope: { ...scope, elements: [], directives: scope.elements } }) as never };
    await expect(compile('@import { first } from \'./scopes\';\n<p></p>', { baseDir: '/base', signals: [], cache: directives })).rejects.toThrow('Directive "acme-button" of the scope "legacy" is Tooltip, which is not a directive');
  });

  it('checks in development the classes the template uses without a scope, leaving out the lazy, deferred, scoped and built-in ones', async () => {
    const metadatas: Record<string, object> = {
      'x-eager': { ...component, selector: 'x-eager', className: 'Eager', modulePath: '/base/eager.ts' },
      'x-default': { ...component, selector: 'x-default', className: 'Fallback', exportName: 'default', modulePath: '/base/default.ts' },
      'x-plain': { ...component, selector: 'x-plain', className: 'Plain', modulePath: '/base/plain.ts' },
      'x-library': { ...component, selector: 'x-library', className: 'Library', modulePath: '/lib/library.d.ts', importPath: '@acme/ui/library' },
      'x-lazy': { ...component, selector: 'x-lazy', className: 'Lazy', modulePath: '/base/lazy.ts' },
      'x-deferred': { ...component, selector: 'x-deferred', className: 'Deferred', modulePath: '/base/deferred.ts' },
      'copy-button': { ...component, selector: 'copy-button', className: 'Copy', modulePath: '/base/copy.ts', extends: 'button' },
      '@@tip': { type: 'directive', selector: 'tip', className: 'Tip', modulePath: '/base/tip.ts', properties: new Map(), events: new Map() },
      '@@mismatched': { ...component, selector: 'mismatched', className: 'Wrong', modulePath: '/base/wrong.ts' }
    };
    const cache: ContextCache = {
      getOrInsert: async selector => {
        if (!(selector in metadatas)) {
          throw new Error(`No metadata for ${selector}`);
        }

        return metadatas[selector] as never;
      },
      getImport: async () => component as never,
      set: () => undefined
    };
    const template = '@import lazy { Lazy } from \'./lazy\';\n<x-eager @@tip @@mismatched></x-eager><x-default /><x-plain /><x-library /><x-lazy /><button is="copy-button"></button>@defer (idle) { <x-deferred /> }';

    const javascript = await compile(template, { signals: [], cache });

    expect(javascript.startsWith([
      'import { Eager as __global0 } from \'/base/eager.ts\';',
      'import { Tip as __global1 } from \'/base/tip.ts\';',
      'import { default as __global2 } from \'/base/default.ts\';',
      'import { Plain as __global3 } from \'/base/plain.ts\';',
      'import { Library as __global4 } from \'@acme/ui/library\';'
    ].join('\n'))).toBe(true);
    expect(javascript.endsWith('\n\nif (typeof __XAENDAR_DEV__ !== \'boolean\' || __XAENDAR_DEV__) {\n  _checkGlobals([[\'x-eager\', __global0], [\'@@tip\', __global1], [\'x-default\', __global2], [\'x-plain\', __global3], [\'x-library\', __global4]]);\n}')).toBe(true);
    expect(await compile('<p></p>', { signals: [], cache })).not.toContain('_checkGlobals');
    expect(await compile('<p></p>', { signals: [] } as never)).not.toContain('_checkGlobals');
  });

  it('rejects a qualified element whose scope the template does not import', async () => {
    await expect(compile('<legacy:acme-button></acme-button>', { signals: [], cache: { ...createCache(), getOrInsert: async () => undefined as never } })).rejects.toThrow('legacy:acme-button names a scope the template does not import');
  });

  it('compiles a @hydrate loading the modules of the components only its content renders, and type-checks the expression of when', async () => {
    const declaring = (selector: string) => ({ ...component, selector, className: selector, modulePath: `/base/${selector}.ts` });
    const cache: ContextCache = {
      getOrInsert: async selector => declaring(selector) as never,
      getImport: async imported => declaring(imported.replace('_', '-')) as never,
      set: () => undefined
    };
    const template = '@import { a_b, c_d } from \'./components\';\n<a-b></a-b>@hydrate (idle, when ready()) { <c-d></c-d><a-b></a-b> }';

    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: ['ready'], cache });

    expect(javascript).toContain('const hydrate2$hydrate = { triggers: [\'idle\'], when: hydrate2$when, load: hydrate2$load, content: hydrate2, last: true };');
    expect(javascript).toContain('function hydrate2$load() {\n  return Promise.all([import("/base/c-d.ts")]);\n}');
    expect(javascript).toContain('function hydrate2$when(context) {\n  return this.ready();\n}');
    expect(typescript.text).toContain('if (root.ready()) { }');
  });

  it('compiles template literals and strings holding braces, in text and in attributes', async () => {
    const template = '<p title="{ `t ${count}` }">{ `a` + count } { \'}\' } { "{" } { `x ${ `y ${count}` }` }</p>';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: ['count'], cache: createCache() });

    expect(javascript).toContain('function p0$title(context) {\n  return `t ${this.count}`;\n}');
    expect(javascript).toContain('function p0$text0(context) {\n  return `a` + this.count;\n}');
    expect(javascript).toContain('function p0$text2(context) {\n  return \'}\';\n}');
    expect(javascript).toContain('function p0$text4(context) {\n  return "{";\n}');
    expect(javascript).toContain('function p0$text6(context) {\n  return `x ${ `y ${this.count}` }`;\n}');
    expect(typescript.text).toContain('`x ${ `y ${root.count}` }`;');
  });

  it.each([
    ['two interpolations', '{ first }', '{ second }'],
    ['an interpolation and a block', '{ first }', '@if (second) { { second } }'],
    ['a block and an interpolation', '@if (first) { { first } }', '{ second }'],
    ['an element and a block', '<b>x</b>', '@for (item of items; track item) { <i></i> }'],
    ['two blocks, one with its branches', '@if (first) { x } @else { y }', '@try { <i></i> } @catch { z }']
  ])('keeps the space between %s, and drops the whitespace holding a line break', async (_name, first, second) => {
    const javascript = await compile(`<p>${first} ${second}</p>\n<p>\n  ${first}\n  ${second}\n</p>`, { signals: [], cache: createCache() });

    // In the list of the children of the element, or in the function rendering them
    expect(javascript.match(/' '/g)).toHaveLength(1);
  });

  it('keeps the whitespace inside a <pre> as it is written, but the line break after its tag', async () => {
    const javascript = await compile('<pre>\n<b>a</b>\n  <i>b</i>\n</pre>\n<p>\n<b>c</b>\n</p>', { signals: [], cache: createCache() });

    expect(javascript).toContain('children: [{ tagName: \'b\', text: \'a\' }, \'\\n  \', { tagName: \'i\', text: \'b\' }, \'\\n\']');
    expect(javascript).toContain('children: [{ tagName: \'b\', text: \'c\' }]');
  });

  it('keeps the line breaks of a text and decodes the character references of texts and static attribute values', async () => {
    const javascript = await compile('<p title="a &amp; b">one\r\n  two &lt;&#64;&lbrace;</p>', { signals: [], cache: createCache() });

    expect(javascript).toContain('\'one\\n  two <@{\'');
    expect(javascript).toContain('\'a & b\'');
  });

  it('compiles an event handler named like a reserved word, calling it on the component', async () => {
    const { javascript, typescript } = await compile('<button (click)="delete()">x</button>', { baseDir: '/base', signals: [], cache: createCache() });

    expect(javascript).toContain('function button0$on_click(context) {\n  this.delete();\n}');
    expect(typescript.text).toContain('root.delete();');
  });

  it('reads a name a handler writes with a Unicode escape, and $event after a spread, as the code reads them, in the generated code and the type-check alike', async () => {
    const template = '@for (item of items; track item) {\n<button (click)="\\u0069tem.select(1)" (focus)="handlers[[...$event.path][0]](1)" (blur)="\\u0024event.preventDefault()">x</button>\n}';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: [], cache: createCache() });

    expect(javascript).toContain('function for0__button0$on_click(context) {\n  _read(context, 0, 5).select(1);\n}');
    expect(javascript).toContain('function for0__button0$on_focus(context, $event) {\n  this.handlers[[...$event.path][0]](1);\n}');
    expect(javascript).toContain('function for0__button0$on_blur(context, $event) {\n  $event.preventDefault();\n}');
    expect(typescript.text).toContain('item.select(1);');
    expect(typescript.text).not.toContain('root.item.select');
    expect(typescript.text).toContain('root.handlers[[...$event.path][0]](1);');
    expect(typescript.text).toContain('$event.preventDefault();');
    expect(typescript.text).not.toContain('root.$event');
  });

  it('compiles object literals starting an expression, shorthand properties included', async () => {
    const template = '<p title="{ {count} }">{ {count} } { { a: count }.a }</p>\n@if ({ count }.count) {\n  <i>x</i>\n}';
    const { javascript, typescript } = await compile(template, { baseDir: '/base', signals: ['count'], cache: createCache() });

    expect(javascript).toContain('function p0$title(context) {\n  return ({count: this.count});\n}');
    expect(javascript).toContain('children: [p0$text0$binding, \' \', p0$text2$binding]');
    expect(javascript).toContain('function p0$text0(context) {\n  return ({count: this.count});\n}');
    expect(javascript).toContain('function p0$text2(context) {\n  return ({ a: this.count }.a);\n}');
    expect(javascript).toContain('function if1$condition(context) {\n  return ({ count: this.count }.count);\n}');
    expect(typescript.text).toContain('({count: root.count});');
    expect(typescript.text).toContain('if (({ count: root.count }.count)) {');
  });

  it('compiles a tag spanning multiple lines exactly like the same tag on a single line', async () => {
    const lines = ['<div', 'class="a"', 'title="{heading}"', '(click)="onClick($event)"', '@if (dark) {', 'hidden', '} @else {', 'id="light"', '}', '>{count}</div>'];
    const compileBoth = (template: string) => compile(template, { baseDir: '/base', signals: ['count'], cache: createCache() });
    const singleLine = await compileBoth(lines.join(' '));
    const multiLine = await compileBoth(lines.join('\r\n\t'));

    expect(multiLine.javascript).toBe(singleLine.javascript);
    expect(multiLine.typescript.text).toBe(singleLine.typescript.text);
    expect(multiLine.javascript).toContain('statics: [\'class\', \'a\']');
    expect(multiLine.typescript.text).toContain('if (root.dark) {');
  });

  it('resolves every specifier, default and namespace ones included, with the name it imports and its local name', async () => {
    const importNode = {
      type: ASTNodeType.Import,
      specifiers: [{ imported: 'default', local: 'D' }, { imported: '*', local: 'ns' }, { imported: 'A', local: 'A' }],
      path: './x'
    };
    vi.spyOn(Parser.prototype, 'parse').mockReturnValue([importNode] as unknown as ASTNode[]);
    const cache = createCache();

    await compile('', { baseDir: '/base', cache });

    expect(cache.getImport.mock.calls).toEqual([['default', 'D', '/base', './x'], ['*', 'ns', '/base', './x'], ['A', 'A', '/base', './x']]);
  });
});

describe('parseTemplate', () => {
  it('gives the same nodes for a template parsed again, while it is among the last 16 parsed or read', () => {
    const template = '<i>{ cached }</i>';
    const nodes = parseTemplate(template);
    for (let i = 0; i < 15; i++) {
      parseTemplate(`<i>{ other${i} }</i>`);
    }

    expect(parseTemplate(template)).toBe(nodes);
    for (let i = 0; i < 15; i++) {
      parseTemplate(`<b>{ other${i} }</b>`);
    }

    expect(parseTemplate(template)).toBe(nodes);
    for (let i = 0; i < 16; i++) {
      parseTemplate(`<u>{ other${i} }</u>`);
    }

    const parsedAgain = parseTemplate(template);
    expect(parsedAgain).not.toBe(nodes);
    expect(parsedAgain).toEqual(nodes);
  });

  it('parses again a template that failed to parse, keeping nothing of it', () => {
    expect(() => parseTemplate('<b>{')).toThrow(TemplateError);
    expect(() => parseTemplate('<b>{')).toThrow(TemplateError);
  });

  it('tokenises and parses a template into its AST', () => {
    expect(parseTemplate('<b>{x}</b>')).toMatchObject([{ type: ASTNodeType.Element, tagName: 'b', children: [{ type: ASTNodeType.Interpolation }] }]);
  });

  it('throws a TemplateError for a template that cannot be parsed', () => {
    expect(() => parseTemplate('<b>')).toThrow(TemplateError);
  });

  it.each([
    ['the character that is not a digit of a hexadecimal escape', '@import { A } from \'./\\x4g\';', 'Col 26'],
    ['the digit taking a Unicode escape past the last code point', '@import { A } from \'./\\u{1100000}\';', 'Col 31']
  ])('reports the escape of the path of an @import a module rejects on %s', (_name, template, column) => {
    expect(() => parseTemplate(template)).toThrow(`[Lexer] [Ln 1, ${column}] - The path of an @import holds an escape a module rejects`);
  });
});

describe('typeCheckTemplate', () => {
  it('type-checks a parsed template against the given metadata', async () => {
    const template = '<a-b></a-b>{heading}';
    const result = await typeCheckTemplate(template, parseTemplate(template), [component as never]);

    expect(result.text).toBe('function typeCheck() {\n  root.heading;\n}');
  });
});

describe('typeCheckTemplateTolerant', () => {
  it('collects the errors of the nodes failing type-checking', async () => {
    const template = '<a-b></a-b><c-d></c-d>{heading}';
    const { text, errors } = await typeCheckTemplateTolerant(template, parseTemplate(template), [component as never]);

    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('c-d selector is not associated');
    expect(text).toBe('function typeCheck() {\n  root.heading;\n}');
  });
});

describe('compile generic directives', () => {
  it('generates the same javascript for a directive declaring type arguments, which only the type-check uses', async () => {
    const createListCache = () => ({ ...createCache(), getOrInsert: vi.fn(async () => ({ ...component, type: 'directive', properties: new Map([['items', { name: 'items' }]]) }) as never) }) satisfies ContextCache;
    const withTypeArguments = await compile('<div @@list<string, Map<string, number>>(items="{ rows }")></div>', { signals: [], cache: createListCache() });
    const withoutTypeArguments = await compile('<div @@list(items="{ rows }")></div>', { signals: [], cache: createListCache() });

    expect(withTypeArguments).toBe(withoutTypeArguments);
  });

  it('compiles an object literal given to a property of a directive, without parentheses', async () => {
    const code = await compile('<div @@list(items="{ { tab: count } }")></div>', { signals: ['count'], cache: { ...createCache(), getOrInsert: async () => ({ ...component, type: 'directive', properties: new Map([['items', { name: 'items' }]]) }) as never } });

    expect(code).toContain('return ({ tab: this.count });');
  });

  it('generates the same javascript for an element declaring type arguments, which only the type-check uses', async () => {
    const withTypeArguments = await compile('<my-list(string, (value: number) => void) items="{ rows }"><span /></my-list>', { signals: [], cache: createCache() });
    const withoutTypeArguments = await compile('<my-list items="{ rows }"><span /></my-list>', { signals: [], cache: createCache() });

    expect(withTypeArguments).toBe(withoutTypeArguments);
  });
});

describe('compile imported symbols', () => {
  const template = '@import { formatDate, Status, count, Row, track, default as fmt, * as utils } from \'./utils\'\n<p title="{ formatDate(d) }" data-count="{ count() }" (click)="track($event)">{ Status.Active } { utils.x } { fmt(1) }</p>';

  it('imports in the render code, under an alias, only the symbols an expression reads, and reads them through it', async () => {
    const { javascript } = await compile(template, { baseDir: '/base', signals: [], cache: createSymbolCache('count') });

    expect(javascript.split('\n').slice(0, 6)).toEqual([
      'import { formatDate as __import_formatDate } from \'/base/utils.ts\';',
      'import { Status as __import_Status } from \'/base/utils.ts\';',
      'import { count as __import_count } from \'/base/utils.ts\';',
      'import { track as __import_track } from \'/base/utils.ts\';',
      'import { default as __import_fmt } from \'/base/utils.ts\';',
      'import * as __import_utils from \'/base/utils.ts\';'
    ]);
    // A type is not a value at runtime
    expect(javascript).not.toContain('Row');
    // An expression reading a name is a binding, which the runtime keeps as an effect when it reads a signal
    expect(javascript).toContain('const p1$title$binding = {\n  name: \'title\',\n  value: p1$title,\n  setter: _setReactiveProperty,\n  update: _setExpressionProperty,\n  effect: 0\n};');
    expect(javascript).toContain('const p1$data_count$binding = {\n  name: \'data-count\',\n  value: p1$data_count,\n  setter: _setReactiveProperty,\n  update: _setExpressionProperty,\n  effect: 1\n};');
    expect(javascript).toContain('function p1$title(context) {\n  return __import_formatDate(this.d);\n}');
    expect(javascript).toContain('function p1$data_count(context) {\n  return __import_count();\n}');
    expect(javascript).toContain('function p1$on_click(context, $event) {\n  __import_track($event);\n}');
    expect(javascript).toContain('function p1$text0(context) {\n  return __import_Status.Active;\n}');
    expect(javascript).toContain('function p1$text2(context) {\n  return __import_utils.x;\n}');
  });

  it('imports every symbol in the type-check code under its own name, mapped onto the template, and reads it as written', async () => {
    const { typescript } = await compile(template, { baseDir: '/base', signals: [], cache: createSymbolCache() });
    const lines = typescript.text.split('\n');

    expect(lines.slice(0, 8)).toEqual([
      'import { formatDate } from \'/base/utils\';',
      'import { Status } from \'/base/utils\';',
      'import { count } from \'/base/utils\';',
      'import { Row } from \'/base/utils\';',
      'import { track } from \'/base/utils\';',
      'import { default as fmt } from \'/base/utils\';',
      'import * as utils from \'/base/utils\';',
      'function typeCheck() {'
    ]);
    expect(typescript.mappingTable.get(5)!.map(({ original }) => template.slice(original.start, original.end))).toEqual(['default', 'fmt']);
    expect(typescript.mappingTable.get(6)!.map(({ original }) => template.slice(original.start, original.end))).toEqual(['utils']);
    expect(lines).toContain('  formatDate(root.d);');
    expect(lines).toContain('    track($event);');
    expect(lines).toContain('  Status.Active;');
  });

  it('reads a variable of the template rather than a symbol named like it, and a symbol rather than a global named like it', async () => {
    const source = '@import { item, Map } from \'./utils\'\n@for (item of items; track item) { {item} }{ Map.size }';
    const { javascript } = await compile(source, { baseDir: '/base', signals: [], cache: createSymbolCache() });

    expect(javascript).toContain('_read(context, 0, 5)');
    expect(javascript).not.toContain('__import_item');
    expect(javascript).toContain('function root$text2(context) {\n  return __import_Map.size;\n}');
  });

  it('resolves the imports of the JavaScript code against templateDir, and leaves them unresolved without it', async () => {
    const source = '@import { formatDate } from \'./utils\'\n{ formatDate(d) }';

    await expect(compile(source, { signals: [], templateDir: '/base', cache: createSymbolCache() })).resolves.toContain('return __import_formatDate(this.d);');
    await expect(compile(source, { signals: [], cache: createSymbolCache() })).resolves.toContain('return this.formatDate(this.d);');
  });

  it.each(['root', '$event', '__probe'])('rejects a symbol imported as %s, a name the generated code reserves', async name => {
    const source = `@import { x as ${name} } from './utils'`;

    await expect(compile(source, { baseDir: '/base', cache: createSymbolCache() })).rejects.toThrow(`"${name}" is reserved in templates`);
    await expect(compile(source, { signals: [], templateDir: '/base', cache: createSymbolCache() })).rejects.toThrow(`"${name}" is reserved in templates`);
  });
});

describe('compile with extensions', () => {
  /**
   * Templates of every construct of the compiler: the same code, tree and type-check without extensions as with a registry
   * holding none.
   */
  const CORPUS = [
    'text <b>bold</b> { name() }',
    '<p class="{ a() }" title="{ name() }" (click)="go($event)"></p>',
    '@import { A } from \'./a\';\n<a-b></a-b>',
    '@if (a()) { x } @else if (b()) { y } @else { z }',
    '@for (item of items(); track item.id; i = $index) { {item} } @empty { none }',
    '@switch (a()) { @case (1) { one } @default { other } }',
    '@let total = a() + 1; { total }',
    '<template row(x: number)>{ x }</template>@render row(1)',
    '@try { x } @catch (error) { { error } }',
    '@defer (idle) { <p></p> } @placeholder { p } @loading { l } @error { e }',
    '@hydrate (idle) { x } @client { y } @placeholder { z }',
    '<input #field /><p @if (a()) { title="x" } @else { title="y" } @switch (b()) { @case (1) { id="z" } }></p>',
    '@await (res()) { ok } @loading { wait } @error (error) { { error } }'
  ];
  const cache = { getOrInsert: async () => ({ type: 'component', selector: 'a-b', className: 'AB', modulePath: '/base/a-b.ts', properties: new Map(), events: new Map() }) as never, getImport: async () => ({ type: 'component', selector: 'a-b', className: 'AB', modulePath: '/base/a-b.ts', properties: new Map(), events: new Map() }) as never, set: vi.fn() };
  const options = { baseDir: '/base', signals: ['a', 'b', 'items', 'name', 'res'], cache };

  it.each(CORPUS)('compiles %j to the same code, tree and type-check with an empty registry', async template => {
    const empty = createRegistry();

    expect(parseTemplate(template, empty)).toEqual(parseTemplate(template));
    const [plain, extended] = await Promise.all([compile(template, options), compile(template, { ...options, extensions: empty })]);
    expect(extended).toEqual(plain);
    // The code alone, and the type-check alone
    expect(await compile(template, { signals: options.signals, cache, extensions: empty })).toBe(await compile(template, { signals: options.signals, cache }));
    expect(await compile(template, { baseDir: '/base', cache, extensions: empty })).toEqual(await compile(template, { baseDir: '/base', cache }));
  });

  it('keeps the nodes it parses by the source and the extensions, so that a template is read as the extensions of the moment read it', () => {
    const template = '@shout (a) { }';
    const other = createRegistry([{ ...fakeExtension }]);

    expect(parseTemplate(template, createRegistry([fakeExtension]))[0]).toMatchObject({ kind: 'shout' });
    expect(() => parseTemplate(template)).toThrow('Unknown flow-control keyword');
    expect(parseTemplate(template, other)[0]).toMatchObject({ kind: 'shout' });
    expect(parseTemplate(template, other)).toBe(parseTemplate(template, other));
    expect(parseTemplate(template, other)).not.toBe(parseTemplate(template, createRegistry([fakeExtension])));
  });

  it('type-checks and generates the nodes of the extensions given', async () => {
    const extensions = createRegistry([fakeExtension]);
    const typed = await compile('@bang 2;', { baseDir: '/base', cache, extensions });
    const generated = await compile('@bang 2;', { signals: [], cache, extensions });

    expect(typed.text).toContain('// @bang 2');
    expect(generated).toContain('_shoutBang(root, context, 2, null);');
  });
});

describe('compile with the transform of an extension', () => {
  const cache = createCache();
  /**
   * An extension whose transform writes the text of the first element of the template, as the one before it left it.
   */
  const writer = (name: string, text: string, seen: unknown[] = []): CompilerExtension => ({
    name,
    apiVersion: 1,
    transform: (ast, context) => {
      seen.push({ options: context.options, source: context.source, registry: context.registry });
      (ast[0] as ElementNode).children = [{ type: ASTNodeType.Text, value: `${((ast[0] as ElementNode).children[0] as { value: string }).value}${text}`, span: { start: 0, end: 0 } }];
      return ast;
    }
  });

  it('runs for the extensions the options have an entry for, over nodes of their own, before the code is generated', async () => {
    const seen = new Array<unknown>();
    const extensions = createRegistry([writer('@acme/a', '!', seen), writer('@acme/idle', '?')]);
    const original = parseTemplate('<p>hi</p>', extensions);

    const code = await compile('<p>hi</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/a': { mark: 1 } } });

    expect(code).toContain('hi!');
    expect(code).not.toContain('?');
    expect(seen).toEqual([{ options: { mark: 1 }, source: '<p>hi</p>', registry: extensions }]);
    // The nodes parsed are shared by the steps of a build: the transform changed its own
    expect((original[0] as ElementNode).children).toMatchObject([{ value: 'hi' }]);
    expect(await compile('<p>hi</p>', { signals: [], cache, extensions })).toContain('hi\'');
  });

  it('gives the type-check the template as it is written', async () => {
    const extensions = createRegistry([writer('@acme/a', '!'), fakeExtension]);
    const both = await compile('<p>hi</p>', { baseDir: '/base', signals: [], cache, extensions, extensionOptions: { '@acme/a': {} } });
    const typed = await compile('<p>hi</p>', { baseDir: '/base', cache, extensions, extensionOptions: { '@acme/a': {} } });

    expect(both.javascript).toContain('hi!');
    expect(both.typescript).toEqual(typed);
  });

  it('runs each over what the one before returned, in the order of the registry', async () => {
    const extensions = createRegistry([writer('@acme/a', '1'), writer('@acme/b', '2')]);

    expect(await compile('<p>x</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/b': {}, '@acme/a': {} } })).toContain('x12');
  });

  it('returns the nodes it was given when no extension has an entry, nothing parsed again', () => {
    const extensions = createRegistry([writer('@acme/a', '!')]);
    const nodes = parseTemplate('<p>x</p>', extensions);

    expect(transformTemplate('<p>x</p>', nodes, { extensions })).toBe(nodes);
    expect(transformTemplate('<p>x</p>', nodes, { extensions, extensionOptions: {} })).toBe(nodes);
    expect(transformTemplate('<p>x</p>', nodes, { extensionOptions: { '@acme/a': {} } })).toBe(nodes);
    expect(transformTemplate('<p>x</p>', nodes, { extensions: createRegistry([{ name: '@acme/a', apiVersion: 1 }]), extensionOptions: { '@acme/a': {} } })).toBe(nodes);
  });

  it('reports the warnings of the extensions to the caller, and drops them when it asks for none', async () => {
    const warning = { message: 'careful', span: { start: 1, end: 2 } };
    const extensions = createRegistry([{ name: '@acme/a', apiVersion: 1, transform: (ast, { report }) => { report(warning); return ast; } }]);
    const onWarning = vi.fn();

    await compile('<p>x</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/a': {} }, onWarning });
    await compile('<p>x</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/a': {} } });

    expect(onWarning).toHaveBeenCalledTimes(1);
    expect(onWarning).toHaveBeenCalledWith(warning);
  });

  it('fails with a template error of the stage Transform when the transform throws with the span it is about', async () => {
    const extensions = createRegistry([{ name: '@acme/a', apiVersion: 1, transform: () => { throw new Error('no way', { cause: { start: 3, end: 4 } }); } }]);

    const error = await compile('<p>x</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/a': {} } }).catch(failure => failure);

    expect(error).toBeInstanceOf(TemplateError);
    expect(error.message).toBe('[Transform] no way\n----> x');
    expect(error.span).toEqual({ start: 3, end: 4 });
  });

  it('fails with an error of the stage Transform when the transform throws with no span', async () => {
    const extensions = createRegistry([{ name: '@acme/a', apiVersion: 1, transform: () => { throw new Error('no way'); } }]);

    await expect(compile('<p>x</p>', { signals: [], cache, extensions, extensionOptions: { '@acme/a': {} } })).rejects.toThrow('[Transform] no way');
  });
});
