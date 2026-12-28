import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import type { ExtensionDirective } from '../../../extension/types/extension-directive.type';
import type { ExtensionDirectiveCheckFunction } from '../../../extension/types/extension-directive-check-function.type';
import { checkWith } from './check-with.utils';

const TIMEOUT = 60_000;
const LINKS = `
import { Directive, Event, Property, type InputSignal, type ModelSignal, type Output, Model } from '@xaendar/core';
export type Path = '/users' | '/admin';
@Directive({ selector: 'link' })
export class LinkDirective {
  @Property.required() accessor to!: InputSignal<Path | (() => Path)>;
  @Property(false, { alias: 'swap' }) accessor replace!: InputSignal<boolean>;
  @Model(false) accessor open!: ModelSignal<boolean>;
  @Event() accessor followed!: Output<string>;
}
`;
const files = {
  'node_modules/@acme/links/package.json': '{ "name": "@acme/links", "types": "./index.ts" }',
  'node_modules/@acme/links/index.ts': LINKS,
  'node_modules/@acme/kit/package.json': JSON.stringify({ name: '@acme/kit', version: '1.0.0', exports: { '.': { types: './index.d.ts', default: './index.js' }, './package.json': './package.json' }, xaendar: { manifest: './manifest.json' } }),
  'node_modules/@acme/kit/manifest.json': JSON.stringify({
    schemaVersion: 1, name: '@acme/kit', version: '1.0.0', xaendar: '1.2.0', ssr: false, selectors: [],
    exports: { '.': { KitDirective: 'index#KitDirective' } },
    declarations: { 'index#KitDirective': { type: 'directive', className: 'KitDirective', selector: 'kit', module: '.', types: './index.d.ts', inputs: [{ name: 'to', type: 'string' }], events: [] } }
  }),
  'node_modules/@acme/kit/index.d.ts': 'export declare class KitDirective { accessor to: () => string; }\n',
  'links.ts': LINKS,
  'barrel.ts': 'export { LinkDirective as Renamed } from \'./links\';\nexport const LIMIT = 3;\nexport class Shape {}\nexport default class {}\n',
  'card.ts': 'import { WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'acme-card\', templateUrl: \'./card.html\' })\nexport class Card {}\n',
  'scope.ts': 'import { createScope } from \'@xaendar/core\';\nimport { LinkDirective } from \'@acme/links\';\nexport const legacy = createScope(\'legacy\', { directives: { link: LinkDirective } });\n'
};
const IMPORT = '@import { LinkDirective } from \'@acme/links\';\n';
const extension = (check: ExtensionDirectiveCheckFunction | undefined, overrides: Partial<ExtensionDirective> = {}): CompilerExtension => ({
  name: 'links',
  apiVersion: 1,
  directives: [{ module: '@acme/links', name: 'LinkDirective', check, editor: {}, ...overrides }]
});

describe('checkWith', () => {
  it('gives each argument to the check: its name, its spans, its text or its expression, conditional and structural ones included', async () => {
    const template = `${IMPORT}<a @@link(to="/users" swap [(open)]="opened" (followed)="go()")>x</a><i @@link(to="{ path }" @if (admin) { swap="{ false }" @switch (path) { @case ('/users') { open="{ true }" } } })></i><b *link(to="/admin")>y</b>`;
    const check = vi.fn<ExtensionDirectiveCheckFunction>();
    const { diagnostics, directiveArguments, context } = await checkWith([extension(check)], template, { files, members: 'path: \'/users\' | \'/admin\' = \'/users\'; go() {} admin = true; opened = Object.assign(() => true, { set() {} });' });
    const seen = check.mock.calls.map(([{ name, nameSpan, span, valueSpan, text, expression, twoWay, conditional, directive }]) => ({
      name, nameText: template.slice(nameSpan.start, nameSpan.end), all: template.slice(span.start, span.end), value: valueSpan && template.slice(valueSpan.start, valueSpan.end), text, expression: !!expression, twoWay, conditional, tag: directive.tagName, structural: directive.structural
    }));

    // The arguments of a node the compiler rejects are given too
    expect(diagnostics).toEqual([{ message: expect.stringContaining('Property "swap" needs a value'), span: expect.anything(), severity: 'error' }]);
    expect(seen).toEqual([
      { name: 'to', nameText: 'to', all: 'to="/users"', value: '/users', text: '/users', expression: false, twoWay: false, conditional: false, tag: 'a', structural: false },
      { name: 'swap', nameText: 'swap', all: 'swap ', value: undefined, text: '', expression: false, twoWay: false, conditional: false, tag: 'a', structural: false },
      { name: 'open', nameText: 'open', all: '[(open)]="opened"', value: 'opened', text: undefined, expression: true, twoWay: true, conditional: false, tag: 'a', structural: false },
      { name: 'to', nameText: 'to', all: 'to="{ path }"', value: 'path', text: undefined, expression: true, twoWay: false, conditional: false, tag: 'i', structural: false },
      { name: 'swap', nameText: 'swap', all: 'swap="{ false }"', value: 'false', text: undefined, expression: true, twoWay: false, conditional: true, tag: 'i', structural: false },
      { name: 'open', nameText: 'open', all: 'open="{ true }"', value: 'true', text: undefined, expression: true, twoWay: false, conditional: true, tag: 'i', structural: false },
      { name: 'to', nameText: 'to', all: 'to="/admin"', value: '/admin', text: '/admin', expression: false, twoWay: false, conditional: false, tag: 'b', structural: true }
    ]);
    expect(check.mock.calls[0][0].directive).toMatchObject({ name: 'LinkDirective', selector: 'link' });
    expect(directiveArguments).toHaveLength(7);
    expect(existsSync(context.templatePath)).toBe(false);
    expect(context.project.program.getSourceFiles().length).toBeGreaterThan(0);
  }, TIMEOUT);

  it('reads a member named as a global, as the build does', async () => {
    const check = `${IMPORT}<a @@link(to="{ name }")></a>`;

    expect((await checkWith([], check, { files, members: 'name = \'/users\' as const;' })).diagnostics).toEqual([]);
    expect((await checkWith([], check, { files, members: 'name = \'/x\' as const;' })).diagnostics).toEqual([expect.objectContaining({ severity: 'error', message: expect.stringContaining('/x') })]);
  }, TIMEOUT);

  it('finds the value of an argument in the program, with its type', async () => {
    const types = new Array<string | undefined>();
    await checkWith([extension((argument, { getValueNode, project: { checker } }) => {
      const node = getValueNode();
      types.push(node && `${argument.name}: ${node.getText()}: ${checker.typeToString(checker.getTypeAtLocation(node))}`);
    })], `${IMPORT}<a @@link(to="/users")></a><a @@link(to="{ go(path) }" swap="{ !admin }")></a><a @@link(to="/users" [(open)]="opened")></a><a @@link(swap)></a>`, { files, members: 'path = \'/admin\' as const; admin = true; go<T>(value: T): T { return value; }\nopened = Object.assign(() => true, { set(value: boolean) {} });' });

    expect(types).toEqual(['to: \'/users\': "/users"', 'to: root.go(root.path): "/admin"', 'swap: !root.admin: boolean', 'to: \'/users\': "/users"', 'open: root.opened(): true', undefined]);
  }, TIMEOUT);

  it('shows the type error of an argument, unless the check replaces it', async () => {
    const template = `${IMPORT}<a @@link(to="/nowhere")></a><a @@link(to="{ path }" swap="{ 3 }")></a>`;
    const options = { files, members: 'path = \'/x\';' };
    const plain = await checkWith([extension(undefined)], template, options);
    const added = await checkWith([extension(({ name }, { report }) => name === 'to' && report({ message: 'No such page', severity: 'warning' }))], template, options);
    const replaced = await checkWith([extension(({ name, span }, { report }) => name === 'to' && report({ message: 'No such page', severity: 'error', span, replacesTypeErrors: true }))], template, options);

    expect(plain.diagnostics.map(({ severity }) => severity)).toEqual(['error', 'error', 'error']);
    expect(plain.diagnostics[0]).toEqual({ message: expect.stringContaining('/nowhere'), span: { start: template.indexOf('to="/n'), end: template.indexOf('to="/n') + 13 }, severity: 'error' });
    expect(added.diagnostics).toHaveLength(5);
    expect(added.diagnostics[3]).toEqual({ extension: 'links', message: 'No such page', severity: 'warning', span: { start: template.indexOf('/nowhere'), end: template.indexOf('/nowhere') + 8 } });
    expect(replaced.diagnostics.map(({ message, span }) => [message, span && template.slice(span.start, span.end)])).toEqual([
      [expect.stringContaining('number'), 'swap="{ 3 }"'],
      ['No such page', 'to="/nowhere"'],
      ['No such page', 'to="{ path }"']
    ]);
  }, TIMEOUT);

  it('knows a directive by its class and its module: not a class of the project of the same name, nor through a barrel of a source', async () => {
    const check = vi.fn();
    await checkWith([extension(check)], '@import { LinkDirective } from \'./links\';\n<a @@link(to="/users")></a>', { files });
    await checkWith([extension(check)], '@import { Renamed } from \'./barrel\';\n<a @@link(to="/users")></a>', { files });
    await checkWith([extension(check, { name: 'OtherDirective' })], `${IMPORT}<a @@link(to="/users")></a>`, { files });
    await checkWith([extension(check)], `${IMPORT}@import { LinkDirective as Mine } from './links';\n<a @@link(to="/users")></a>`, { files });
    expect(check).not.toHaveBeenCalled();

    await checkWith([extension(check)], '@import { legacy } from \'./scope\';\n<a @@legacy:link(to="/users")></a>', { files });
    expect(check).toHaveBeenCalledOnce();
    expect(check.mock.calls[0][0].directive.selector).toBe('legacy:link');
  }, TIMEOUT);

  it('knows a directive of a compiled library by its package', async () => {
    const check = vi.fn();
    const template = '@import { KitDirective } from \'@acme/kit\';\n@if (go) { <a @@kit(to="/users" nope="x")></a><b @@kit(to="/b")></b> }';
    const { diagnostics } = await checkWith([extension(check, { module: '@acme/kit', name: 'KitDirective' }), { ...extension(check, { module: '@acme/kit/extra', name: 'KitDirective' }), name: 'more' }], template, { files, members: 'go = true;' });
    await checkWith([extension(check, { module: '@acme/kit-more', name: 'KitDirective' })], template, { files, members: 'go = true;' });

    expect(diagnostics.map(({ message }) => message)).toEqual([expect.stringContaining('Unknown property "nope"')]);
    expect(check.mock.calls.map(([{ name, text }]) => [name, text])).toEqual([['to', '/users'], ['to', '/users'], ['to', '/b'], ['to', '/b']]);
  }, TIMEOUT);

  it('resolves the other imports of the template, and reports the errors of the compiler', async () => {
    const { diagnostics, directiveArguments, context } = await checkWith([], '@import { LIMIT, Shape as Form } from \'./barrel\';\n@import { default as Shape } from \'./barrel\';\n@import { * as all } from \'./barrel\';\n@import { Card } from \'./card\';\n<acme-card></acme-card>{ LIMIT + all.LIMIT }<b @@tooltip()></b>{ missing }', { files, compilerOptions: { lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'] } });

    expect(diagnostics.map(({ message, severity }) => [message, severity])).toEqual([[expect.stringContaining('tooltip'), 'error'], [expect.stringContaining('\'missing\''), 'error']]);
    expect(directiveArguments).toEqual([]);
    expect(context.registry.isEmpty).toBe(true);
  }, TIMEOUT);

  it('needs no option', async () => {
    expect((await checkWith([], '<b>x</b>')).diagnostics).toEqual([]);
  }, TIMEOUT);

  it('throws what a check throws, and on a module that does not exist', async () => {
    await expect(checkWith([extension(() => { throw new Error('broken'); })], `${IMPORT}<a @@link(to="/users")></a>`, { files })).rejects.toThrow('broken');
    await expect(checkWith([], '@import { a } from \'./missing\';')).rejects.toThrow('Cannot find module "./missing"');
  }, TIMEOUT);
});
