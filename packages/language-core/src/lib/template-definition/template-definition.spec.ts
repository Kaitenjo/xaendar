import { ASTNodeType, createRegistry, defineExtension } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { readFileSync } from 'node:fs';
import type { LanguageService } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuditExtension } from '../testing/audit-extension/audit-extension.utils';
import { COUNTER_FIXTURE, createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { TemplateDefinition } from '../types/template-definition.type';
import { findDefinitionTarget, getTemplateDefinition } from './template-definition';

const TIMEOUT = 60_000;
const template = [
  '@import { Child } from \'./child\';',
  '@import { Tooltip, Media } from \'./directives\';',
  '@import { Child as C } from \'./child\';',
  '<my-child label="{title}" size="{2}" (picked)="select($event)" (closed)="select(1)" @@tooltip(text="a" (shown)="select(2)") *media(query="q")></my-child>',
  '@for (item of items; track item.id) { {item.name} }',
  '<b (click)="select(3)">x</b>'
].join('\n');

let project: FixtureProject;
let analysis: TemplateAnalysis;

beforeAll(async () => {
  project = createFixtureProject();
  analysis = (await project.analyze(template)).analysis!;
  // Builds the program and type-checks the shim once, so that the tests ask TypeScript about a warm program
  analysis.languageService.getSemanticDiagnostics(analysis.shimPath);
}, TIMEOUT);

afterAll(() => {
  project.dispose();
});

/**
 * Returns the offset of the middle of the nth occurrence of a text of the analyzed template.
 */
const at = (text: string, occurrence = 0): number => {
  let offset = -1;
  for (let i = 0; i <= occurrence; i++) {
    offset = analysis.source.indexOf(text, offset + 1);
  }

  return offset + Math.floor(text.length / 2);
};

/**
 * Returns the text each definition points to.
 */
const textsOf = (definitions: TemplateDefinition[]) => definitions.map(({ fileName, span }) => {
  const text = fileName === analysis.templatePath ? analysis.source : readFileSync(fileName, 'utf-8');
  return [fileName.replace(`${project.root}/`, ''), text.slice(span.start, span.end)];
});

describe('getTemplateDefinition', () => {
  it('leads the name of an imported symbol, and its alias, to its class', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('Child')))).toEqual([['src/child.ts', 'Child']]);
    expect(textsOf(getTemplateDefinition(analysis, at('C }')))).toEqual([['src/child.ts', 'Child']]);
    expect(textsOf(getTemplateDefinition(analysis, at('Media')))).toEqual([['src/directives.ts', 'Media']]);
  });

  it('leads the name of a scope before a tag to the variable its module exports it with', async () => {
    project.write('src/scopes.ts', 'import { createScope } from \'@xaendar/core\';\nimport { Child } from \'./child\';\nexport const legacy = createScope(\'legacy\', { elements: { \'old-child\': Child } });\n');
    project.write('src/reexported.ts', 'export { legacy as old } from \'./scopes\';\n');
    const source = '@import { legacy } from \'./scopes\';\n<legacy:old-child></old-child>';
    const scoped = (await project.analyze(source)).analysis!;
    const read = (definitions: TemplateDefinition[]) => definitions.map(({ fileName, span }) => readFileSync(fileName, 'utf-8').slice(span.start, span.end) || fileName.replace(`${project.root}/`, ''));

    expect(read(getTemplateDefinition(scoped, source.indexOf('legacy:') + 2))).toEqual(['legacy']);
    expect(read(getTemplateDefinition(scoped, source.indexOf('old-child>') + 2))).toEqual(['Child']);
    const aliased = (await project.analyze('@import { old } from \'./reexported\';\n<legacy:old-child></old-child>')).analysis!;
    expect(read(getTemplateDefinition(aliased, 41))).toEqual(['src/reexported.ts']);
    const missing = (await project.analyze('<legacy:old-child></old-child>')).analysis;
    expect(missing === undefined || getTemplateDefinition(missing, 2).length === 0).toBe(true);
  }, TIMEOUT);

  it('leads the path of an @import to the imported file', () => {
    expect(getTemplateDefinition(analysis, at('./directives'))).toEqual([{ fileName: project.path('src/directives.ts'), span: { start: 0, end: 0 }, origin: expect.objectContaining({ start: expect.any(Number), end: expect.any(Number) }) }]);
    const [{ origin }] = getTemplateDefinition(analysis, at('./directives'));

    expect(analysis.source.slice(origin!.start, origin!.end)).toContain('./directives');
  });

  it('leads the path of a package and of an alias of the project to the file they resolve to', async () => {
    const source = '@import { formatPrice } from \'@acme/format\';\n@import { Child } from \'@app/child\';\n<my-child label="{ formatPrice(1) }" />';
    const aliased = (await project.analyze(source)).analysis!;
    const definitionAt = (text: string) => getTemplateDefinition(aliased, source.indexOf(text) + 2).map(({ fileName }) => fileName);

    expect(definitionAt('@acme/format')).toEqual([project.path('node_modules/@acme/format/index.d.ts')]);
    expect(definitionAt('@app/child')).toEqual([project.path('src/child.ts')]);

    // The shim of App is written again for the other template: the next tests read the one of the template above
    analysis = (await project.analyze(template)).analysis!;
  }, TIMEOUT);

  it('leads the tag name of a component, in the opening and in the closing tag, to its class', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('my-child')))).toEqual([['src/child.ts', 'Child']]);
    expect(textsOf(getTemplateDefinition(analysis, at('my-child', 1)))).toEqual([['src/child.ts', 'Child']]);
  });

  it('leads an attribute bound to a component to its @Property, aliased ones included', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('label')))).toEqual([['src/child.ts', 'label']]);
    expect(textsOf(getTemplateDefinition(analysis, at('size')))).toEqual([['src/child.ts', 'amount']]);
  });

  it('leads an event bound to a component to its @Event, inherited ones included', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('picked')))).toEqual([['src/child.ts', 'picked']]);
    expect(textsOf(getTemplateDefinition(analysis, at('closed')))).toEqual([['src/child-base.ts', 'closed']]);
  });

  it('leads the name of a two-way binding to its @Model once, and its signal to its TypeScript definition', async () => {
    // A project of its own: analyzing another template would replace the shim of the shared analysis
    const own = createFixtureProject();
    own.write(COUNTER_FIXTURE.path, COUNTER_FIXTURE.text);
    const { analysis: twoWay } = await own.analyze('@import { Counter } from \'./counter\';\n<my-counter [(value)]="title" />');
    const offsetOf = (text: string) => twoWay!.source.indexOf(text) + 2;
    const relative = (definitions: TemplateDefinition[]) => definitions.map(({ fileName, span }) => [fileName.slice(own.root.length + 1), readFileSync(fileName, 'utf8').slice(span.start, span.end)]);

    expect(relative(getTemplateDefinition(twoWay!, offsetOf('value')))).toEqual([['src/counter.ts', 'value']]);
    expect(relative(getTemplateDefinition(twoWay!, offsetOf('title')))).toEqual([['src/app.ts', 'title']]);
    own.dispose();
  }, TIMEOUT);

  it('leads the selector of a directive or structural directive to its class', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('tooltip(')))).toEqual([['src/directives.ts', 'Tooltip']]);
    expect(textsOf(getTemplateDefinition(analysis, at('media(')))).toEqual([['src/directives.ts', 'Media']]);
  });

  it('leads the attributes and events of a directive to its @Property and @Event', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('text')))).toEqual([['src/directives.ts', 'text']]);
    expect(textsOf(getTemplateDefinition(analysis, at('shown')))).toEqual([['src/directives.ts', 'shown']]);
    expect(textsOf(getTemplateDefinition(analysis, at('query')))).toEqual([['src/directives.ts', 'query']]);
  });

  it('leads the identifiers of the expressions and the handlers to their TypeScript definition', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('title')))).toEqual([['src/app.ts', 'title']]);
    expect(textsOf(getTemplateDefinition(analysis, at('items')))).toEqual([['src/app.ts', 'items']]);
    expect(textsOf(getTemplateDefinition(analysis, at('name')))).toEqual([['src/app.ts', 'name']]);
    expect(textsOf(getTemplateDefinition(analysis, at('select')))).toEqual([['src/app.ts', 'select']]);
    // The handler of an event of a native element
    expect(textsOf(getTemplateDefinition(analysis, at('select(3)') - 2))).toEqual([['src/app.ts', 'select']]);
  });

  it('leads a variable declared by the template to its declaration in the template', () => {
    expect(textsOf(getTemplateDefinition(analysis, at('item')))).toEqual([['src/app.html', 'item']]);
  });

  it('finds nothing outside of a symbol, or for a symbol declared in the shim only', () => {
    expect(getTemplateDefinition(analysis, at('x</b>'))).toEqual([]);
    // `$event` is declared by the shim for the whole event binding
    expect(textsOf(getTemplateDefinition(analysis, at('$event')))).toEqual([['src/app.html', '(picked)="select($event)"']]);
  });

  it('finds nothing for an import whose module cannot be resolved anymore, or when the shim is not in the program', () => {
    // The module was deleted after the analysis
    const unresolved = { ...analysis, ast: analysis.ast.map(node => node.type === ASTNodeType.Import ? { ...node, path: './missing' } : node) };
    const importOffset = analysis.source.indexOf('./child') + 2;

    expect(getTemplateDefinition(unresolved, importOffset)).toEqual([]);
    expect(getTemplateDefinition({ ...analysis, shimPath: '/missing.ts' }, analysis.source.indexOf('title') + 2)).toEqual([]);
  });

  it('finds nothing for a directive whose import was removed, while the rest of the template still leads to its definitions', async () => {
    const { analysis: removed } = await project.analyze('@import { Child } from \'./child\';\n<my-child label="a" @@tooltip(text="a")></my-child>\n<b (click)="select(1)">x</b>');

    expect(removed!.errors).toHaveLength(1);
    expect(getTemplateDefinition(removed!, removed!.source.indexOf('tooltip') + 2)).toEqual([]);
    expect(textsOf(getTemplateDefinition(removed!, removed!.source.indexOf('my-child') + 2))).toEqual([['src/child.ts', 'Child']]);
  }, TIMEOUT);

  it('finds nothing for a symbol TypeScript doesn\'t define, or for an implicit variable without alias', async () => {
    const { analysis: loop } = await project.analyze('@for (items; track $index) { { $index } { 2 } }');

    expect(getTemplateDefinition(loop!, loop!.source.indexOf('$index') + 2)).toEqual([]);
    expect(getTemplateDefinition(loop!, loop!.source.indexOf('2'))).toEqual([]);
  }, TIMEOUT);


  it('finds nothing when TypeScript has no definition at all', () => {
    const languageService = { ...analysis.languageService, getDefinitionAtPosition: () => undefined } as unknown as LanguageService;

    expect(getTemplateDefinition({ ...analysis, languageService }, at('title'))).toEqual([]);
  });
});

describe('getTemplateDefinition of imported symbols', () => {
  it('leads a signal read by calling it to its declaration alone, not to the call signature of its type', async () => {
    project.write('src/state.ts', [
      'type Signal<T> = { set(value: T): void } & { (): T };',
      'export declare const total: Signal<number>;',
      'export declare const cart: { items: Signal<number[]> };',
      ''
    ].join('\n'));
    const source = '@import { total, cart } from \'./state\';\n{ total() }\n@for (item of cart.items(); track item) { a }\n@let read = total;\n{ read() }';
    const { analysis: called } = await project.analyze(source);
    const read = (text: string) => getTemplateDefinition(called!, source.indexOf(text) + 1)
      .map(({ fileName, span }) => [fileName.replace(`${project.root}/`, ''), (fileName === called!.templatePath ? source : readFileSync(fileName, 'utf-8')).slice(span.start, span.end)]);

    expect(read('total()')).toEqual([['src/state.ts', 'total']]);
    expect(read('items()')).toEqual([['src/state.ts', 'items']]);
    expect(read('read()')).toEqual([[called!.templatePath.replace(`${project.root}/`, ''), 'read']]);
  }, TIMEOUT);

  it('leads the name of an imported symbol, its alias and the expressions reading it to its declaration', async () => {
    const source = '@import { formatDate, Status as State, default as shout } from \'./utils\';\n{ formatDate(1) } { State.Active } { shout(\'a\') }';
    const symbols = (await project.analyze(source)).analysis!;
    const offset = (text: string, occurrence = 0) => source.split(text, occurrence + 1).join(text).length + 1;
    const definitionsAt = (text: string, occurrence = 0) => getTemplateDefinition(symbols, offset(text, occurrence)).map(({ fileName, span }) => [fileName.replace(`${project.root}/`, ''), readFileSync(fileName, 'utf-8').slice(span.start, span.end)]);

    expect(definitionsAt('formatDate')).toEqual([['src/utils.ts', 'formatDate']]);
    expect(definitionsAt('formatDate', 1)).toEqual([['src/utils.ts', 'formatDate']]);
    expect(definitionsAt('State')).toEqual([['src/utils.ts', 'Status']]);
    expect(definitionsAt('State', 1)).toEqual([['src/utils.ts', 'Status']]);
    expect(definitionsAt('shout', 1)[0][0]).toBe('src/utils.ts');
  }, TIMEOUT);
});

describe('getTemplateDefinition of templates', () => {
  it('leads the name a @render calls to the declaration of the template, and the reads of a parameter to its declaration', async () => {
    const source = '@render row(title)\n<template row(label: string)>{ label }</template>';
    const templates = (await project.analyze(source)).analysis!;
    const definitionsAt = (offset: number) => getTemplateDefinition(templates, offset).map(({ fileName, span }) => [fileName.replace(`${project.root}/`, ''), source.slice(span.start, span.end), span.start]);

    expect(definitionsAt(source.indexOf('row') + 1)).toEqual([['src/app.html', 'row', source.indexOf('row(label')]]);
    expect(definitionsAt(source.indexOf('label') + 1)).toEqual([['src/app.html', 'label', source.indexOf('label:')]]);
  }, TIMEOUT);
});

describe('getTemplateDefinition of a compiled library', () => {
  it('finds the class of a component of a compiled library in no metadata, read from its manifest', async () => {
    project.write('node_modules/@acme/kit/package.json', JSON.stringify({ name: '@acme/kit', exports: { '.': { types: './public-api.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }));
    project.write('node_modules/@acme/kit/public-api.d.ts', 'export declare class Badge {}\n');
    project.write('node_modules/@acme/kit/xaendar-manifest.json', JSON.stringify({
      schemaVersion: 1, name: '@acme/kit', version: '1.0.0', xaendar: '1.0.0', ssr: false, selectors: ['kit-badge'],
      exports: { '.': { Badge: 'public-api#Badge' } },
      declarations: { 'public-api#Badge': { type: 'component', className: 'Badge', selector: 'kit-badge', module: '.', types: './public-api.d.ts', inputs: [], events: [] } }
    }));
    const library = (await project.analyze('@import { Badge } from \'@acme/kit\';\n<kit-badge></kit-badge>')).analysis!;

    expect(library.metadatas).toMatchObject([{ selector: 'kit-badge', library: { name: '@acme/kit' } }]);
    expect(findDefinitionTarget(library, library.source.indexOf('Badge') + 1)).toBeUndefined();
    expect(findDefinitionTarget(library, library.source.indexOf('kit-badge') + 1)).toBeUndefined();
  }, TIMEOUT);
});

describe('getTemplateDefinition in the blocks of a compiler extension', () => {
  it('leads the tag name and the input of a component inside a block of an extension to its class', async () => {
    const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
    const { analysis: extended } = await project.analyze(source, createRegistry([fakeExtension]));

    expect(getTemplateDefinition(extended!, source.indexOf('my-child') + 2).map(({ fileName }) => fileName.replaceAll('\\\\', '/').split('/').pop())).toEqual(['child.ts']);
    expect(getTemplateDefinition(extended!, source.indexOf('label') + 2)).toHaveLength(1);
  }, TIMEOUT);
});

describe('getTemplateDefinition with the definition of a compiler extension', () => {
  const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
  const origin = { start: source.indexOf('@shout'), end: source.indexOf('@shout') + 6 };
  const definition = vi.fn((_node: unknown, { offset }: { offset: number }) => offset === origin.start + 1 ? [{ fileName: '/work/shout.ts', span: { start: 0, end: 5 }, origin }] : offset === origin.start + 2 ? [] : undefined);
  const extended = defineExtension({ ...fakeExtension, editor: { definition } });

  it('asks the extension where the compiler leads nowhere, for its nodes only', async () => {
    const { analysis: extension } = await project.analyze(source, createRegistry([extended]));

    expect(getTemplateDefinition(extension!, origin.start + 1)).toEqual([{ fileName: '/work/shout.ts', span: { start: 0, end: 5 }, origin }]);
    // It leads nowhere, or the offset is in no node of the extension
    expect(getTemplateDefinition(extension!, origin.start + 2)).toEqual([]);
    expect(getTemplateDefinition(extension!, origin.start + 3)).toEqual([]);
    expect(getTemplateDefinition(extension!, 2)).toEqual([]);
  }, TIMEOUT);

  it('leads where the compiler does before asking the extension', async () => {
    definition.mockClear();
    const { analysis: extension } = await project.analyze(source, createRegistry([extended]));

    expect(getTemplateDefinition(extension!, source.indexOf('my-child') + 2)).toHaveLength(1);
    expect(definition).not.toHaveBeenCalled();
  }, TIMEOUT);

  it('reports the error of an extension and leads nowhere, as without it', async () => {
    const failing = defineExtension({ ...fakeExtension, editor: { definition: () => { throw new Error('broken'); } } });
    const { analysis: extension } = await project.analyze(source, createRegistry([failing]));
    const report = vi.fn();

    expect(getTemplateDefinition(extension!, origin.start + 1, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/fake', 'editor.definition');
  }, TIMEOUT);
});

describe('getTemplateDefinition with the definition of the elements of a compiler extension', () => {
  const source = '<b audit="save">x</b><u>none</u>';
  const definition = vi.fn((_element: unknown, { offset }: { offset: number }) => [{ fileName: '/work/audit.json', span: { start: offset, end: offset + 1 } }]);

  it('asks the extension where the compiler leads nowhere, for the elements holding its data', async () => {
    const { analysis: extension } = await project.analyze(source, createRegistry([createAuditExtension({ element: { definition } })]));

    expect(getTemplateDefinition(extension!, 2)).toEqual([{ fileName: '/work/audit.json', span: { start: 2, end: 3 } }]);
    expect(getTemplateDefinition(extension!, source.indexOf('none'))).toEqual([]);
  }, TIMEOUT);

  it('leads nowhere when the extension answers none, gives no function for the elements or throws', async () => {
    const report = vi.fn();
    const none = (await project.analyze(source, createRegistry([createAuditExtension({ element: { definition: () => [] } })]))).analysis!;
    const bare = (await project.analyze(source, createRegistry([createAuditExtension({})]))).analysis!;
    const failing = (await project.analyze(source, createRegistry([createAuditExtension({ element: { definition: () => { throw new Error('broken'); } } })]))).analysis!;

    expect(getTemplateDefinition(none, 2)).toEqual([]);
    expect(getTemplateDefinition(bare, 2)).toEqual([]);
    expect(getTemplateDefinition(failing, 2, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.element.definition');
  }, TIMEOUT);
});
