import { createRegistry } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { readFileSync, rmSync } from 'node:fs';
import type { LanguageService } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuditExtension } from '../testing/audit-extension/audit-extension.utils';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import { getTemplateAttributeValueCompletions, getTemplateBindingCompletions, getTemplateCompletions, getTemplateContentTemplateCompletions, getTemplateExportPartsCompletions, getTemplateExpressionCompletions, getTemplateImportCompletions, getTemplateImportPathCompletions, getTemplateKeyEventCompletions, getTemplateKeywordCompletions, getTemplateSelectorCompletions, getTemplateSourceBindingCompletions, getTemplateStyleCompletions, getTemplateTriggerCompletions } from './template-completions';

const source = '<b title="{ title }">{ items[0].na }</b>';
let project: FixtureProject;
let analysis: TemplateAnalysis;

beforeAll(async () => {
  project = createFixtureProject();
  analysis = (await project.analyze(source)).analysis!;
  // Builds the program and type-checks the shim once, so that the tests ask TypeScript about a warm program
  analysis.languageService.getSemanticDiagnostics(analysis.shimPath);
});

afterAll(() => {
  project.dispose();
});

const names = (offset: number, target = analysis) => getTemplateCompletions(target, offset).map(({ name }) => name);

describe('getTemplateCompletions', () => {
  it('proposes the members of the component for an identifier of an expression', () => {
    expect(names(source.indexOf('title }') + 3)).toEqual(expect.arrayContaining(['items', 'select', 'title']));
  });

  it('proposes the members of an object after a dot, right at the end of the name being typed', () => {
    const completions = getTemplateCompletions(analysis, source.indexOf('na }') + 2);

    expect(completions.map(({ name }) => name)).toEqual(expect.arrayContaining(['id', 'name']));
    expect(completions.find(({ name }) => name === 'id')).toEqual({ name: 'id', kind: 'property', sortText: expect.any(String) });
  });

  it('leaves out the names of the type-check code, but for a member named like one of them', async () => {
    const template = '@let tree = { root: 1 };\n<b title="{ tree.root }">{ items as [string, ] }</b>';
    const { analysis } = await project.analyze(template);
    const inTuple = names(template.indexOf(', ]') + 2, analysis!);

    expect(inTuple).toContain('tree');
    expect(inTuple.filter(name => /^(root|typeCheck|\$\$|__)/.test(name))).toEqual([]);
    expect(names(template.indexOf('root }'), analysis!)).toEqual(['root']);
  });

  it('proposes nothing outside of an expression, when the shim is not in the program or TypeScript has no completions', () => {
    expect(names(1)).toEqual([]);
    expect(names(source.indexOf('title }'), { ...analysis, shimPath: '/missing.ts' })).toEqual([]);

    const languageService = { ...analysis.languageService, getCompletionsAtPosition: () => undefined } as unknown as LanguageService;
    expect(names(source.indexOf('title }'), { ...analysis, languageService })).toEqual([]);
  });
});

describe('getTemplateCompletions of the beginning of $event', () => {
  it.each(['$', '$e', '$ev'])('proposes $event in the parameters of a handler while %s is being written', async beginning => {
    const template = `<b (click)="select(${beginning})">x</b>`;
    const { analysis } = await project.analyze(template);

    expect(names(template.indexOf(beginning) + beginning.length, analysis!)).toContain('$event');
  });

  it('proposes $event in the parameters of the event of a directive while its beginning is being written', async () => {
    const template = '@import { Tooltip } from \'./directives\';\n<b @@tooltip((shown)="select($e)")>x</b>';
    const { analysis } = await project.analyze(template);

    expect(names(template.indexOf('$e') + 2, analysis!)).toContain('$event');
  });
});

describe('getTemplateExpressionCompletions', () => {
  const FOR = '@for (item of items; track item.id) { ';

  /**
   * Returns the completions at the `|` marking the offset of a template, as `name:kind:sortText@start-end`.
   */
  const completionsOf = async (template: string, triggerCharacter?: string) => (await getTemplateExpressionCompletions(project.path('src/app.html'), template.replace('|', ''), template.indexOf('|'), new Map([[project.path('src/app.ts'), ['App']]]), triggerCharacter))
    ?.map(({ name, kind, sortText, replacementSpan }) => `${name}:${kind}:${sortText}@${replacementSpan!.start}-${replacementSpan!.end}`);

  /**
   * Returns the completions at the `|` marking the offset of a template sorted like the editor sorts them, as `name:kind:sortText`.
   */
  const sortedCompletionsOf = async (template: string, triggerCharacter?: string) => (await getTemplateExpressionCompletions(project.path('src/app.html'), template.replace('|', ''), template.indexOf('|'), new Map([[project.path('src/app.ts'), ['App']]]), triggerCharacter))!
    .toSorted((first, second) => first.sortText.localeCompare(second.sortText))
    .map(({ name, kind, sortText }) => `${name}:${kind}:${sortText}`);

  it('proposes the members of the component in an interpolation being written, while the template doesn\'t compile', async () => {
    const completions = await completionsOf('<b>{|</b>');
    expect(completions).toEqual(expect.arrayContaining(['items:property:1@4-4', 'title:property:1@4-4', 'select:method:2@4-4']));
    expect((await completionsOf('<b>{ ti|</b>'))).toContain('title:property:1@5-7');
    expect((await completionsOf('<b title="{ |"></b>'))).toContain('title:property:1@12-12');
    expect((await completionsOf('@import { Child } from \'./child\';\n<my-child label="{ | }"></my-child>'))).toContain('title:property:1@53-53');
  });

  it('sorts the members of the classes of the component first, then the ones of CustomElement, then the ones of the DOM, fields before methods', async () => {
    const completions = await sortedCompletionsOf('<b>{|</b>');

    expect(completions.slice(0, 3)).toEqual(['items:property:1', 'title:property:1', 'select:method:2']);
    expect(completions).toEqual(expect.arrayContaining(['effect:method:4', 'onInit:method:4', 'hidden:property:5', 'click:method:6']));
    // A member of the DOM declared again by the component is one of its own
    expect(completions.filter(completion => completion.startsWith('title:'))).toEqual(['title:property:1']);
  });

  it('proposes the variables of the template in scope first, in the order they are declared, a member named like one of them left out', async () => {
    expect((await sortedCompletionsOf('@for (title of items; track title.id) { { | } }')).slice(0, 9)).toEqual([
      'title:let:0000', '$index:let:0001', '$first:let:0002', '$last:let:0003', '$even:let:0004', '$odd:let:0005', '$count:let:0006',
      'items:property:1', 'select:method:2'
    ]);
  });

  it('proposes only the variables of the template on one of them, and only the members of an object after its dot', async () => {
    expect(await completionsOf(`${FOR}{ item| } }`)).toEqual(['item:let:0000@40-44', '$index:let:0001@40-44', '$first:let:0002@40-44', '$last:let:0003@40-44', '$even:let:0004@40-44', '$odd:let:0005@40-44', '$count:let:0006@40-44']);
    expect(await completionsOf(`${FOR}{ items[0].| } }`)).toEqual(['id:property:11@49-49', 'name:property:11@49-49']);
    // Named as the component is in the type-check code, and after the dots of a spread
    expect(await completionsOf('@let tree = { root: items[0] };\n{ tree.root.| }')).toEqual(['id:property:11@44-44', 'name:property:11@44-44']);
    expect(await completionsOf(`${FOR}{ select(...item|) } }`)).toHaveLength(7);
  });

  it('proposes the methods of the component first on the method an event calls, then the variables and the fields with methods to call', async () => {
    const completions = await sortedCompletionsOf(`${FOR}<b (click)="|">x</b> }`);

    expect(completions.slice(0, 4)).toEqual(['select:method:1', '$event:let:1000', 'item:let:1001', 'items:property:2']);
    expect(completions).toEqual(expect.arrayContaining(['effect:method:3', 'click:method:5', 'parentElement:property:6']));
    // What holds a primitive value has nothing to call
    expect(completions.filter(completion => /^(title|hidden|\$index|LIMIT):/.test(completion))).toEqual([]);
    expect(await completionsOf('<b (click)="se|">x</b>')).toContain('select:method:1@12-14');
    expect(await completionsOf(`${FOR}<b (click)="item|">x</b> }`)).toEqual(['$event:let:1000@50-54', 'item:let:1001@50-54']);
  });

  it('proposes what an event can call of an object after its dot, before its call is written too', async () => {
    project.write('src/cart.ts', [
      'import { CustomElement, type ModelSignal, WebComponent } from \'@xaendar/core\';',
      'import { Status } from \'./utils\';',
      '@WebComponent({ selector: \'my-cart\', templateUrl: \'./app.html\' })',
      'export class Cart extends CustomElement {',
      '  declare busy: ModelSignal<boolean>;',
      '  readonly Status = Status;',
      '  find(index: number): { count: number, save(): void } { return { count: index, save() {} }; }',
      '  store?: { count: number, save(): void, inner: { run(): void } };',
      '  handlers: Record<string, { run(): void }> = {};',
      '}',
      ''
    ].join('\n'));
    const cartCompletionsOf = async (template: string) => (await getTemplateExpressionCompletions(project.path('src/app.html'), template.replace('|', ''), template.indexOf('|'), new Map([[project.path('src/cart.ts'), ['Cart']]])))!.map(({ name }) => name);

    expect(await cartCompletionsOf('<b (click)="busy.|">x</b>')).toEqual(['set']);
    expect(await cartCompletionsOf('<b (click)="busy.|(true)">x</b>')).toEqual(['set']);
    expect(await cartCompletionsOf('<b (click)="store?.|">x</b>')).toEqual(['inner', 'save']);
    expect(await cartCompletionsOf('<b (click)="store!.inner.ru|">x</b>')).toEqual(['run']);
    expect(await cartCompletionsOf('<b (click)="handlers[title].|">x</b>')).toEqual(['run']);
    expect(await cartCompletionsOf('<b (click)="find(1).|">x</b>')).toEqual(['save']);
    // Also of a signal one expression reads twice, which the type-check reads through a constant
    expect(await cartCompletionsOf('{ busy() ? busy() : find(1) && find(1).| }')).toEqual(['count', 'save']);
    expect(await cartCompletionsOf('{ busy() ? bus| : 1 }')).toContain('busy');
    expect((await cartCompletionsOf('{ busy() ? busy() : | }')).filter(name => name.startsWith('__'))).toEqual([]);
    expect(await cartCompletionsOf('<b (click)="find(1).sa|()">x</b>')).toEqual(['save']);
    expect(await cartCompletionsOf('<b (click)="find(tit|).save()">x</b>')).toContain('title');
    expect(await cartCompletionsOf('<b (click)="$event.|">x</b>')).toEqual(expect.arrayContaining(['preventDefault', 'target']));
    expect(await cartCompletionsOf('<b (click)="$event.|">x</b>')).not.toContain('type');
    expect(await cartCompletionsOf('<b (click)="|">x</b>')).toEqual(expect.arrayContaining(['busy', 'handlers', 'store']));
    expect(await cartCompletionsOf('<b (click)="|">x</b>')).not.toContain('Status');
    expect((await cartCompletionsOf('<b (click)="handlers[|">x</b>')).slice(0, 1)).toEqual(['$event']);
    expect(await cartCompletionsOf('<b (click)="handlers[|">x</b>')).toEqual(expect.arrayContaining(['title', 'Status']));
    rmSync(project.path('src/cart.ts'));
  });

  it('proposes $event first in the arguments of the method of an event, also after the ( triggering the completion', async () => {
    expect((await sortedCompletionsOf('<b (click)="select(|">x</b>', '(')).slice(0, 4)).toEqual(['$event:let:0000', 'items:property:1', 'title:property:1', 'select:method:2']);
    expect(await completionsOf('<b (click)="select(|">x</b>', '(')).toContain('$event:let:0000@19-19');
    expect(await completionsOf('<b (click)="select($e|)">x</b>')).toEqual(['$event:let:0000@19-21']);
    expect((await sortedCompletionsOf(`${FOR}<b (click)="select(|)">x</b> }`)).slice(0, 3)).toEqual(['$event:let:0000', 'item:let:0001', '$index:let:0002']);
  });

  it('proposes the variables of the template and the members of the component in the condition of a block, also after the ( opening it', async () => {
    expect((await sortedCompletionsOf('@if (|', '(')).slice(0, 3)).toEqual(['items:property:1', 'title:property:1', 'select:method:2']);
    expect((await sortedCompletionsOf('@if (title) {\n} @else if (|)\n<p></p>')).slice(0, 3)).toEqual(['items:property:1', 'title:property:1', 'select:method:2']);
    expect((await sortedCompletionsOf(`${FOR}@if (|) {\n} }`)).slice(0, 2)).toEqual(['item:let:0000', '$index:let:0001']);
    expect((await sortedCompletionsOf('@switch (|) {\n}')).slice(0, 3)).toEqual(['items:property:1', 'title:property:1', 'select:method:2']);
    expect(await completionsOf('@for (item of ite|')).toContain('items:property:1@14-17');
    expect((await sortedCompletionsOf(`${FOR}@switch (item.id) { @case (|, 2) { a } } }`)).slice(0, 2)).toEqual(['item:let:0000', '$index:let:0001']);
    expect(await completionsOf('@switch (title) { @case (1)\n@case (items[0].|) { a } }')).toEqual(['id:property:11@44-44', 'name:property:11@44-44']);
  });

  it('proposes the variables of the template and the members of the component in the arguments of a @render, also after the ( opening them', async () => {
    const declaration = '\n<template row(label: string, count: number) />';
    expect((await sortedCompletionsOf(`@render row(|${declaration}`, '(')).slice(0, 3)).toEqual(['row:let:0000', 'items:property:1', 'title:property:1']);
    expect(await completionsOf(`@render row(title, ite|)${declaration}`)).toContain('items:property:1@19-22');
  });

  it('proposes the same completions in the first half of a conditional operator, before its : is written too', async () => {
    const first = ['items:property:1', 'title:property:1', 'select:method:2'];
    expect((await sortedCompletionsOf('<b>{ title ? | }</b>')).slice(0, 3)).toEqual(first);
    expect((await sortedCompletionsOf('<b title="{ title ? ti| : \'x\' }"></b>')).slice(0, 3)).toEqual(first);
    expect((await sortedCompletionsOf('<b (click)="select(title ? | : 1)">x</b>')).slice(0, 4)).toEqual(['$event:let:0000', ...first]);
    expect(await completionsOf('<b>{ title ? items[0].| : 1 }</b>')).toEqual(['id:property:11@22-22', 'name:property:11@22-22']);
  });

  it('proposes the values the template imports with the fields of the component, its types left out', async () => {
    const template = '@import { formatDate, Status as State, Row, * as utils } from \'./utils\';\n<b>{|</b>';
    const at = template.indexOf('|');
    const completions = await completionsOf(template);

    expect(completions).toEqual(expect.arrayContaining([`formatDate:function:1@${at}-${at}`, `State:enum:1@${at}-${at}`, `utils:module:1@${at}-${at}`, `title:property:1@${at}-${at}`]));
    // A type, and an export imported already under another name
    expect(completions!.some(completion => completion.startsWith('Row:') || completion.startsWith('Status:'))).toBe(false);
  });

  it('proposes the values of the project the template doesn\'t import yet last, adding their @import, the ones named like a member left out', async () => {
    const header = '@import { formatDate } from \'./utils\';\n';
    const source = `${header}<b>{ LI }</b>`;
    const completions = await getTemplateExpressionCompletions(project.path('src/app.html'), source, source.lastIndexOf(' }'), new Map([[project.path('src/app.ts'), ['App']]]));
    const insertAt = header.indexOf(' }');

    expect(completions!.find(({ name }) => name === 'LIMIT')).toEqual({
      name: 'LIMIT',
      kind: 'const',
      detail: './utils',
      sortText: '9',
      replacementSpan: { start: source.indexOf('LI'), end: source.lastIndexOf(' }') },
      additionalEdits: [{ span: { start: insertAt, end: insertAt }, newText: ', LIMIT' }]
    });
    // Imported already, a member of the component, a type, the class of the component itself
    expect(completions!.filter(({ name }) => ['formatDate', 'title', 'Row', 'App'].includes(name)).map(({ name, sortText }) => `${name}:${sortText}`).toSorted()).toEqual(['formatDate:1', 'title:1']);
  });

  it('proposes no value to import when the files of the project export none', async () => {
    const other = createFixtureProject();
    const tsconfig = JSON.parse(readFileSync(other.path('tsconfig.json'), 'utf-8'));
    other.write('tsconfig.json', JSON.stringify({ ...tsconfig, include: ['src/*.html'] }));
    const completions = await getTemplateExpressionCompletions(other.path('src/app.html'), '<b>{  }</b>', 5, new Map([[other.path('src/app.ts'), ['App']]]));

    expect(completions).toContainEqual(expect.objectContaining({ name: 'title', sortText: '1' }));
    expect(completions!.some(({ sortText }) => sortText === '9')).toBe(false);
    other.dispose();
  });

  it('proposes the functions the template imports or could import on the name of the method an event calls', async () => {
    const template = '@import { formatDate, Status, LIMIT, * as utils } from \'./utils\';\n<b (click)="|">x</b>';
    const at = template.indexOf('|');
    const completions = await completionsOf(template);

    expect(completions).toEqual(expect.arrayContaining([`formatDate:function:1@${at}-${at}`, `utils:module:1@${at}-${at}`]));
    expect(completions!.some(completion => /^(Status|LIMIT|Shape):/.test(completion))).toBe(false);
  });

  it('proposes nothing after the ( of a call triggering the completion in an interpolation', async () => {
    expect(await completionsOf('<b>{ select(| }</b>', '(')).toEqual([]);
  });

  it.each([
    ['an element not closed after it', '<p>{ ti| }</p>\n<div>'],
    ['a void element without its /> after it', '<p>{ ti| }</p>\n<img src="a">'],
    ['a void element without its /> before it', '<img src="a">\n<p>{ ti| }</p>'],
    ['a handler in single quotes after it', '<p>{ ti| }</p>\n<b (click)=\'select()\'>x</b>'],
    ['an interpolation that is no expression before it', '<p>{ select( }</p>\n<p>{ ti| }</p>'],
    ['the end tag of another element', '<b>{ ti|</div>']
  ])('proposes the members of the component with a mistake in the template: %s', async (_name, template) => {
    const offset = template.indexOf('|');
    expect(await completionsOf(template)).toContain(`title:property:1@${offset - 2}-${offset}`);
  });

  it('proposes the variables in scope and the members of their type with a mistake in the template', async () => {
    const template = `@let total = 1;\n<img src="a">\n<input #field />\n${FOR}<b>{ | }</b> }\n<div>`;
    const at = template.indexOf('|');

    expect(await completionsOf(template)).toEqual(expect.arrayContaining(['total', 'field', 'item'].map(name => expect.stringMatching(new RegExp(`^${name}:let:0\\d+@${at}-${at}$`)))));
    expect((await completionsOf(`<img src="a">\n${FOR}<b (click)="select(item.|)">x</b> }`))!.map(completion => completion.split(':')[0])).toEqual(expect.arrayContaining(['id', 'name']));
  });

  it('proposes nothing when the closed template doesn\'t compile either, or leaves out the expression', async () => {
    expect(await completionsOf('<b title="{ a. }">{ ti|</b>')).toEqual([]);
    expect(await completionsOf('@import { Child } from \'./child\';\n<my-child (picked)="select(|)"></my-child>')).toEqual([]);
  });

  it('leaves the offsets not in an expression to the other completions', async () => {
    expect(await completionsOf('<b>ti|</b>')).toBeUndefined();
  });
});

describe('getTemplateKeywordCompletions', () => {
  /**
   * The completions of a keyword in a template of the fixture project, which has no `xaendar.json`.
   */
  const keywordsOf = (source: string, offset: number) => getTemplateKeywordCompletions(project.path('src/app.html'), source, offset);

  /**
   * The names of the blocks proposed after a @client in a directory, whose `xaendar.json` declares what is given.
   */
  const namesIn = (directory: string, config: object) => {
    const source = '@client {\n}\n@';
    project.write(`src/${directory}/xaendar.json`, JSON.stringify(config));

    return getTemplateKeywordCompletions(project.path(`src/${directory}/app.html`), source, source.length)?.map(({ name, sortText }) => [name, sortText]);
  };

  it('proposes the blocks that can be written after a @, as snippets replacing the keyword written so far, proposing the completions of their condition again', () => {
    const source = '@if (a) {\n}\n@el';
    const replacementSpan = { start: 12, end: 15 };

    expect(keywordsOf(source, source.length)).toEqual([
      { name: '@if', kind: 'keyword', sortText: '0', replacementSpan, snippet: '@if ($1) {\n\t$0\n}', retrigger: true },
      { name: '@for', kind: 'keyword', sortText: '1', replacementSpan, snippet: '@for (item of $1) {\n\t$0\n}', retrigger: true },
      { name: '@switch', kind: 'keyword', sortText: '2', replacementSpan, snippet: '@switch ($1) {\n\t@case ($2) {\n\t\t$0\n\t}\n}', retrigger: true },
      { name: '@hydrate', kind: 'keyword', sortText: '3', replacementSpan, snippet: '@hydrate (${1:idle}) {\n\t$0\n}', retrigger: false },
      { name: '@client', kind: 'keyword', sortText: '4', replacementSpan, snippet: '@client {\n\t$0\n}', retrigger: false },
      { name: '@try', kind: 'keyword', sortText: '5', replacementSpan, snippet: '@try {\n\t$1\n} @catch (${2:error}) {\n\t$0\n}', retrigger: false },
      { name: '@defer', kind: 'keyword', sortText: '6', replacementSpan, snippet: '@defer (${1:idle}) {\n\t$0\n}', retrigger: false },
      { name: '@await', kind: 'keyword', sortText: '7', replacementSpan, snippet: '@await ($1) {\n\t$0\n}', retrigger: true },
      { name: '@render', kind: 'keyword', sortText: '8', replacementSpan, snippet: '@render $1($0)', retrigger: false },
      { name: '@let', kind: 'keyword', sortText: '9', replacementSpan, snippet: '@let $1 = $0;', retrigger: false },
      { name: '@else', kind: 'keyword', sortText: '10', replacementSpan, snippet: '@else {\n\t$0\n}', retrigger: false },
      { name: '@else if', kind: 'keyword', sortText: '11', replacementSpan, snippet: '@else if ($1) {\n\t$0\n}', retrigger: true }
    ]);
  });

  it('proposes the blocks following a @defer not written yet, in a project without the rendering on the server too', () => {
    const source = '@defer (idle) {\n} @loading {\n}\n@';
    project.write('src/defer-without-ssr/xaendar.json', '{}');

    expect(getTemplateKeywordCompletions(project.path('src/defer-without-ssr/app.html'), source, source.length)?.slice(-2)).toEqual([
      expect.objectContaining({ name: '@placeholder', snippet: '@placeholder {\n\t$0\n}' }),
      expect.objectContaining({ name: '@error', snippet: '@error (${1:error}) {\n\t$0\n}' })
    ]);
  });

  it('proposes the @loading and the @error following an @await not written yet, the @loading taking no parameters', () => {
    const source = '@await (user) {\n} @error (failure) {\n}\n@';

    expect(keywordsOf(source, source.length)?.at(-1)).toEqual(expect.objectContaining({ name: '@loading', snippet: '@loading {\n\t$0\n}', retrigger: false }));
  });

  it('proposes only @catch after a @try block, with the name of its error to fill', () => {
    const source = '@try {\n}\n@';

    expect(keywordsOf(source, source.length)).toEqual([expect.objectContaining({ name: '@catch', snippet: '@catch (${1:error}) {\n\t$0\n}', retrigger: false })]);
  });

  it('proposes @placeholder after a @client block', () => {
    const source = '@client {\n}\n@';

    expect(keywordsOf(source, source.length)?.at(-1)).toEqual(expect.objectContaining({ name: '@placeholder', snippet: '@placeholder {\n\t$0\n}', retrigger: false }));
  });

  it('leaves out the blocks of the rendering on the server in a project that does not declare it, sorting the others from the first', () => {
    expect(namesIn('keywords-without-ssr', {})).toEqual([['@if', '0'], ['@for', '1'], ['@switch', '2'], ['@try', '3'], ['@defer', '4'], ['@await', '5'], ['@render', '6'], ['@let', '7']]);
  });

  it('proposes the blocks of the rendering on the server in a project declaring it', () => {
    expect(namesIn('keywords-with-ssr', { ssr: { entry: 'src/entry-server' } })?.map(([name]) => name)).toEqual(expect.arrayContaining(['@hydrate', '@client', '@placeholder']));
  });

  it('proposes @case and @default in a @switch block, @import before anything else, proposing the completions of its path again', () => {
    const switchBlock = '@switch (a) {\n  @';

    expect(keywordsOf(switchBlock, switchBlock.length)?.map(({ snippet, retrigger }) => [snippet, retrigger])).toEqual([['@case ($1) {\n\t$0\n}', false], ['@default {\n\t$0\n}', false]]);
    expect(keywordsOf('@', 1)?.at(-1)).toEqual(expect.objectContaining({ snippet: '@import { $2 } from \'$1\';', retrigger: true }));
  });

  it('leaves the offsets not on the keyword of a block to the other completions', () => {
    expect(keywordsOf('<b @@', 5)).toBeUndefined();
  });
});

describe('getTemplateSourceBindingCompletions', () => {
  const imports = '@import { Child } from \'./child\';\n@import { Tooltip } from \'./directives\';\n';

  it('proposes the bindings read from the imports of the source, without an analysis of the template', async () => {
    const source = `${imports}<p @@tooltip(text="a" (`;
    const completions = await getTemplateSourceBindingCompletions(project.path('src/never-analyzed.html'), source, source.length);

    expect(completions?.map(({ name }) => name)).toEqual(['shown']);
  });

  it('proposes the events of a component on the name of an attribute, while the template cannot be lexed', async () => {
    const source = `${imports}<my-child (`;
    const completions = await getTemplateSourceBindingCompletions(project.path('src/never-analyzed.html'), source, source.length);

    expect(completions?.map(({ name }) => name)).toEqual(['closed', 'picked']);
  });

  it('leaves the offsets not on the name of a binding to the other completions', async () => {
    expect(await getTemplateSourceBindingCompletions(project.path('src/never-analyzed.html'), `${imports}<p>{ ti`, imports.length + 9)).toBeUndefined();
  });
});

describe('getTemplateStyleCompletions', () => {
  it('proposes the CSS properties after style., replacing what follows it', () => {
    const source = '<div style.fo';
    const completions = getTemplateStyleCompletions(source, source.length)!;
    expect(completions.map(({ name }) => name)).toContain('font-size');
    expect(completions[0].replacementSpan).toEqual({ start: 11, end: 13 });
  });

  it('proposes the units of CSS after the property, none for a custom property', () => {
    const source = '<div style.width.p';
    const completions = getTemplateStyleCompletions(source, source.length)!;
    expect(completions.map(({ name }) => name)).toContain('px');
    expect(completions[0].replacementSpan).toEqual({ start: 17, end: 18 });
    expect(getTemplateStyleCompletions('<div style.--x.', 15)).toEqual([]);
  });

  it('proposes nothing elsewhere, in a directive or on another binding', () => {
    expect(getTemplateStyleCompletions('<div class.', 11)).toBeUndefined();
    expect(getTemplateStyleCompletions('<div style', 10)).toBeUndefined();
    expect(getTemplateStyleCompletions('<div @@tip(style.', 17)).toBeUndefined();
    expect(getTemplateStyleCompletions('text style.', 11)).toBeUndefined();
  });
});

describe('getTemplateKeyEventCompletions', () => {
  const namesAt = (source: string) => getTemplateKeyEventCompletions(source, source.length)?.map(({ name }) => name);

  it('proposes the keys, the modifiers and code after keydown. or keyup., replacing the key being written', () => {
    const source = '<input (keydown.en';
    const completions = getTemplateKeyEventCompletions(source, source.length)!;
    expect(completions.map(({ name }) => name)).toEqual(['enter', 'escape', 'space', 'tab', 'backspace', 'delete', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown', 'alt', 'control', 'meta', 'shift', 'code']);
    expect(completions[0].replacementSpan).toEqual({ start: 16, end: 18 });
    expect(namesAt('<my-el @if (on) { (keyup.')).toContain('escape');
  });

  it('leaves out the modifiers already written, and proposes the modifiers alone after code', () => {
    expect(namesAt('<input (keydown.Shift.control.')).toEqual(expect.arrayContaining(['enter', 'alt', 'meta', 'code']));
    expect(namesAt('<input (keydown.Shift.control.')).not.toContain('shift');
    expect(namesAt('<input (keydown.code.alt.')).toEqual(['control', 'meta', 'shift']);
  });

  it('proposes nothing elsewhere, on another event or on an attribute', () => {
    expect(namesAt('<input (keydown')).toBeUndefined();
    expect(namesAt('<input (click.')).toBeUndefined();
    expect(namesAt('<input keydown.')).toBeUndefined();
    expect(namesAt('text (keydown.')).toBeUndefined();
  });
});

describe('getTemplateBindingCompletions', () => {
  const imports = '@import { Child } from \'./child\';\n@import { Tooltip, Media } from \'./directives\';\n';
  let metadatas: TemplateAnalysis['metadatas'];

  beforeAll(async () => {
    metadatas = (await project.analyze(`${imports}<my-child label="a"></my-child>`)).analysis!.metadatas;
  });

  /**
   * Returns the completions at the end of a template being written after the imports, as `name@start-end`.
   */
  const completionsOf = (template: string) => getTemplateBindingCompletions(metadatas, `${imports}${template}`, imports.length + template.length)
    ?.map(({ name, kind, sortText, replacementSpan }) => `${name}:${kind}:${sortText}@${replacementSpan!.start - imports.length}-${replacementSpan!.end - imports.length}`);

  it('proposes the inputs of a component, aliased ones included, then its events, on the name of an attribute', () => {
    expect(completionsOf('<my-child la')).toEqual(['label:property:0@10-12', 'size:property:0@10-12', '(closed):event:1@10-12', '(picked):event:1@10-12']);
  });

  it('proposes the models of a component as two-way bindings, and their events of change, on the name of an attribute, of a two-way binding and of an event', () => {
    const counter = { type: 'component', selector: 'my-counter', properties: new Map([['value', {}], ['label', {}]]), events: new Map([['valueChange', {}], ['labelChanged', {}]]) } as unknown as TemplateAnalysis['metadatas'][number];
    const counterCompletionsOf = (template: string) => getTemplateBindingCompletions([counter], template, template.length)
      ?.map(({ name, kind, replacementSpan }) => `${name}:${kind}@${replacementSpan!.start}-${replacementSpan!.end}`);

    expect(counterCompletionsOf('<my-counter ')).toEqual(['value:property@12-12', 'label:property@12-12', '[(value)]:property@12-12', '(valueChange):event@12-12', '(labelChanged):event@12-12']);
    expect(counterCompletionsOf('<my-counter [(va')).toEqual(['value:property@14-16']);
    expect(counterCompletionsOf('<my-counter (')).toEqual(['valueChange:event@13-13', 'labelChanged:event@13-13']);
    expect(completionsOf('<my-child [(')).toEqual([]);
  });

  it('proposes the inputs of the customized built-in element the is written before the binding names', () => {
    const copy = { type: 'component', selector: 'copy-button', extends: 'button', properties: new Map([['label', {}]]), events: new Map() } as unknown as TemplateAnalysis['metadatas'][number];

    expect(getTemplateBindingCompletions([copy], '<button is="copy-button" ', 25)?.map(({ name }) => name)).toEqual(['label']);
    expect(getTemplateBindingCompletions([copy], '<button ', 8)).toEqual([]);
  });

  it('proposes the events of a component, inherited ones included, after the ( of an event', () => {
    expect(completionsOf('<my-child (')).toEqual(['closed:event:1@11-11', 'picked:event:1@11-11']);
  });

  it('proposes the bindings of the directive whose parentheses hold the name', () => {
    expect(completionsOf('<my-child @@tooltip(')).toEqual(['text:property:0@20-20', '(shown):event:1@20-20']);
    expect(completionsOf('<my-child @@tooltip((')).toEqual(['shown:event:1@21-21']);
    expect(completionsOf('<my-child *media(')).toEqual(['query:property:0@17-17']);
  });

  it('proposes nothing on an element or directive that is not imported, even while the template doesn\'t compile', () => {
    expect(completionsOf('<div ')).toEqual([]);
    expect(completionsOf('<my-child @@missing(')).toEqual([]);
  });

  it('leaves to the other completions the offsets not on the name of an attribute or event', () => {
    expect(completionsOf('<my-child label="')).toBeUndefined();
    expect(completionsOf('{ la')).toBeUndefined();
  });
});

describe('getTemplateExportPartsCompletions', () => {
  const imports = '@import { Child } from \'./child\';\n';

  /**
   * Returns the completions at the end of a template being written after the imports, as `name@start-end`.
   */
  const completionsOf = async (template: string) => (await getTemplateExportPartsCompletions(project.path('src/app.html'), `${imports}${template}`, imports.length + template.length))
    ?.map(({ name, replacementSpan }) => `${name}@${replacementSpan!.start - imports.length}-${replacementSpan!.end - imports.length}`);

  beforeAll(() => {
    project.write('src/child.html', '<b part="label"></b><i part.icon="{1}"></i>');
  });

  it('proposes the parts of the component in its exportparts, but the ones listed already, on the name being written', async () => {
    expect(await completionsOf('<my-child label="a" exportparts="')).toEqual(['label@33-33', 'icon@33-33']);
    expect(await completionsOf('<my-child label="a" exportparts="label: text, ic')).toEqual(['icon@46-48']);
    expect(await completionsOf('<my-child exportparts=\'lab')).toEqual(['label@23-26', 'icon@23-26']);
    expect(await completionsOf('<my-child attr.exportparts="')).toEqual(['label@28-28', 'icon@28-28']);
    expect(await completionsOf('<my-child EXPORTPARTS="ic')).toEqual(['label@23-25', 'icon@23-25']);
  });

  it('proposes nothing for the name a part is forwarded by, nor outside the value of an exportparts of a component', async () => {
    expect(await completionsOf('<my-child exportparts="label: ')).toBeUndefined();
    expect(await completionsOf('<my-child title="')).toBeUndefined();
    expect(await completionsOf('<div exportparts="')).toBeUndefined();
    expect(await completionsOf('<my-child @@tip(exportparts="')).toBeUndefined();
    expect(await completionsOf('<p>exportparts="</p>')).toBeUndefined();
  });
});

describe('getTemplateContentTemplateCompletions', () => {
  const imports = '@import { Child } from \'./child\';\n@import { List } from \'./list\';\n';

  /**
   * Returns the completions at the end of a template being written after the imports.
   */
  const completionsOf = async (template: string) => (await getTemplateContentTemplateCompletions(listProject.path('src/app.html'), `${imports}${template}`, imports.length + template.length))
    ?.map(({ name, detail, snippet, replacementSpan }) => ({ name, detail, snippet, span: [replacementSpan!.start - imports.length, replacementSpan!.end - imports.length] }));

  let listProject: FixtureProject;

  beforeAll(() => {
    listProject = createFixtureProject();
    listProject.write('src/list.html', '');
    listProject.write('src/list.ts', [
      'import { Query, QuerySignal, TemplateRef, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-list\', templateUrl: \'./list.html\' })',
      'export class List {',
      '  @Query.contentTemplate(\'row\') public accessor row!: QuerySignal<TemplateRef<[]> | null>;',
      '  @Query.contentTemplateRequired(\'empty\') public accessor empty!: QuerySignal<TemplateRef<[]>>;',
      '  @Query.contentTemplateAll(\'column\') public accessor columns!: unknown;',
      '}',
      ''
    ].join('\n'));
  });

  afterAll(() => {
    listProject.dispose();
  });

  it('proposes the templates the component reads from its content on the name of a <template> among its children', async () => {
    expect(await completionsOf('<my-list>\n  <template ro')).toEqual([
      { name: 'row', detail: 'Content template', snippet: 'row($1)$0', span: [22, 24] },
      { name: 'empty', detail: 'Content template (required)', snippet: 'empty($1)$0', span: [22, 24] },
      { name: 'column', detail: 'Content template (any number)', snippet: 'column($1)$0', span: [22, 24] }
    ]);
  });

  it('proposes nothing for a component reading no template, an element that is no component, nor outside the name of a <template>', async () => {
    expect(await completionsOf('<my-child><template ')).toBeUndefined();
    expect(await completionsOf('<div><template ')).toBeUndefined();
    expect(await completionsOf('<my-list><b ')).toBeUndefined();
  });
});

describe('getTemplateSelectorCompletions', () => {
  const imports = '@import { Child } from \'./child\';\n@import { Tooltip, Media as M } from \'./directives\';\n';

  /**
   * Returns the completions at the end of a template being written after the imports, as `name:kind@start-end`.
   */
  const completionsOf = async (template: string, header = imports) => (await getTemplateSelectorCompletions(project.path('src/app.html'), `${header}${template}`, header.length + template.length))
    ?.map(({ name, kind, sortText, replacementSpan }) => `${name}:${kind}:${sortText}@${replacementSpan!.start - header.length}-${replacementSpan!.end - header.length}`);

  it('proposes the components and the directives of an imported scope by their qualified selector, with their class', async () => {
    project.write('src/scopes.ts', 'import { createScope } from \'@xaendar/core\';\nimport { Child } from \'./child\';\nimport { Tooltip } from \'./directives\';\nexport const legacy = createScope(\'legacy\', { elements: { \'old-child\': Child }, directives: { tip: Tooltip } });\nexport const plain = 1;\n');
    const header = '@import { legacy, plain } from \'./scopes\';\n@import { Missing } from \'./missing\';\n';

    expect(await completionsOf('<leg', header)).toEqual(expect.arrayContaining(['legacy:old-child:component:0@1-4']));
    expect(await completionsOf('<p @@legacy:', header)).toEqual(expect.arrayContaining(['legacy:tip:directive:0@5-12']));
    const completions = await getTemplateSelectorCompletions(project.path('src/app.html'), `${header}<`, header.length + 1);
    expect(completions!.find(({ name }) => name === 'legacy:old-child')!.detail).toBe('Child - scope legacy');
    const bindings = (await getTemplateSourceBindingCompletions(project.path('src/app.html'), `${header}<legacy:old-child `, header.length + 18))?.map(({ name }) => name);
    expect(bindings).toContain('label');
  });

  it('proposes the imported components after the < of a tag, while the template doesn\'t compile', async () => {
    expect(await completionsOf('<')).toEqual(['my-child:component:0@1-1']);
    expect(await completionsOf('<p>x</p>\n<my-')).toEqual(['my-child:component:0@10-13']);
  });

  it('proposes the imported directives after the @@ or the * of a binding', async () => {
    expect(await completionsOf('<my-child @@')).toEqual(['tooltip:directive:0@12-12', 'media:directive:0@12-12']);
    expect(await completionsOf('<my-child *me')).toEqual(['tooltip:directive:0@11-13', 'media:directive:0@11-13']);
  });

  it('proposes the components of the project that are not imported yet, with the import to add, after the imported ones', async () => {
    const completions = await getTemplateSelectorCompletions(project.path('src/app.html'), '<', 1);

    expect(completions).toEqual([{
      name: 'my-child',
      kind: 'component',
      detail: 'Child - ./child',
      sortText: '1',
      replacementSpan: { start: 1, end: 1 },
      additionalEdits: [{ span: { start: 0, end: 0 }, newText: '@import { Child } from \'./child\';\n' }]
    }]);
  });

  it('proposes the directives not imported yet after the imported ones, adding them to the statement importing from their module', async () => {
    const header = '@import { Child } from \'./child\';\n@import { Tooltip } from \'./directives\';\n';
    const completions = await getTemplateSelectorCompletions(project.path('src/app.html'), `${header}<my-child @@`, header.length + 12);
    const insertAt = header.indexOf(' }', header.indexOf('Tooltip'));

    expect(completions!.map(({ name, sortText }) => `${name}:${sortText}`)).toEqual(['tooltip:0', 'media:1']);
    expect(completions![1].detail).toBe('Media - ./directives');
    expect(completions![1].additionalEdits).toEqual([{ span: { start: insertAt, end: insertAt }, newText: ', Media' }]);
  });

  it('imports a component named like a name the template declares under another name', async () => {
    project.write('src/other/child.ts', 'import { WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'other-child\', templateUrl: \'./child.html\' })\nexport class Child { }\nexport const OTHER = 1;\n');
    project.write('src/other/child.html', '');
    /**
     * Returns the edit importing the component other-child after the header given, and the template it gives.
     */
    const importOf = async (header: string) => {
      const source = `${header}\n<`;
      const { span, newText } = (await getTemplateSelectorCompletions(project.path('src/app.html'), source, source.length))!.find(({ name }) => name === 'other-child')!.additionalEdits![0];
      return { newText, template: `${source.slice(0, span.start)}${newText}${source.slice(span.end)}other-child></other-child>` };
    };

    const renamed = await importOf('@import { Child } from \'./child\';');
    expect(renamed.newText).toBe('\n@import { Child as Child2 } from \'./other/child\';');
    expect((await project.analyze(renamed.template)).error).toBeUndefined();
    expect((await importOf('@import { Child } from \'./child\';\n@import { Tooltip as Child2 } from \'./directives\';')).newText).toBe('\n@import { Child as Child3 } from \'./other/child\';');
    const added = await importOf('@import { Child } from \'./child\';\n@import { OTHER } from \'./other/child\';');
    expect(added.newText).toBe(', Child as Child2');
    expect((await project.analyze(added.template)).error).toBeUndefined();
  });

  it('writes the import of a component not imported yet after the last statement', async () => {
    const header = '@import { Tooltip, Media } from \'./directives\';';
    const [completion] = (await getTemplateSelectorCompletions(project.path('src/app.html'), `${header}\n<`, header.length + 2))!;

    expect(completion.additionalEdits).toEqual([{ span: { start: header.length, end: header.length }, newText: '\n@import { Child } from \'./child\';' }]);
  });

  it('proposes a customized built-in element as the tag it extends with its is, imported or not', async () => {
    const other = createFixtureProject();
    other.write('src/copy-button.ts', 'import { WebComponent } from \'@xaendar/core\';\n@WebComponent({ selector: \'copy-button\', extends: \'button\' })\nexport class CopyButton { }\n');
    const header = '@import { CopyButton } from \'./copy-button\';\n';
    const namesOf = async (source: string) => (await getTemplateSelectorCompletions(other.path('src/app.html'), source, source.length))?.map(({ name }) => name);

    expect(await namesOf(`${header}<`)).toContain('button is="copy-button"');
    expect(await namesOf('<')).toContain('button is="copy-button"');
    other.dispose();
  });

  it('proposes only the imported ones when the project declares nothing else', async () => {
    const other = createFixtureProject();
    other.write('src/child.ts', 'export {};\n');
    other.write('src/directives.ts', 'export {};\n');

    expect(await getTemplateSelectorCompletions(other.path('src/app.html'), '<', 1)).toEqual([]);
    other.dispose();
  });

  it('leaves to the other completions the offsets not on a selector', async () => {
    expect(await completionsOf('<my-child la')).toBeUndefined();
    expect(await completionsOf('{ title }')).toBeUndefined();
  });
});

describe('getTemplateImportCompletions', () => {
  /**
   * Returns the completions at the `|` marking the offset of a template, as `name:kind:detail@start-end`.
   */
  const completionsOf = async (template: string) => (await getTemplateImportCompletions(project.path('src/app.html'), template.replace('|', ''), template.indexOf('|')))
    ?.map(({ name, kind, detail, replacementSpan }) => `${name}:${kind}:${detail}@${replacementSpan!.start}-${replacementSpan!.end}`);

  it('proposes the components and directives of the module between the braces of an @import', async () => {
    expect(await completionsOf('@import { | } from \'./directives\';')).toEqual(['Tooltip:directive:tooltip@10-10', 'Media:directive:media@10-10']);
    expect(await completionsOf('@import { | } from \'./child\';')).toEqual(['Child:component:my-child@10-10']);
    expect(await completionsOf('@import { Med| } from \'./directives\';')).toEqual(['Tooltip:directive:tooltip@10-13', 'Media:directive:media@10-13']);
  });

  it('leaves out the symbols already imported', async () => {
    expect(await completionsOf('@import { Tooltip, | } from \'./directives\';')).toEqual(['Media:directive:media@19-19']);
  });

  it('proposes the other exports of the module with what they declare, the default one as a snippet naming it', async () => {
    expect(await completionsOf('@import { LIMIT, | } from \'./utils\';')).toEqual([
      'formatDate:function:undefined@17-17',
      'title:function:undefined@17-17',
      'default:function:undefined@17-17',
      'Status:enum:undefined@17-17',
      'Row:interface:undefined@17-17',
      'Shape:class:undefined@17-17'
    ]);
    const completions = await getTemplateImportCompletions(project.path('src/app.html'), '@import {  } from \'./utils\';', 10);
    expect(completions!.find(({ name }) => name === 'default')).toEqual(expect.objectContaining({ snippet: 'default as $1', sortText: '1' }));
  });

  it('proposes the exports of a package, and the components of a module reached through an alias of the project', async () => {
    expect(await completionsOf('@import { | } from \'@app/child\';')).toEqual(['Child:component:my-child@10-10']);
    // The declarations of a package are part of the program once the template imports from it
    await project.analyze('@import { formatPrice } from \'@acme/format\';\n{ formatPrice(1) }');
    expect(await completionsOf('@import { formatPrice, | } from \'@acme/format\';')).toEqual(['CURRENCY:const:undefined@23-23']);
  });

  it('leaves out the names the compiled templates alone use of the packages of Xaendar, not the ones of others', async () => {
    const lib = createFixtureProject();
    const lines = 'export const _internal: number;\nexport const shared: number;\n';
    lib.write('stubs/core.ts', lines.replaceAll(': number', ' = 1'));
    lib.write('src/utils.ts', lines.replaceAll(': number', ' = 1'));
    const namesOf = async (path: string) => (await getTemplateImportCompletions(lib.path('src/app.html'), `@import {  } from '${path}';`, 10))?.map(({ name }) => name);

    expect(await namesOf('@xaendar/core')).toEqual(['shared']);
    expect(await namesOf('./utils')).toEqual(['_internal', 'shared']);
    lib.dispose();
  });

  it('proposes the exports of a module whose metadata cannot be extracted as they are, the analysis telling the error of the class', async () => {
    project.write('src/clash.ts', [
      'import { InputSignal, Property, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'clash-el\', templateUrl: \'./clash.html\' })',
      'export class Clash {',
      '  @Property(\'\') accessor first!: InputSignal<string>;',
      '  @Property(\'\', { alias: \'first\' }) accessor second!: InputSignal<string>;',
      '}',
      'export function helper(): void {}',
      ''
    ].join('\n'));

    expect(await completionsOf('@import { | } from \'./clash\';')).toEqual(['helper:function:undefined@10-10', 'Clash:class:undefined@10-10']);
  });

  it('proposes nothing for a module that cannot be resolved, and leaves to the other completions the offsets not on a symbol of an @import', async () => {
    expect(await completionsOf('@import { | } from \'./missing\';')).toEqual([]);
    expect(await completionsOf('@import { Child } from \'./child\';\n<|')).toBeUndefined();
  });
});

describe('getTemplateImportPathCompletions', () => {
  const imports = '@import { A } from \'';

  /**
   * Returns the completions at the `|` marking the offset of a template, as `name:kind@start-end`, sorted.
   */
  const completionsOf = (template: string) => getTemplateImportPathCompletions(project.path('src/app.html'), template.replace('|', ''), template.indexOf('|'))
    ?.map(({ name, kind, replacementSpan }) => `${name}:${kind}@${replacementSpan!.start}-${replacementSpan!.end}`)
    .sort();

  it('proposes the relative prefixes for the first segment of the path', () => {
    expect(completionsOf(`${imports}|';`)).toEqual(['../:directory@20-20', './:directory@20-20']);
  });

  it('proposes the modules and the directories of the directory written so far', () => {
    project.write('src/ui/button.ts', '');
    project.write('src/ui/button.spec.ts', '');

    expect(completionsOf(`${imports}./|';`)).toEqual(expect.arrayContaining(['app:script@22-22', 'child:script@22-22', 'directives:script@22-22', 'ui/:directory@22-22']));
    expect(completionsOf(`${imports}./ui/bu|';`)).toEqual(['button:script@25-27']);
    expect(completionsOf(`${imports}../|';`)).toEqual(expect.arrayContaining(['src/:directory@23-23']));
  });

  it('proposes nothing for a package path or a directory that does not exist, and leaves to the other completions the offsets not in a path', () => {
    expect(completionsOf(`${imports}@scope/|';`)).toEqual([]);
    expect(completionsOf(`${imports}./missing/|';`)).toEqual([]);
    expect(completionsOf('@import { | } from \'./child\';')).toBeUndefined();
  });
});

describe('getTemplateTriggerCompletions', () => {
  it('proposes the triggers of a @defer as snippets replacing the name written so far, the time of timer to fill, proposing the completions again after when and prefetch', () => {
    const source = '@defer (idle, ti';
    const replacementSpan = { start: 14, end: 16 };

    expect(getTemplateTriggerCompletions(source, source.length)).toEqual([
      { name: 'load', kind: 'keyword', sortText: '0', replacementSpan, snippet: 'load', retrigger: false },
      { name: 'timer', kind: 'keyword', sortText: '1', replacementSpan, snippet: 'timer(${1:500ms})', retrigger: false },
      { name: 'visible', kind: 'keyword', sortText: '2', replacementSpan, snippet: 'visible', retrigger: false },
      { name: 'interaction', kind: 'keyword', sortText: '3', replacementSpan, snippet: 'interaction', retrigger: false },
      { name: 'hover', kind: 'keyword', sortText: '4', replacementSpan, snippet: 'hover', retrigger: false },
      { name: 'when', kind: 'keyword', sortText: '5', replacementSpan, snippet: 'when $0', retrigger: true },
      { name: 'prefetch', kind: 'keyword', sortText: '6', replacementSpan, snippet: 'prefetch ', retrigger: true }
    ]);
  });

  it('proposes the parameters of a @loading with their time to fill', () => {
    const source = '@defer { } @loading (';

    expect(getTemplateTriggerCompletions(source, source.length)?.map(({ name, snippet }) => [name, snippet])).toEqual([
      ['after', 'after ${1:100ms}'],
      ['minimum', 'minimum ${1:500ms}']
    ]);
  });

  it('leaves the offsets not on the name of a trigger or of a parameter to the other completions', () => {
    const source = '@defer (when re';

    expect(getTemplateTriggerCompletions(source, source.length)).toBeUndefined();
  });
});

describe('the completions inside the blocks of a compiler extension', () => {
  const registry = createRegistry([fakeExtension]);
  const imports = '@import { Child } from \'./child\';\n';
  const path = () => project.path('src/extended.html');

  it('proposes the bindings of a component, and its selector, written inside a block of an extension', async () => {
    const binding = `${imports}@shout (title) { <my-child (`;
    const selector = `${imports}@shout (title) { <my-`;

    expect((await getTemplateSourceBindingCompletions(path(), binding, binding.length, registry))?.map(({ name }) => name)).toEqual(['closed', 'picked']);
    expect((await getTemplateSelectorCompletions(path(), selector, selector.length, registry))?.map(({ name }) => name)).toContain('my-child');
  });

  it('proposes the blocks, the triggers, the styles and the key events written inside a block of an extension', () => {
    const block = '@shout (title) { ';
    const keyword = `${block}@`;
    const trigger = `${block}@defer (`;
    const style = `${block}<div style.fo`;
    const key = `${block}<div (keydown.`;

    expect(getTemplateKeywordCompletions(path(), keyword, keyword.length, registry)?.map(({ name }) => name)).toContain('@if');
    const proposed = getTemplateKeywordCompletions(path(), keyword, keyword.length, registry)!;
    expect(proposed.filter(({ name }) => name === '@shout' || name === '@bang' || name === '@other').map(({ name, kind, detail, snippet, sortText, replacementSpan }) => [name, kind, detail, snippet, sortText, replacementSpan])).toEqual([
      ['@shout', 'keyword', 'Renders its content with a text in capitals', '@shout (${1:text}) {\n  $0\n}', String(proposed.length - 2), { start: block.length, end: keyword.length }],
      ['@bang', 'keyword', undefined, undefined, String(proposed.length - 1), { start: block.length, end: keyword.length }]
    ]);
    expect(getTemplateTriggerCompletions(trigger, trigger.length, registry)?.map(({ name }) => name)).toContain('idle');
    expect(getTemplateStyleCompletions(style, style.length, registry)?.map(({ name }) => name)).toContain('font-size');
    expect(getTemplateKeyEventCompletions(key, key.length, registry)?.map(({ name }) => name)).toContain('enter');
    expect(getTemplateBindingCompletions([], `${block}<my-child (`, block.length + 11, registry)).toEqual([]);
  });

  it('proposes the members of the component in an expression written inside a block of an extension', async () => {
    const source = '@shout (title) { { ite } }';
    const completions = await getTemplateExpressionCompletions(path(), source, source.indexOf('ite') + 3, new Map([[project.path('src/app.ts'), ['App']]]), undefined, registry);

    expect(completions?.map(({ name }) => name)).toContain('items');
  });

  it('proposes the content templates and the parts of a component written inside a block of an extension', async () => {
    const parts = `${imports}@shout (title) { <my-child exportparts="`;
    const contents = `${imports}@shout (title) { <my-child><template `;
    project.write('src/child.html', '<b part="label"></b>');

    expect((await getTemplateExportPartsCompletions(path(), parts, parts.length, registry))?.map(({ name }) => name)).toEqual(['label']);
    expect(await getTemplateContentTemplateCompletions(path(), contents, contents.length, registry)).toBeUndefined();
  });
});

describe('the keywords of the extensions in getTemplateKeywordCompletions', () => {
  const registry = createRegistry([fakeExtension]);
  const path = () => project.path('src/app.html');

  it('proposes them after the ones of the compiler, as their extension describes them', () => {
    const source = '@';
    const proposed = getTemplateKeywordCompletions(path(), source, 1, registry)!;

    expect(proposed.slice(-2).map(({ name, detail, snippet }) => [name, detail, snippet])).toEqual([
      ['@shout', 'Renders its content with a text in capitals', '@shout (${1:text}) {\n  $0\n}'],
      ['@bang', undefined, undefined]
    ]);
    expect(proposed.map(({ sortText }) => sortText)).toEqual(proposed.map((_, index) => String(index)));
  });

  it('proposes the branches of an extension only after its block', () => {
    const after = '@shout (title) { a } @';
    const elsewhere = '@if (x) { a } @';

    expect(getTemplateKeywordCompletions(path(), after, after.length, registry)?.map(({ name, detail }) => [name, detail]).filter(([name]) => name === '@other')).toEqual([['@other', 'Renders when the text of the @shout is empty']]);
    expect(getTemplateKeywordCompletions(path(), elsewhere, elsewhere.length, registry)?.map(({ name }) => name)).not.toContain('@other');
  });

  it('proposes none without extensions', () => {
    expect(getTemplateKeywordCompletions(path(), '@', 1)?.map(({ name }) => name)).not.toContain('@shout');
  });
});

describe('the attributes the extensions propose', () => {
  const attributes = vi.fn(({ attribute, attributes: written, tagName, span }: { attribute?: string, attributes: readonly string[], tagName: string, span: { start: number, end: number } }) => attribute === undefined
    ? [{ name: 'audit', detail: `on ${tagName} after ${written.join(',')}`, insert: 'audit="$1"', retrigger: true }]
    : [{ name: `a${span.start}-${span.end}` }]);
  const registry = createRegistry([createAuditExtension({ attributes })]);
  const imports = '@import { Child } from \'./child\';\n';
  let metadatas: TemplateAnalysis['metadatas'];

  beforeAll(async () => {
    metadatas = (await project.analyze(`${imports}<my-child label="a"></my-child>`)).analysis!.metadatas;
  });

  it('proposes them on the name of an attribute of an element that is no component, with what it asks', () => {
    const template = '<b title="x" ti rel="y">z</b>';
    const completions = getTemplateBindingCompletions([], template, template.indexOf('ti ') + 2, registry, '/work/a.xd.component.html');

    expect(completions).toEqual([{ name: 'audit', kind: 'property', sortText: '2', detail: 'on b after title,rel', replacementSpan: { start: 13, end: 15 }, snippet: 'audit="$1"', retrigger: true }]);
    expect(attributes.mock.calls.at(-1)![0]).toEqual(expect.objectContaining({ templatePath: '/work/a.xd.component.html', source: template, offset: 15, tagName: 'b', attributes: ['title', 'rel'], span: { start: 13, end: 15 }, registry }));
  });

  it('proposes them after the inputs and the events of a component, and on a directive-less tag only', () => {
    const template = `${imports}<my-child la`;

    expect(getTemplateBindingCompletions(metadatas, template, template.length, registry)?.map(({ name }) => name)).toEqual(['label', 'size', '(closed)', '(picked)', 'audit']);
    expect(getTemplateBindingCompletions(metadatas, `${template} (`, template.length + 2, registry)?.map(({ name }) => name)).toEqual(['closed', 'picked']);
    expect(getTemplateBindingCompletions([], '<b @@tooltip(', 13, registry)).toEqual([]);
  });

  it('proposes nothing on a template without extensions, an extension with no function for them or one that throws, which is reported', () => {
    const report = vi.fn();
    const failing = createRegistry([createAuditExtension({ attributes: () => { throw new Error('broken'); } })]);

    expect(getTemplateBindingCompletions([], '<b ', 3, createRegistry([]))).toEqual([]);
    expect(getTemplateBindingCompletions([], '<b ', 3, createRegistry([createAuditExtension({})]))).toEqual([]);
    expect(getTemplateBindingCompletions([], '<b ', 3, failing, '/work/a.xd.component.html', report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.attributes');
  });

  it('also proposes them from the imports of the source, as the bindings are', async () => {
    const template = `${imports}<b ti`;

    expect((await getTemplateSourceBindingCompletions(project.path('src/never-analyzed.html'), template, template.length, registry))?.map(({ name }) => name)).toEqual(['audit']);
  });

  it('proposes what the value of an attribute can be, on the text written between its quotes', () => {
    const template = '<b audit="sa">x</b>';
    const completions = getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, template.indexOf('sa') + 2, registry);

    expect(completions).toEqual([{ name: 'a10-12', kind: 'string', sortText: '2', detail: undefined, replacementSpan: { start: 10, end: 12 }, snippet: undefined, retrigger: undefined }]);
    expect(attributes.mock.calls.at(-1)![0]).toEqual(expect.objectContaining({ tagName: 'b', attribute: 'audit', attributes: ['audit'] }));
  });

  it('proposes nothing out of the value of an attribute, in a template without extensions or when no extension proposes any', () => {
    const template = '<b audit="sa">x</b>';
    const offset = template.indexOf('sa') + 2;

    expect(getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, template.indexOf('>'), registry)).toBeUndefined();
    expect(getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, offset)).toBeUndefined();
    expect(getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, offset, createRegistry([]))).toBeUndefined();
    expect(getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, offset, createRegistry([createAuditExtension({ attributes: () => undefined })]))).toBeUndefined();
    expect(getTemplateAttributeValueCompletions('/work/a.xd.component.html', template, offset, createRegistry([createAuditExtension({ attributes: () => [] })]))).toBeUndefined();
  });
});
