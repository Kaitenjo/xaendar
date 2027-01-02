import { readFileSync } from 'node:fs';
import { createRegistry } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { createSourceFile, type Diagnostic, DiagnosticCategory, type LanguageService, ScriptTarget } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { analyzeTemplate } from '../template-analysis/template-analysis';
import { createAuditExtension } from '../testing/audit-extension/audit-extension.utils';
import { COUNTER_FIXTURE, createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import type { TemplateAnalysisResult } from '../types/template-analysis-result.type';
import { getTemplateDiagnostics } from './template-diagnostics';

let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

/**
 * Analyzes a template and returns its diagnostics as the text of the template they are reported on and their message.
 */
const diagnose = async (source: string) => getTemplateDiagnostics(await project.analyze(source)).map(({ span, message, category }): [text: string, message: string, category: DiagnosticCategory] => [source.slice(span.start, span.end), message, category]);

describe('getTemplateDiagnostics of an exportparts', () => {
  it('warns on a name of exportparts the component does not expose, read from its template', async () => {
    project.write('src/child.html', '<b part="label"></b>');
    const diagnostics = await diagnose('@import { Child } from \'./child\';\n<my-child label="a" exportparts="label, nope: other"></my-child>');

    expect(diagnostics).toEqual([
      ['nope', '\'nope\' is not a part of <my-child>, which exposes label: exportparts forwards only the parts the component exposes.', DiagnosticCategory.Warning]
    ]);
  });
});

describe('getTemplateDiagnostics of the mistakes', () => {
  it('warns about what the template most likely does not mean', async () => {
    expect(await diagnose('<p title="Page {title}"></p>')).toEqual([
      ['{title}', expect.stringContaining('{title} is written as text'), DiagnosticCategory.Warning]
    ]);
  });
});

describe('getTemplateDiagnostics of the i18n markers', () => {
  const registry = createRegistry([i18nExtension]);
  const diagnoseWith = async (source: string, extensions?: typeof registry) => getTemplateDiagnostics(await project.analyze(source, extensions)).map(({ span, message, category }): [text: string, message: string, category: DiagnosticCategory] => [source.slice(span.start, span.end), message, category]);

  it('reports nothing for the markers of the extension, which are no attributes nor inputs of the elements', async () => {
    const source = '@import { Child } from \'./child\';\n<my-child label="a" i18n.title="The title" title="x" i18n="d@@id">Hello, { title }!</my-child>\n<button i18n.title title="Close" i18n>Go <b>on</b></button>';

    expect(await diagnoseWith(source, registry)).toEqual([]);
    expect(await diagnoseWith('<label i18n>Hello <input i18n.placeholder placeholder="{ `At ${ title }` }" /></label>', registry)).toEqual([]);
  });

  it('reports a marker the extension rejects on the marker', async () => {
    expect(await diagnoseWith('<p i18n.title>Hello</p>', registry)).toEqual([
      ['i18n.title', expect.stringContaining('i18n.title marks the attribute title, which <p> does not write'), DiagnosticCategory.Error]
    ]);
  });

  it('reads the same attributes as ordinary ones without the extension', async () => {
    expect(await diagnoseWith('<p i18n.title>Hello</p><h1 i18n="a@@b">Hi</h1>')).toEqual([]);
    expect(await diagnoseWith('@import { Child } from \'./child\';\n<my-child label="a" i18n="x"></my-child>')).toEqual([]);
  });
});

describe('getTemplateDiagnostics of @plural and @select', () => {
  const registry = createRegistry([i18nExtension]);
  const diagnoseWith = async (source: string) => getTemplateDiagnostics(await project.analyze(source, registry)).map(({ span, message, category }): [text: string, message: string, category: DiagnosticCategory] => [source.slice(span.start, span.end), message, category]);

  it('reports nothing for a number, a text, null and undefined, and checks what the branches read', async () => {
    const source = '@plural (select(1)) { @case (0) { Empty } @case (1.5) { Some } @one { One } @other { { select(2) } items, <b>{ title }</b> } }\n@plural (null) { @other { } }\n@select (title) { @case (\'a\') { A } @other { { title } } }\n@select (undefined) { @other { } }';

    expect(await diagnoseWith(source)).toEqual([]);
  });

  it('reports a selector that is not a number or a text, on the selector', async () => {
    expect(await diagnoseWith('@plural (title) { @other { } }')).toEqual([
      ['title', 'Type \'string\' does not satisfy the expected type \'number\'.', DiagnosticCategory.Error]
    ]);
    expect(await diagnoseWith('@select (select(1)) { @other { } }')).toEqual([
      ['select(1)', 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error]
    ]);
  });

  it('reports a @case of a text no value of the selector can be, on the @case', async () => {
    expect(await diagnoseWith('@select (title === \'a\' ? \'female\' : \'male\') { @case (\'female\') { } @case (\'other\') { } @other { } }')).toEqual([
      ['\'other\'', expect.stringContaining('is not comparable to type'), DiagnosticCategory.Error]
    ]);
  });

  it('reports the errors of the content of a branch, where they are written', async () => {
    expect(await diagnoseWith('@plural (select(1)) { @one { { missing } } @other { <b>{ select(\'x\') }</b> } }')).toEqual([
      ['missing', expect.stringContaining('missing'), DiagnosticCategory.Error],
      ['\'x\'', expect.stringContaining('not assignable'), DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of a template importing a symbol named like a type of the DOM', () => {
  it.each([
    ['Event', '<b (foo)="select($event.timeStamp)">x</b>'],
    ['HTMLElementEventMap', '<b (click)="select($event.clientX)">x</b>'],
    ['CustomEvent', '@import { Child } from \'./child\';\n<my-child label="a" (picked)="select($event.detail)"></my-child>'],
    ['HTMLElementTagNameMap', '<input #box />{ select(box.valueAsNumber) }'],
    ['HTMLElement', '<blink #box>x</blink>{ select(box.tabIndex) }'],
    ['Element', '<b #more>x</b>@defer (hover(more)) { a }'],
    ['IntersectionObserverInit', '<b #more>x</b>@defer (visible(more, { rootMargin: \'1px\' })) { a }'],
    ['Iterable', '@for (item of items; track item.id) { { select(item.id) } }']
  ])('keeps the types of the DOM the type-check writes when the template imports a class as %s', async (name, template) => {
    const errors = (await diagnose(`@import { Shape as ${name} } from './utils';\n${template}`)).filter(([, , category]) => category === DiagnosticCategory.Error);

    expect(errors).toEqual([]);
  });

  it.each(['globalThis', 'ReturnType', 'InstanceType'])('rejects an import named %s, which the type-check reads the types through', async name => {
    expect(await diagnose(`@import { Shape as ${name} } from './utils';`)).toEqual([
      [name, `"${name}" is reserved in templates: import it under another name (… as name).`, DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the templates passed as content', () => {
  it('checks each template against the arguments the component renders it with', async () => {
    project.write('src/list.html', '');
    project.write('src/list.ts', [
      'import { Query, QuerySignal, TemplateRef, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-list\', templateUrl: \'./list.html\' })',
      'export class List {',
      '  @Query.contentTemplate(\'row\')',
      '  public accessor row!: QuerySignal<TemplateRef<[user: { name: string }, index: number]> | null>;',
      '}',
      ''
    ].join('\n'));
    const imports = '@import { List } from \'./list\';\n';

    expect(await diagnose(`${imports}<my-list><template row(user: { name: string })>{ user.name }</template></my-list>`)).toEqual([]);
    expect(await diagnose(`${imports}<my-list><template row(user: number)></template></my-list>`)).toEqual([
      ['row', expect.stringContaining('does not satisfy the expected type \'(user: { name: string; }, index: number) => void\''), DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the templates passed under the same name', () => {
  it('accepts a name given to several components, or several times to one reading them all, and reports a read of it', async () => {
    project.write('src/grid.html', '');
    project.write('src/grid.ts', [
      'import { ContentTemplate, InputSignal, Property, Query, QuerySignal, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-grid\', templateUrl: \'./grid.html\' })',
      'export class Grid<Row> {',
      '  @Property.required() public accessor rows!: InputSignal<Row[]>;',
      '  @Query.contentTemplateAll(\'column\') public accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>;',
      '}',
      ''
    ].join('\n'));
    const imports = '@import { Grid } from \'./grid\';\n';
    const grid = '<my-grid rows="{[{ id: 1, name: \'a\' }]}"><template column(row) header="Id">{ row.id }</template><template column(row) header="Name">{ row.name }</template></my-grid>';

    expect(await diagnose(`${imports}${grid}${grid}`)).toEqual([]);
    expect(await diagnose(`${imports}${grid}@render column({ id: 1, name: 'a' })`)).toEqual([
      ['column', expect.stringContaining('Template "column" is declared more than once in this scope'), DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the parameters written without type', () => {
  it('types them by the arguments the component renders the template with, a generic component instantiated by its inputs', async () => {
    project.write('src/table.html', '');
    project.write('src/table.ts', [
      'import { InputSignal, Property, Query, QuerySignal, TemplateRef, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-table\', templateUrl: \'./table.html\' })',
      'export class Table<Row> {',
      '  @Property.required() public accessor rows!: InputSignal<Row[]>;',
      '  @Query.contentTemplate(\'cell\') public accessor cell!: QuerySignal<TemplateRef<[row: Row, index: number]> | null>;',
      '}',
      ''
    ].join('\n'));
    const imports = '@import { Table } from \'./table\';\n';

    expect(await diagnose(`${imports}<my-table rows="{[{ id: 1 }]}"><template cell(row, index)>{ row.id + index }</template></my-table>`)).toEqual([]);
    expect(await diagnose(`${imports}<my-table rows="{[{ id: 1 }]}"><template cell(row)>{ row.name }</template></my-table>`)).toEqual([
      ['name', expect.stringContaining('Property \'name\' does not exist on type \'{ id: number; }\''), DiagnosticCategory.Error]
    ]);
    expect(await diagnose(`${imports}<my-table rows="{[{ id: 1 }]}"><template cell(row, index, extra)></template></my-table>`)).toContainEqual(
      ['extra', expect.stringContaining('has no element at index \'2\''), DiagnosticCategory.Error]
    );
  });

  it('reports them where no component gives them a type', async () => {
    expect(await diagnose('<template row(item)>{ item }</template>')).toEqual([
      ['item', expect.stringContaining('The parameter \'item\' of template "row" needs a type or a default value'), DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of an input with a transform', () => {
  it('reads the incoming type through the accessor when the parameter of the transform names a type its file does not export', async () => {
    project.write('src/gauge.ts', [
      'import { CustomElement, Property, WebComponent } from \'@xaendar/core\';',
      'import type { InputSignal } from \'@xaendar/core\';',
      'interface Level { value: number }',
      '@WebComponent({ selector: \'my-gauge\', templateUrl: \'./gauge.html\' })',
      'export class Gauge extends CustomElement {',
      '  @Property(0, { transform: (level: Level | number) => typeof level === \'number\' ? level : level.value }) public accessor level!: InputSignal<number>;',
      '}',
      ''
    ].join('\n'));
    const diagnostics = await diagnose('@import { Gauge } from \'./gauge\';\n<my-gauge level="{ 3 }"></my-gauge>\n<my-gauge level="{ \'x\' }"></my-gauge>');

    expect(diagnostics.map(([text, message]) => [text, message.split('\n')[0]])).toEqual([
      ['level="{ \'x\' }"', 'Type \'string\' does not satisfy the expected type \'number\'.']
    ]);
  });
});

describe('getTemplateDiagnostics of a static value', () => {
  const PANEL = [
    'import { CustomElement, Property, WebComponent } from \'@xaendar/core\';',
    'import type { InputSignal } from \'@xaendar/core\';',
    '@WebComponent({ selector: \'my-panel\', templateUrl: \'./panel.html\' })',
    'export class Panel extends CustomElement {',
    '  @Property(\'auto\') public accessor scroll!: InputSignal<\'auto\' | \'preserve\'>;',
    '}',
    ''
  ].join('\n');

  it('checks a static value as its literal, so that it fits an input typed by a union of literals', async () => {
    project.write('src/panel.ts', PANEL);
    const diagnostics = await diagnose('@import { Panel } from \'./panel\';\n<my-panel scroll="preserve"></my-panel>\n<my-panel scroll="keep"></my-panel>');

    expect(diagnostics.map(([text, message]) => [text, message.split('\n')[0]])).toEqual([
      ['scroll="keep"', 'Type \'"keep"\' does not satisfy the expected type \'"auto" | "preserve"\'.']
    ]);
  });

  it('names the value as written in the message, a root. it holds included', async () => {
    project.write('src/panel.ts', PANEL);
    const diagnostics = await diagnose('@import { Panel } from \'./panel\';\n<my-panel scroll="see root.config"></my-panel>');

    expect(diagnostics.map(([text, message]) => [text, message.split('\n')[0]])).toEqual([
      ['scroll="see root.config"', 'Type \'"see root.config"\' does not satisfy the expected type \'"auto" | "preserve"\'.']
    ]);
  });

  it('infers no type parameter from a static value bound to an @Attribute input, which the component converts', async () => {
    project.write('src/pager.ts', [
      'import { InputSignal, Property, WebComponent } from \'@xaendar/core\';',
      'declare function Attribute(): (...args: any[]) => any;',
      '@WebComponent({ selector: \'x-pager\', templateUrl: \'./pager.html\' })',
      'export class Pager<const N extends number = number> {',
      '  @Attribute() @Property(0) accessor page!: InputSignal<N>;',
      '}',
      ''
    ].join('\n'));

    expect(await diagnose('@import { Pager } from \'./pager\';\n<x-pager page="3"></x-pager>')).toEqual([]);
  });
});

describe('getTemplateDiagnostics of a member read', () => {
  it('reports what TypeScript reports on the read of a member on the member, or on the part of the expression it covers, naming it as the template does', async () => {
    project.write('src/record.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-record\', templateUrl: \'./record.html\' })',
      'export class Record extends CustomElement {',
      '  maybe: { name: string } | null = null;',
      '  title = \'x\';',
      '  root: { inner: { a: string } | null } = { inner: null };',
      '  select(value: number): number { return value; }',
      '}',
      ''
    ].join('\n'));
    const source = [
      '<p>{ select(title) }</p>',
      '<p>{ maybe.name }</p>',
      '<p style.width.px="{ maybe }">a</p>',
      '<p>{ select(title + title) }</p>',
      '<p>{ root.inner.a }</p>'
    ].join('\n');
    const analysis = await analyzeTemplate(project.path('src/record.html'), source, new Map([[project.path('src/record.ts'), ['Record']]]));
    const at = (text: string, from = 0) => source.indexOf(text, from);

    expect(getTemplateDiagnostics(analysis).map(({ span, message }) => [span.start, source.slice(span.start, span.end), message.split('\n')[0]])).toEqual([
      [at('title'), 'title', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.'],
      [at('maybe'), 'maybe', '\'maybe\' is possibly \'null\'.'],
      [at('maybe', at('style')), 'maybe', 'Type \'{ name: string; } | null\' does not satisfy the expected type \'number | null | undefined\'.'],
      [at('title + title'), 'title + title', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.'],
      // A member named root keeps its name
      [at('root.inner'), 'root.inner', '\'root.inner\' is possibly \'null\'.']
    ]);
  });
});

describe('getTemplateDiagnostics of a two-way binding', () => {
  it('reports what TypeScript reports on the write into the signal on the signal, not on the text after it', async () => {
    project.write(COUNTER_FIXTURE.path, COUNTER_FIXTURE.text);
    const source = '@import { Counter } from \'./counter\';\n<my-counter [(value)]="title"></my-counter>\n<my-counter [(value)]="items.length"></my-counter>';

    expect(await diagnose(source)).toEqual([
      ['title', 'This expression is not callable.\n  Type \'String\' has no call signatures.', DiagnosticCategory.Error],
      ['title', 'Property \'set\' does not exist on type \'string\'.', DiagnosticCategory.Error],
      ['length', 'This expression is not callable.\n  Type \'Number\' has no call signatures.', DiagnosticCategory.Error],
      ['items.length', 'Property \'set\' does not exist on type \'number\'.', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the content of an element failing', () => {
  it('reports only the error of the element, its content checked as it would be had it passed', async () => {
    project.write('src/sheet.html', '');
    project.write('src/sheet.ts', [
      'import { InputSignal, Property, Query, QuerySignal, TemplateRef, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-sheet\', templateUrl: \'./sheet.html\' })',
      'export class Sheet<Row> {',
      '  @Property.required() public accessor rows!: InputSignal<Row[]>;',
      '  @Query.contentTemplate(\'cell\') public accessor cell!: QuerySignal<TemplateRef<[row: Row]> | null>;',
      '}',
      ''
    ].join('\n'));

    expect(await diagnose('@import { Sheet } from \'./sheet\';\n<my-sheet><template cell(row)>{ row.id }</template></my-sheet>')).toEqual([
      ['my-sheet', expect.stringContaining('my-sheet is missing the following required properties'), DiagnosticCategory.Error]
    ]);
    expect(await diagnose('@import { Media } from \'./directives\';\n<my-nope *media(query="{ title }")><span #box></span>{ box.offsetWidth } { box.nope }</my-nope>')).toEqual([
      ['my-nope', expect.stringContaining('my-nope selector is not associated to any WebComponent'), DiagnosticCategory.Error],
      ['nope', 'Property \'nope\' does not exist on type \'HTMLSpanElement\'.', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of a @hydrate', () => {
  it('reports a trigger without elements to watch at the trigger, checking the content of the block too', async () => {
    const diagnostics = await diagnose('@hydrate (visible) { @client { <x-unknown></x-unknown> } }');

    expect(diagnostics.map(([text]) => text)).toContain('visible');
    expect(diagnostics.some(([, message]) => message.includes('The trigger "visible" watches the elements the server renders'))).toBe(true);
    expect(diagnostics.some(([, message]) => message.includes('x-unknown'))).toBe(true);
  });

  it('reports a trigger next to never, which stops the parser, as the only problem of the template', async () => {
    expect(await diagnose('<p>@hydrate (never, idle) { <b></b> }</p>')).toEqual([
      [expect.any(String), 'The trigger "never" stands alone: any other trigger would hydrate the content', DiagnosticCategory.Error]
    ]);
  });

  it('reports nothing once the @client has a @placeholder holding an element', async () => {
    expect(await diagnose('@hydrate (visible) { @client { <b></b> } @placeholder { <i></i> } }')).toEqual([]);
  });
});

describe('getTemplateDiagnostics', () => {
  describe('where the project renders', () => {
    /**
     * The diagnostics of a template of a directory, whose `xaendar.json` declares what is given, if anything, as the text
     * of the template they are reported on, their message and their category.
     */
    const diagnoseIn = async (directory: string, source: string, config?: object) => {
      if (config) {
        project.write(`src/${directory}/xaendar.json`, JSON.stringify(config));
      }

      const diagnostics = getTemplateDiagnostics(await analyzeTemplate(project.path(`src/${directory}/app.html`), source, new Map([[project.path('src/app.ts'), ['App']]])));
      return diagnostics.map(({ span, message, category }) => [source.slice(span.start, span.end), message, category]);
    };

    it('reports the reads of the globals of the browser in a project rendering on the server', async () => {
      expect(await diagnoseIn('with-ssr', '{ document.title } @client { { document.title } }', { ssr: { entry: 'src/entry-server' } })).toEqual([
        ['document', '\'document\' exists only in the browser: on the server it is undefined. Read it in a @client block, or check it with typeof.', DiagnosticCategory.Warning]
      ]);
    });

    it('rejects the HTML the browser moves in a project rendering on the server, unless only the browser renders the component', async () => {
      const source = '<p><div></div></p>';
      project.write('src/moved/xaendar.json', JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
      project.write('src/moved/classes.ts', `
        import { WebComponent, Component } from '@xaendar/core';
        @WebComponent({ selector: 'x-browser', templateUrl: './app.html', ssr: { render: false } }) export class Browser extends Component {}
        @WebComponent({ selector: 'x-server', templateUrl: './app.html' }) export class Server extends Component {}`);
      const messagesOf = async (...classes: string[]) => getTemplateDiagnostics(await analyzeTemplate(project.path('src/moved/app.html'), source, new Map([[project.path('src/moved/classes.ts'), classes]])))
        .map(({ message }) => message).filter(message => message.includes('<p>'));

      expect(await messagesOf('Server')).toEqual(['<div> cannot be written inside <p>: the browser closes the <p> before it. Write a <div> in place of the <p>']);
      expect(await messagesOf('Browser', 'Server')).toHaveLength(1);
      expect(await messagesOf('Browser')).toEqual([]);
    });

    it('rejects the blocks in a project rendering in the browser only, on their keyword, checking their content too', async () => {
      expect(await diagnoseIn('without-ssr', '@hydrate (idle) { <x-unknown></x-unknown> @client { a } }', {})).toEqual([
        ['@hydrate', '@hydrate is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the block', DiagnosticCategory.Error],
        ['@client', '@client is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the block', DiagnosticCategory.Error],
        ['x-unknown', 'x-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements', DiagnosticCategory.Error]
      ]);
    });

    it('says nothing about where the project renders without a xaendar.json', async () => {
      expect(await diagnoseIn('without-config', '@client { { document.title } }')).toEqual([]);
    });

    it('warns about a tag of no element and its events, unless customElements lists it', async () => {
      const source = '<gauge (change)="select(1)" (measured)="select(2)"></gauge>';

      expect(await diagnoseIn('unknown-tag', source)).toEqual([
        ['measured', expect.stringContaining('\'measured\' is not an event of <gauge>'), DiagnosticCategory.Warning],
        ['gauge', expect.stringContaining('<gauge> is no element'), DiagnosticCategory.Warning]
      ]);
      expect(await diagnoseIn('listed-tag', source, { customElements: ['gauge'] })).toEqual([]);
    });

    it('warns about an event the element does not declare on its name, typing its $event as Event, unless strictEvents is false', async () => {
      const source = '<dialog (bubbling)="select($event.timeStamp)" (click)="select(1)"></dialog>';

      expect(await diagnoseIn('strict-events', source)).toEqual([
        ['bubbling', '\'bubbling\' is not an event of <dialog>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.', DiagnosticCategory.Warning]
      ]);
      expect(await diagnoseIn('loose-events', source, { strictEvents: false })).toEqual([]);
    });

    it('rejects the binding of an event handler attribute, unless security allows it', async () => {
      const source = '<div onclick="{ title }"></div>';

      expect(await diagnoseIn('unsafe-bindings', source)).toEqual([
        ['onclick', 'Binding onclick writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.', DiagnosticCategory.Error]
      ]);
      expect(await diagnoseIn('allowed-bindings', source, { security: { rejectUnsafeBindings: false } })).toEqual([]);
    });
  });

  it('types the error of a @catch as TypeScript types the one of a catch, unknown until it is narrowed', async () => {
    const source = '@try { { title } } @catch (failure) { { failure.message } { failure instanceof Error ? failure.message : \'\' } }';

    expect(await diagnose(source)).toEqual([
      ['failure', '\'failure\' is of type \'unknown\'.', DiagnosticCategory.Error]
    ]);
  });

  it('types the error of an @error as the one of a catch, and reports the trigger of a @defer watching no element', async () => {
    const source = '@defer (visible, when title) { { title } } @error (failure) { { failure.message } }';

    expect(await diagnose(source)).toEqual([
      ['visible', 'The trigger "visible" watches the elements of the @placeholder, and this @defer renders none before its trigger: add a @placeholder holding an element, or name the element to watch with an element ref, such as hover(button)', DiagnosticCategory.Error],
      ['failure', '\'failure\' is of type \'unknown\'.', DiagnosticCategory.Error]
    ]);
  });

  it('reports a trigger naming what is not an element, and options the observer of visible does not take', async () => {
    const source = '<input #field />@defer (hover(field), interaction(title), visible({ rootMargin: 1, threshold: 0.5 })) { a } @placeholder { <p></p> }';

    expect(await diagnose(source)).toEqual([
      ['title', 'Type \'string\' does not satisfy the expected type \'Element\'.', DiagnosticCategory.Error],
      ['rootMargin', 'Type \'number\' is not assignable to type \'string\'.', DiagnosticCategory.Error]
    ]);
  });

  it('reports the type errors on the exact characters of the template they come from', async () => {
    const source = '<button (click)="nope()">{ missing }</button>\n@for (item of items; track item.id) { {item.nam} }';

    expect(await diagnose(source)).toEqual([
      ['nope', 'Property \'nope\' does not exist on type \'App\'.', DiagnosticCategory.Error],
      ['missing', 'Property \'missing\' does not exist on type \'App\'.', DiagnosticCategory.Error],
      ['nam', 'Property \'nam\' does not exist on type \'{ id: number; name: string; }\'. Did you mean \'name\'?', DiagnosticCategory.Error]
    ]);
  });

  it('checks the casts of the interpolations and of the arguments of a handler, reporting a type on its name and a conversion on the cast', async () => {
    const source = '@import { Row } from \'./utils\';\n<button (click)="select($event as unknown as number)" title="{ items[0] as Row }">{ title as Missing } { title as number }</button>';

    expect(await diagnose(source)).toEqual([
      ['Missing', 'Cannot find name \'Missing\'.', DiagnosticCategory.Error],
      ['title as number', expect.stringContaining('Conversion of type \'string\' to type \'number\' may be a mistake'), DiagnosticCategory.Error]
    ]);
  });

  it('checks the casts of the arguments of the calls, the ones of a @render included', async () => {
    const source = [
      '@import { Row } from \'./utils\';',
      '<template row(item: Row)>{ item.id }</template>',
      '@render row(items[0] as Row)',
      '{ select(title as unknown as number) } { select(title as Unknown) }'
    ].join('\n');

    expect(await diagnose(source)).toEqual([
      ['Unknown', 'Cannot find name \'Unknown\'.', DiagnosticCategory.Error]
    ]);
  });

  it('types an element ref with the type of the element it names, reporting its reads before the element and its duplicates', async () => {
    expect(await diagnose('<p>{ field.value }</p>\n<input #field />\n{ field.valu }')).toEqual([
      ['field', '"field" is read before the element it names is created: only an event handler or the content of a @defer can read an element ref declared after it', DiagnosticCategory.Error],
      ['valu', 'Property \'valu\' does not exist on type \'HTMLInputElement\'. Did you mean \'value\'?', DiagnosticCategory.Error]
    ]);

    expect(await diagnose('<input #field />\n<select #field />')).toEqual([
      ['field', '\'field\' is declared twice in the same scope, as an element ref and as an element ref: give one of them another name.', DiagnosticCategory.Error]
    ]);
  });

  it('types the properties of $event and the calls passed to a handler, checking them against its parameters', async () => {
    const source = [
      '@import { formatDate } from \'./utils\';',
      '<input (keydown)="select($event.keyCode)" (input)="select($event.key)" />',
      '<button (click)="select(formatDate($event.timeStamp).length)" (dblclick)="select(formatDate($event.detail))">x</button>'
    ].join('\n');

    expect(await diagnose(source)).toEqual([
      ['key', 'Property \'key\' does not exist on type \'InputEvent\'.', DiagnosticCategory.Error],
      ['formatDate($event.detail)', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error]
    ]);
  });

  it('types a @let with its value, the one reading a signal too, reporting its reads before it', async () => {
    project.write('src/store.ts', 'import type { Signal } from \'@xaendar/reactivity\';\nexport declare const total: Signal<number>;\n');
    const source = [
      '@import { total } from \'./store\';',
      '<p>{ early }</p>',
      '@let early = 1;',
      '@let sum = total() + 1;',
      '@let label = title;',
      '{ sum.toFixed() } { label.length } { sum.nope } { label }'
    ].join('\n');

    expect(await diagnose(source)).toEqual([
      ['early', '"early" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it', DiagnosticCategory.Error],
      ['nope', 'Property \'nope\' does not exist on type \'number\'.', DiagnosticCategory.Error]
    ]);
  });

  it('tells that a variable of the template is not a signal when an expression calls it, unless its value is a function', async () => {
    project.write('src/handlers.ts', 'export type Handler = () => string;\n');
    const source = [
      '@import { Handler } from \'./handlers\';',
      '@let total = items.length;',
      '<template row(item: { id: number }, format: Handler)>{ item().id } { format() }</template>',
      '@for (row of items; track row.id; i = $index) { { row() } { $even() } { i() } { total() } }'
    ].join('\n');
    const message = (name: string) => `'${name}' is a template variable, not a signal: remove the parentheses and read it as ${name}, since the variables of a template (@for, @let, parameters of a template) hold their values`;

    expect(await diagnose(source)).toEqual([
      ['item', message('item'), DiagnosticCategory.Error],
      ['row', message('row'), DiagnosticCategory.Error],
      ['$even', message('$even'), DiagnosticCategory.Error],
      ['i', message('i'), DiagnosticCategory.Error],
      ['total', message('total'), DiagnosticCategory.Error]
    ]);
  });

  it('checks the arguments of a @render against the parameters of the template, typed with imported types too, which its content reads as signals', async () => {
    const source = [
      '@import { Row } from \'./utils\';',
      '@render row(items[0], 1)',
      '@render row(items[0], \'a\')',
      '@render row(items[0])',
      '@render row(items[0], 1, 2)',
      '<template row(item: Row, index: number)>{ item.id } { item.nam } { index.toFixed() }</template>',
      '<template wrong(value: Nope) />'
    ].join('\n');

    // The templates are declared at the start of their scope, before the @render, and their parameters are checked with their content
    expect(await diagnose(source)).toEqual([
      ['\'a\'', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error],
      ['@render row(items[0])', 'Expected 2 arguments, but got 1.', DiagnosticCategory.Error],
      ['2', 'Expected 2 arguments, but got 3.', DiagnosticCategory.Error],
      ['nam', 'Property \'nam\' does not exist on type \'Row\'.', DiagnosticCategory.Error],
      ['Nope', 'Cannot find name \'Nope\'.', DiagnosticCategory.Error]
    ]);
  });

  it('lets a @render leave out or pass undefined the arguments of the optional parameters and of the ones with a default value, typed by it or as declared', async () => {
    const source = [
      '@import { Row } from \'./utils\';',
      '@render row(items[0])',
      '@render row(items[0], \'x\', true, 2)',
      '@render row(items[0], undefined, title ? true : undefined, undefined)',
      '@render row(undefined)',
      '@render row(items[0], \'x\', 1)',
      '@render row()',
      '<template row(item: Row, label = \'#\' + item.id, dense: boolean = title === \'\', count?: number)>',
      '  { label.toUpperCase() } { dense } { count.toFixed() } { label.nope }',
      '</template>',
      '<template wrong(first: number = \'a\', second = third, third: number = 1) />'
    ].join('\n');

    expect(await diagnose(source)).toEqual([
      ['undefined', 'Argument of type \'undefined\' is not assignable to parameter of type \'Row\'.', DiagnosticCategory.Error],
      ['1', 'Argument of type \'1\' is not assignable to parameter of type \'boolean | undefined\'.', DiagnosticCategory.Error],
      ['@render row()', 'Expected 1-4 arguments, but got 0.', DiagnosticCategory.Error],
      ['count', '\'count\' is possibly \'undefined\'.', DiagnosticCategory.Error],
      ['nope', 'Property \'nope\' does not exist on type \'string\'.', DiagnosticCategory.Error],
      ['first', 'Type \'string\' is not assignable to type \'number\'.', DiagnosticCategory.Error],
      ['third', 'Parameter \'second\' cannot reference identifier \'third\' declared after it.', DiagnosticCategory.Error]
    ]);
  });

  it('reports the render of a name that is not a template, and the reads of a template before the elements they need', async () => {
    expect(await diagnose('<input #field />\n@render field()')).toEqual([
      ['field', 'Argument of type \'HTMLInputElement\' is not assignable to parameter of type \'__Template<unknown[]>\'.\n  Property \'__template\' is missing in type \'HTMLInputElement\' but required in type \'__Template<unknown[]>\'.', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('@render row()\n<input #field />\n<template row()>{ field.value }</template>')).toEqual([
      ['row', '"field" is read by the template rendered by @render row before the element it names is created: render the template after the element, or read the ref from an event handler', DiagnosticCategory.Error]
    ]);
  });

  it('reads the members and the imports of the template in the track expression of a @for', async () => {
    expect(await diagnose('@import { formatDate } from \'./utils\';\n@for (item of items; track title + formatDate(item.id)) { {item.name} }')).toEqual([]);
    expect(await diagnose('@for (item of items; track nope(item)) { }')).toEqual([
      ['nope', 'Property \'nope\' does not exist on type \'App\'.', DiagnosticCategory.Error]
    ]);
  });

  it('types an element ref naming a component with its class', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child #child label="a"></my-child>\n{ child.label() } { child.nope }')).toEqual([
      ['nope', 'Property \'nope\' does not exist on type \'Child\'.', DiagnosticCategory.Error]
    ]);
  });

  it('reports the type errors of a binding that cannot be located more precisely on the whole binding', async () => {
    const source = '@import { Child } from \'./child\';\n<my-child label="a" size="big" (picked)="select()"></my-child>';

    expect(await diagnose(source)).toEqual([
      ['size="big"', 'Type \'string\' does not satisfy the expected type \'number\'.', DiagnosticCategory.Error],
      // The callee is copied verbatim from the template
      ['select', 'Expected 1 arguments, but got 0.', DiagnosticCategory.Error]
    ]);
  });

  it('tells to call a signal left uncalled where its value is expected, on the signal', async () => {
    const app = readFileSync(project.path('src/app.ts'), 'utf8');
    project.write('src/app.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-app\', templateUrl: \'./app.html\' })',
      'export class App extends CustomElement {',
      '  count!: () => number;',
      '  text!: () => string;',
      '  rows!: () => string[];',
      '  user!: { (): string; status(): string; error(): unknown; hasValue(): boolean };',
      '  double(value: number): number { return value * 2; }',
      '}'
    ].join('\n'));
    const uncalled = (name: string): [string, string, DiagnosticCategory] => [name, `'${name}' is a signal or a function, not the value expected here: call it to read its value, ${name}().`, DiagnosticCategory.Error];
    const source = '@import { Child } from \'./child\';\n<my-child label="{ text }" size="{ count }"></my-child>\n<p style.width.px="{ count }" style.color="{ text }">{ double(count) }</p>\n@for (row of rows; track row) { { row } }';

    expect(await diagnose(source)).toEqual([uncalled('text'), uncalled('count'), uncalled('count'), uncalled('text'), uncalled('count'), uncalled('rows')]);
    // Nor on the name of the component, for an input whose type is inferred
    project.write('src/link.ts', [
      'import { CustomElement, InputSignal, Property, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-link\', templateUrl: \'./link.html\' })',
      'export class Link<To extends string = string> extends CustomElement {',
      '  @Property.required() accessor to!: InputSignal<To>;',
      '}'
    ].join('\n'));
    expect(await diagnose('@import { Link } from \'./link\';\n<my-link to="{ text }"></my-link>\n<my-link to="{ rows() }"></my-link>')).toEqual([
      uncalled('text'),
      ['rows()', 'Type \'string[]\' does not satisfy the constraint \'string\'.', DiagnosticCategory.Error]
    ]);
    // The other way round
    expect(await diagnose('@await (user()) { }')).toEqual([['user()', '\'user()\' is a value, not the signal or the function expected here: give it without calling it, user.', DiagnosticCategory.Error]]);
    // The call would not give the value expected
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="{ count }"></my-child>')).toEqual([
      ['label="{ count }"', 'Type \'() => number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error]
    ]);
    project.write('src/app.ts', app);
  });

  it('reports the errors of the compiler on the name of the element, directive or attribute they refer to', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child></my-child>')).toEqual([
      ['my-child', 'my-child is missing the following required properties:\n ● label', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('<my-unknown></my-unknown>')).toEqual([
      ['my-unknown', 'my-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('<div @@tooltip></div>')).toEqual([
      ['tooltip', '@@tooltip selector is not associated to any Directive imported in the template', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('@import { Tooltip } from \'./directives\';\n<div @@tooltip(txt="a")></div>')).toEqual([
      ['txt', 'Unknown property "txt" on @@tooltip (Tooltip has no @Property with this name).', DiagnosticCategory.Error]
    ]);
  });

  it('reports every node failing, the imports that cannot be resolved among them, and still type-checks the others', async () => {
    const source = '@import { Missing } from \'./child\';\n<my-unknown></my-unknown>\n<div @@tooltip></div>\n<p><my-unknown></my-unknown></p>\n<b>{ missing }</b>';

    expect(await diagnose(source)).toEqual([
      ['my-unknown', 'my-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements', DiagnosticCategory.Error],
      ['tooltip', '@@tooltip selector is not associated to any Directive imported in the template', DiagnosticCategory.Error],
      ['my-unknown', 'my-unknown selector is not associated to any WebComponent imported in the template, nor declared in customElements', DiagnosticCategory.Error],
      // An export the module doesn't have is reported by TypeScript on its name
      ['Missing', expect.stringMatching(/child"' has no exported member 'Missing'\.$/), DiagnosticCategory.Error],
      ['missing', 'Property \'missing\' does not exist on type \'App\'.', DiagnosticCategory.Error],
      ['Missing', '\'Missing\' is declared but never used.', DiagnosticCategory.Suggestion]
    ]);
  });

  it('reports a syntax error on its span', async () => {
    expect(await diagnose('<b>{ a = 1 }</b>')).toEqual([
      ['=', '\'FirstAssignment\' is not allowed inside template expressions.', DiagnosticCategory.Error]
    ]);
  });

  it('reports an error without span at the start of the template', () => {
    const result: TemplateAnalysisResult = { analysis: undefined, error: new Error('boom'), ast: undefined };

    expect(getTemplateDiagnostics(result)).toEqual([{ span: { start: 0, end: 0 }, message: 'boom', category: DiagnosticCategory.Error }]);
  });

  it('reports the diagnostics of the unmapped lines on the element enclosing them, and the others at the start', async () => {
    const source = '<ul>\n  @for (item of items; track item.id) { <li>{ item.name }</li> }\n</ul>';
    const { analysis } = await project.analyze(source);
    const shimFile = createSourceFile(analysis!.shimPath, analysis!.languageService.getProgram()!.getSourceFile(analysis!.shimPath)!.text, ScriptTarget.Latest, true);
    // `let $index!: Signal<number>;`, declared by the shim only
    const unmapped = shimFile.text.indexOf('let $index');
    const diagnostic = (file: Diagnostic['file'], start?: number): Diagnostic => ({ file, start, length: 1, messageText: { messageText: 'chain', category: DiagnosticCategory.Warning, code: 1, next: [{ messageText: 'next', category: DiagnosticCategory.Warning, code: 2 }] }, category: DiagnosticCategory.Warning, code: 1 });
    const languageService = {
      getSyntacticDiagnostics: () => [diagnostic(shimFile, unmapped)],
      getSemanticDiagnostics: () => [diagnostic(shimFile, 0), diagnostic(undefined)],
      getProgram: () => analysis!.languageService.getProgram()
    } as unknown as LanguageService;

    expect(getTemplateDiagnostics({ analysis: { ...analysis!, languageService }, error: undefined, ast: analysis!.ast })).toEqual([
      { span: { start: 1, end: 3 }, message: 'chain\n  next', category: DiagnosticCategory.Warning, code: 1 },
      { span: { start: 0, end: 0 }, message: 'chain\n  next', category: DiagnosticCategory.Warning, code: 1 },
      { span: { start: 0, end: 0 }, message: 'chain\n  next', category: DiagnosticCategory.Warning, code: 1 }
    ]);
  });
});

describe('getTemplateDiagnostics with the options on the unused code and on the imports of types', () => {
  it('reports nothing of the code of the shim, and the errors and the unused imports of the template', async () => {
    const strict = createFixtureProject();
    const config = JSON.parse(readFileSync(strict.path('tsconfig.json'), 'utf8'));
    Object.assign(config.compilerOptions, { noUnusedLocals: true, noUnusedParameters: true, allowUnreachableCode: false, noFallthroughCasesInSwitch: true, verbatimModuleSyntax: true });
    strict.write('src/item.ts', 'export type Item = { name: string };\n');
    strict.write('src/items.ts', 'export type { Item as Entry } from \'./item\';\n');
    strict.write('tsconfig.json', JSON.stringify(config));
    const source = '@import { Child } from \'./child\';\n@import { Item } from \'./item\';\n@import { Entry } from \'./items\';\n@let unread = title;\n@for (item of items; track item.id) { <button (click)="select(1)">{ item.name }</button> }\n@if (false) { <b>{ title }</b> }\n{ missing }\n<template row(first: Item, second: Entry)>{ first.name }{ second.name }</template>\n@render row(items[0], items[0])';
    const diagnostics = getTemplateDiagnostics(await strict.analyze(source)).map(({ span, category }) => [source.slice(span.start, span.end), category]);
    strict.dispose();

    expect(diagnostics).toEqual([['missing', DiagnosticCategory.Error], ['Child', DiagnosticCategory.Suggestion]]);
  });
});

describe('getTemplateDiagnostics after an expression written on several lines', () => {
  it('reports the diagnostics of the lines after it where they are, an error staying an error', async () => {
    project.write('src/child.html', '');
    const imports = '@import { Child } from \'./child\';\n';
    // A line break of the template, or a character TypeScript breaks lines at in a string
    const expressions = ['\n', '\r\n', '\r'].map(lineBreak => `select(${lineBreak}  1${lineBreak})`).concat('select(\'a\u2028b\'.length)');
    for (const expression of expressions) {
      const source = `${imports}<p>{ ${expression} }</p>\n<my-child label="{ select(1) }"></my-child>\n<div (bubbling)="select(1)"></div>`;

      expect(await diagnose(source)).toEqual([
        ['label="{ select(1) }"', 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error],
        ['bubbling', expect.stringContaining('\'bubbling\' is not an event of <div>'), DiagnosticCategory.Warning]
      ]);
    }
  });
});

describe('getTemplateDiagnostics of a cast followed by a comment', () => {
  it('checks the binding of the cast, the comment commenting out nothing and silencing nothing', async () => {
    project.write('src/child.html', '');
    const imports = '@import { Child } from \'./child\';\n';
    for (const comment of ['// note\n', '/* @ts-ignore */', '/* a */ // b\r\n']) {
      const source = `${imports}<my-child label="{ select(1) as number ${comment}}"></my-child>\n<my-child label="{ select(2) }"></my-child>`;

      expect(await diagnose(source)).toEqual([
        [`label="{ select(1) as number ${comment}}"`, 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error],
        ['label="{ select(2) }"', 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error]
      ]);
    }
  });
});

describe('getTemplateDiagnostics of the handler of an event', () => {
  it('calls the methods the component inherits from HTMLElement, and resolves the keys of the handler', async () => {
    expect(await diagnose('<button (click)="focus()">x</button><button (click)="scrollTo(0, 0)">x</button><button (click)="items[title.length].name.at(0)">x</button>')).toEqual([]);
  });

  it('rejects a handler calling a global the component does not declare', async () => {
    expect(await diagnose('<button (click)="alert(title)">x</button>')).toEqual([
      ['alert', 'Property \'alert\' does not exist on type \'App\'.', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the element of a directive', () => {
  beforeAll(() => {
    project.write('src/elements/xaendar.json', JSON.stringify({ customElements: ['ui-*'] }));
    project.write('src/elements/directives.ts', [
      'import { Directive, InputSignal, Property } from \'@xaendar/core\';',
      'class Base<T extends Element = Element> { get element(): T { return null!; } }',
      '@Directive({ selector: \'mask\' }) export class Mask extends Base<HTMLInputElement> {}',
      '@Directive({ selector: \'field\' }) export class Field extends Base<HTMLInputElement | HTMLTextAreaElement> {}',
      '@Directive({ selector: \'dot\' }) export class Dot<T> extends Base<SVGCircleElement> { @Property() accessor of!: InputSignal<T>; }',
      '@Directive({ selector: \'box\' }) export class Box extends Base<HTMLElement> {}',
      '@Directive({ selector: \'any\' }) export class Any extends Base {}',
      '@Directive({ selector: \'every\' }) export class Every<T extends HTMLElement> extends Base<T> {}',
      ''
    ].join('\n'));
  });

  /**
   * The errors of a template importing the directives, as the text they are on and their message.
   */
  const check = async (content: string) => {
    const source = `@import { Mask, Field, Dot, Box, Any, Every } from './directives';\n@import { Child } from '../child';\n${content}`;
    return getTemplateDiagnostics(await analyzeTemplate(project.path('src/elements/app.html'), source, new Map([[project.path('src/app.ts'), ['App']]])))
      .filter(({ category }) => category === DiagnosticCategory.Error)
      .map(({ span, message }) => [source.slice(span.start, span.end), message]);
  };

  it.each([
    ['<div @@mask></div>', 'mask', 'HTMLDivElement', 'HTMLInputElement'],
    ['<p @if (title) { @@mask }></p>', 'mask', 'HTMLParagraphElement', 'HTMLInputElement'],
    ['<select @@field></select>', 'field', 'HTMLSelectElement', 'HTMLInputElement | HTMLTextAreaElement'],
    ['<p @@dot(of="a")></p>', 'dot', 'HTMLParagraphElement', 'SVGCircleElement'],
    ['<my-child label="a" @@mask />', 'mask', 'Child', 'HTMLInputElement']
  ])('rejects %s on the selector of the directive, naming both types before what TypeScript adds', async (template, selector, actual, expected) => {
    expect((await check(template)).map(([written, message]) => [written, message.split('\n')[0]])).toEqual([[selector, `Type '${actual}' does not satisfy the expected type '${expected}'.`]]);
  });

  it.each([
    '<input @@mask @@field @@box @@any @@every />',
    '<textarea @@field></textarea>',
    '<svg><circle @@dot(of="a") @@box @@any @@every /></svg>',
    '<my-child label="a" @@box @@any />',
    '<ui-field @@mask></ui-field>'
  ])('accepts %s', async template => {
    expect(await check(template)).toEqual([]);
  });
});

describe('getTemplateDiagnostics of two components of one file', () => {
  it('checks each template against its component, on a shim of its own', async () => {
    project.write('src/pair.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-first\', templateUrl: \'./first.html\' })',
      'export class First extends CustomElement { first = 1; }',
      '@WebComponent({ selector: \'my-second\', templateUrl: \'./second.html\' })',
      'export class Second extends CustomElement { second = 2; }',
      ''
    ].join('\n'));
    const analyze = (template: string, source: string, className: string) => analyzeTemplate(project.path(`src/${template}`), source, new Map([[project.path('src/pair.ts'), [className]]]));
    const first = await analyze('first.html', '{ first } { second }', 'First');
    const second = await analyze('second.html', '{ second } { first }', 'Second');
    const messages = (result: TemplateAnalysisResult) => getTemplateDiagnostics(result).map(({ message }) => message);

    expect(first.analysis!.shimPath).not.toBe(second.analysis!.shimPath);
    expect(messages(first)).toEqual(['Property \'second\' does not exist on type \'First\'.']);
    expect(messages(second)).toEqual(['Property \'first\' does not exist on type \'Second\'.']);
  });
});

describe('getTemplateDiagnostics unused imports', () => {
  it('reports the imports the template never uses as unnecessary, not as problems', async () => {
    const source = '@import { Child } from \'./child\';\n@import { Tooltip, Media as M } from \'./directives\';\n<my-child label="a" @@tooltip></my-child>';
    const diagnostics = getTemplateDiagnostics(await project.analyze(source));

    expect(diagnostics).toEqual([{ span: { start: source.indexOf('Media as M'), end: source.indexOf('Media as M') + 'Media as M'.length }, message: '\'M\' is declared but never used.', category: DiagnosticCategory.Suggestion, unnecessary: true }]);
  });

  it('reports nothing for a template using its imports', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="a"></my-child>')).toEqual([]);
  });
});

describe('getTemplateDiagnostics imported symbols', () => {
  const imports = '@import { formatDate, Status, Shape, Row, LIMIT, default as shout, * as utils } from \'./utils\';\n@import { Rows } from \'./rows\';\n';

  beforeAll(() => {
    project.write('src/rows.ts', [
      'import { Directive, InputSignal, Property } from \'@xaendar/core\';',
      '@Directive({ selector: \'rows\' })',
      'export class Rows<Item extends { id: number }> {',
      '  @Property([]) accessor items!: InputSignal<Item[]>;',
      '}',
      ''
    ].join('\n'));
  });

  it('reads functions, enums, constants, classes, default exports and namespaces in the expressions, and types in the type arguments', async () => {
    const source = `${imports}<p title="{ formatDate(LIMIT) }" @@rows<Row>(items="{ items }")>{ Status.Active } { items[0] instanceof Shape } { shout('a') } { utils.LIMIT }</p>`;

    expect(await diagnose(source)).toEqual([]);
  });

  it('reports what TypeScript reports about the symbols, on the template', async () => {
    const source = '@import { formatDate, Row } from \'./utils\';\n{ formatDate(\'a\') } { Row }';

    expect(await diagnose(source)).toEqual([
      ['\'a\'', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error],
      ['Row', '\'Row\' only refers to a type, but is being used as a value here.', DiagnosticCategory.Error],
      // A type read as a value is not a reference to it
      ['Row', '\'Row\' is declared but never used.', DiagnosticCategory.Suggestion]
    ]);
  });

  it('reports a symbol imported under the name of a member of the component on its name', async () => {
    expect(await diagnose('@import { title } from \'./utils\';\n{ title() }')).toEqual([
      ['title', '\'title\' is also a member of App: import it under another name (… as name), or rename the member.', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('@import { title as heading } from \'./utils\';\n{ heading() }')).toEqual([]);
  });

  it('reports a symbol imported under a name the generated code reserves, without telling it unused', async () => {
    expect(await diagnose('@import { title as root } from \'./utils\';')).toEqual([
      ['root', '"root" is reserved in templates: import it under another name (… as name).', DiagnosticCategory.Error]
    ]);
  });

  it('reads the exports of a package, and the components and the symbols reached through an alias of the project', async () => {
    const source = '@import { CURRENCY, formatPrice } from \'@acme/format\';\n@import { Child } from \'@app/child\';\n@import { LIMIT } from \'@app/utils\';\n<my-child label="{ formatPrice(LIMIT) }" />{ CURRENCY }';

    expect(await diagnose(source)).toEqual([]);
    expect(await diagnose('@import { formatPrice } from \'@acme/format\';\n{ formatPrice(\'a\') }')).toEqual([
      ['\'a\'', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error]
    ]);
    expect(await diagnose('@import { nope } from \'@acme/format\';')).toEqual([
      ['nope', 'Module \'"@acme/format"\' has no exported member \'nope\'.', DiagnosticCategory.Error],
      ['nope', '\'nope\' is declared but never used.', DiagnosticCategory.Suggestion]
    ]);
  });

  it.each([['esm.mts', './esm.mjs'], ['esm.mts', './esm.mts'], ['common.cts', './common.cjs']])('reads the exports and the directives of src/%s imported as %s', async (file, path) => {
    project.write(`src/${file}`, [
      'import { Directive, InputSignal, Property } from \'@xaendar/core\';',
      'export declare function double(value: number): number;',
      '@Directive({ selector: \'badge\' })',
      'export class Badge { @Property(0) accessor count!: InputSignal<number>; }',
      ''
    ].join('\n'));
    const imports = `@import { Badge, double } from '${path}';\n`;

    expect(await diagnose(`${imports}<p @@badge(count="{ 1 }")>{ double(1) }</p>`)).toEqual([]);
    expect(await diagnose(`${imports}<p @@badge(count="{ 'a' }")>{ double('b') }</p>`)).toEqual([
      ['count="{ \'a\' }"', 'Type \'string\' does not satisfy the expected type \'number\'.', DiagnosticCategory.Error],
      ['\'b\'', 'Argument of type \'string\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error]
    ]);
  });

  it('reports a package that is not installed, and an alias the project doesn\'t declare, on their path', async () => {
    expect(await diagnose('@import { x } from \'@acme/missing\';\n@import { y } from \'@nope/utils\';')).toEqual([
      ['@acme/missing', 'Cannot find module "@acme/missing"', DiagnosticCategory.Error],
      ['@nope/utils', 'Cannot find module "@nope/utils"', DiagnosticCategory.Error]
    ]);
  });

  it('reports the symbols no expression and no type argument reads as unnecessary', async () => {
    const source = '@import { formatDate, Status, Row as Line } from \'./utils\';\n{ formatDate(1) }';

    expect(await diagnose(source)).toEqual([
      ['Status', '\'Status\' is declared but never used.', DiagnosticCategory.Suggestion],
      ['Row as Line', '\'Line\' is declared but never used.', DiagnosticCategory.Suggestion]
    ]);
  });
});

describe('getTemplateDiagnostics generic directives', () => {
  const imports = '@import { List } from \'./generic\';\n';

  beforeAll(() => {
    project.write('src/generic.ts', [
      'import { Directive, Event, InputSignal, Output, Property } from \'@xaendar/core\';',
      '@Directive({ selector: \'list\' })',
      'export class List<Item extends { id: number }, Key = string> {',
      '  @Property([]) accessor items!: InputSignal<Item[]>;',
      '  @Event() accessor picked!: Output<Key>;',
      '  @Event() accessor selected!: Output<Item>;',
      '}',
      ''
    ].join('\n'));
  });

  it('checks the properties and the events of a directive against the type arguments the template declares', async () => {
    const events = (key: string) => `${imports}<p @@list<{ id: number; name: string }, ${key}>(items="{ items }" (picked)="select($event)")></p>`;

    // The event of the directive carries the second type argument
    expect((await diagnose(events('number')))[0][1]).toContain('CustomEvent<number>');
    expect((await diagnose(events('string')))[0][1]).toContain('CustomEvent<string>');
  });

  it('checks the value of a property against the type argument', async () => {
    const source = `${imports}<p @@list<{ id: number; name: string }>(items="{ items }")></p>\n<p @@list<{ id: number; name: string }>(items="{ [{ id: 1 }] }")></p>`;

    const diagnostics = await diagnose(source);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0][1]).toContain('name');
  });

  it('reports a type argument that does not satisfy the constraint of the type parameter on the type arguments', async () => {
    const source = `${imports}<p @@list<string>(items="{ [] }")></p>`;

    expect(await diagnose(source)).toContainEqual(['string', 'Type \'string\' does not satisfy the constraint \'{ id: number; }\'.', DiagnosticCategory.Error]);
  });

  it('accepts a generic directive without type arguments: a type parameter gets its default type, or any', async () => {
    expect(await diagnose(`${imports}<p @@list(items="{ items }")></p>`)).toEqual([]);

    // Key defaults to string, Item has no default
    const events = await diagnose(`${imports}<p @@list(items="{ items }" (picked)="select($event)")></p>`);
    expect(events[0][1]).toContain('CustomEvent<string>');
  });

  it('infers the type parameters from the values bound to the properties', async () => {
    const events = await diagnose(`${imports}<p @@list(items="{ items }" (selected)="select($event)")></p>`);

    // Item is the type of the elements of the array bound to items, which the component declares
    expect(events).toHaveLength(1);
    expect(events[0][1]).toContain('CustomEvent<{ id: number; name: string; }>');
  });

  it('uses the type arguments of the template instead of inferring, leaving the others to their default type', async () => {
    const source = `${imports}<p @@list<{ id: number }>(items="{ items }" (selected)="select($event)" (picked)="select($event)")></p>`;
    const events = await diagnose(source);

    // The type argument is written as is in the instantiation of the class
    expect(events.map(([, message]) => message.match(/CustomEvent<[^>]*>/)?.[0])).toEqual(['CustomEvent<{ id: number; }>', 'CustomEvent<string>']);
  });

  it('reports an inferred type that does not satisfy the constraint of the type parameter on the value giving it to the directive', async () => {
    const diagnostics = await diagnose(`${imports}<p @@list(items="{ [1, 2] }")></p>`);

    expect(diagnostics).toContainEqual(['[1, 2]', 'Type \'number\' does not satisfy the constraint \'{ id: number; }\'.', DiagnosticCategory.Error]);
  });

  it('does not report the errors of the call inferring the type parameters, only those of the bindings', async () => {
    const diagnostics = await diagnose(`${imports}<p @@list(items="{ missing }")></p>`);

    expect(diagnostics).toEqual([['missing', 'Property \'missing\' does not exist on type \'App\'.', DiagnosticCategory.Error]]);
  });

  it('gives the type parameters the template leaves out their default type', async () => {
    const events = await diagnose(`${imports}<p @@list<{ id: number; name: string }>(items="{ items }" (picked)="select($event)")></p>`);

    expect(events[0][1]).toContain('CustomEvent<string>');
  });

  it('reports the type arguments of a directive that is not generic, or more than it has type parameters', async () => {
    expect(await diagnose('@import { Tooltip } from \'./directives\';\n<p @@tooltip<string>(text="a")></p>')).toEqual([
      ['string', '@@tooltip declares type arguments, but Tooltip is not generic.', DiagnosticCategory.Error]
    ]);
    expect(await diagnose(`${imports}<p @@list<{ id: number }, string, number>(items="{ [] }")></p>`)).toEqual([
      ['{ id: number }, string, number', '@@list declares 3 type arguments, but List has 2 type parameters (Item, Key).', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics generic components', () => {
  const imports = '@import { Grid } from \'./grid\';\n';

  beforeAll(() => {
    project.write('src/grid.ts', [
      'import { Event, InputSignal, Output, Property, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-grid\', templateUrl: \'./grid.html\' })',
      'export class Grid<Row extends { id: number }, Key = string> {',
      '  @Property([]) accessor rows!: InputSignal<Row[]>;',
      '  @Property(null!) accessor key!: InputSignal<Key>;',
      '  @Event() accessor picked!: Output<Key>;',
      '  @Event() accessor selected!: Output<Row>;',
      '}',
      ''
    ].join('\n'));
  });

  it('infers the type parameters from the values bound to the properties', async () => {
    const events = await diagnose(`${imports}<my-grid rows="{ items }" (selected)="select($event)"></my-grid>`);

    // Row is the type of the elements of the array bound to rows, which the component declares
    expect(events).toHaveLength(1);
    expect(events[0][1]).toContain('CustomEvent<{ id: number; name: string; }>');
  });

  it('checks the value of a property against the inferred type parameter', async () => {
    expect(await diagnose(`${imports}<my-grid rows="{ items }" (picked)="select($event)"></my-grid>`)).toEqual([
      ['$event', 'Argument of type \'CustomEvent<string>\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error]
    ]);
  });

  it('infers a const type parameter as the literal of a static value', async () => {
    project.write('src/link.ts', [
      'import { InputSignal, Property, WebComponent } from \'@xaendar/core\';',
      'type Absolute<To extends string> = To extends `/${string}` ? To : `"${To}" is not an absolute path`;',
      '@WebComponent({ selector: \'my-link\', templateUrl: \'./link.html\' })',
      'export class Link<const To extends string = string> {',
      '  @Property(null!) accessor to!: InputSignal<Absolute<To>>;',
      '}',
      ''
    ].join('\n'));
    const diagnostics = await diagnose('@import { Link } from \'./link\';\n<my-link to="/docs"></my-link>\n<my-link to="docs"></my-link>');

    expect(diagnostics.map(([text, message]) => [text, message.split('\n')[0]])).toEqual([
      ['to="docs"', 'Type \'"docs"\' does not satisfy the expected type \'"\\"docs\\" is not an absolute path"\'.']
    ]);
  });

  it('reports an inferred type that does not satisfy the constraint of the type parameter on the value giving it to the component', async () => {
    expect(await diagnose(`${imports}<my-grid rows="{ [1, 2] }"></my-grid>`)).toContainEqual(
      ['[1, 2]', 'Type \'number\' does not satisfy the constraint \'{ id: number; }\'.', DiagnosticCategory.Error]
    );
  });

  it('accepts a generic component binding nothing to infer from: a type parameter gets its default type, or any', async () => {
    expect(await diagnose(`${imports}<my-grid></my-grid>`)).toEqual([]);

    // Key defaults to string, Row has no default
    const events = await diagnose(`${imports}<my-grid (picked)="select($event)"></my-grid>`);
    expect(events[0][1]).toContain('CustomEvent<string>');
  });

  it('instantiates the component with the type arguments the element declares, leaving the others to their default type', async () => {
    const explicit = await diagnose(`${imports}<my-grid({ id: number }, number) rows="{ items }" (picked)="select($event)"></my-grid>`);
    expect(explicit).toHaveLength(1);
    expect(explicit[0][1]).toContain('CustomEvent<number>');

    const partial = await diagnose(`${imports}<my-grid({ id: number }) rows="{ items }" (selected)="select($event)"></my-grid>`);
    expect(partial).toHaveLength(1);
    expect(partial[0][1]).toContain('CustomEvent<{ id: number; }>');
  });

  it('does not infer the type parameters the element leaves out from the bindings: they take their default type', async () => {
    // Key would be inferred as number from the value without type arguments, it is string with them
    expect(await diagnose(`${imports}<my-grid rows="{ items }" key="{ 1 }"></my-grid>`)).toEqual([]);
    expect(await diagnose(`${imports}<my-grid({ id: number }) key="{ 1 }"></my-grid>`)).toEqual([
      ['key="{ 1 }"', 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error]
    ]);
  });

  it('type-checks the template of a generic component, reading its type parameters as their constraints', async () => {
    const source = '{ rows()[0].id }{ rows()[0].missing }';
    const analysis = await analyzeTemplate(project.path('src/grid.html'), source, new Map([[project.path('src/grid.ts'), ['Grid']]]));

    expect(getTemplateDiagnostics(analysis).map(({ span, message }) => [source.slice(span.start, span.end), message])).toEqual([
      ['missing', 'Property \'missing\' does not exist on type \'{ id: number; }\'.']
    ]);
  });

  it('reports a type argument that does not satisfy the constraint of the type parameter on the type arguments', async () => {
    expect(await diagnose(`${imports}<my-grid(string)></my-grid>`)).toContainEqual(
      ['string', 'Type \'string\' does not satisfy the constraint \'{ id: number; }\'.', DiagnosticCategory.Error]
    );
  });

  it('does not report the errors of the call inferring the type parameters, only those of the bindings', async () => {
    expect(await diagnose(`${imports}<my-grid rows="{ missing }"></my-grid>`)).toEqual([
      ['missing', 'Property \'missing\' does not exist on type \'App\'.', DiagnosticCategory.Error]
    ]);
  });

  it('types an element ref naming a generic component with the instantiation of the component', async () => {
    expect(await diagnose(`${imports}<my-grid #grid rows="{ items }"></my-grid>\n{ grid.rows()[0].name } { grid.rows()[0].missing }`)).toEqual([
      ['missing', 'Property \'missing\' does not exist on type \'{ id: number; name: string; }\'.', DiagnosticCategory.Error]
    ]);
    expect(await diagnose(`${imports}<my-grid({ id: number }) #grid></my-grid>\n{ grid.rows()[0].name }`)).toEqual([
      ['name', 'Property \'name\' does not exist on type \'{ id: number; }\'.', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics narrowed signals', () => {
  beforeAll(() => {
    project.write('src/profile.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      'import { resource, type Signal } from \'@xaendar/reactivity\';',
      'type User = { name: string, address?: { city: string } };',
      'class Menu { close(this: Menu, id: number): void { } }',
      'class Session { token?: string; isOpen(): this is { token: string } { return true; } menu(): Menu | null { return null; } }',
      '@WebComponent({ selector: \'my-profile\', templateUrl: \'./profile.html\' })',
      'export class Profile extends CustomElement {',
      '  declare user: Signal<User | null>;',
      '  declare count: Signal<number | undefined>;',
      '  readonly posts = resource(() => 1, async () => [{ title: \'a\' }]);',
      '  store = { user: this.user, posts: this.posts };',
      '  session = new Session();',
      '  rows = [{ label: \'a\' }, null];',
      '  take(user: Signal<User | null>): void { }',
      '  pick(name: string): void { }',
      '}',
      ''
    ].join('\n'));
  });

  /**
   * Analyzes a source as the template of `Profile` and returns its diagnostics as the text they are reported on and their message.
   */
  const diagnoseProfile = async (source: string) => {
    const analysis = await analyzeTemplate(project.path('src/profile.html'), source, new Map([[project.path('src/profile.ts'), ['Profile']]]));
    return getTemplateDiagnostics(analysis).map(({ span, message }) => [source.slice(span.start, span.end), message]);
  };

  it('names the signal of a service as the template does, and reports a misspelt one where it is read', async () => {
    const source = '@if (store.user() || count()) { { store.user().name } }\n{ store.user() ? store.user().nme : \'\' }\n{ store.usr() ? store.usr().name : pick(store.user() && store.user().name) }';

    expect(await diagnoseProfile(source)).toEqual([
      ['store.user()', '\'store.user()\' is possibly \'null\'.'],
      ['nme', expect.stringContaining('Property \'nme\' does not exist on type \'User\'')],
      ['usr', expect.stringContaining('Property \'usr\' does not exist')],
      ['usr', expect.stringContaining('Property \'usr\' does not exist')],
      ['store.user() && store.user().name', expect.stringContaining('Argument of type \'string | null\' is not assignable')]
    ]);
  });

  it('keeps what a method typed `this is` tells of its object, called again, and calls the method of a narrowed signal on its value', async () => {
    const source = [
      '@if (session.isOpen()) { @if (session.isOpen()) { { session.token.length } } }',
      '@if (session.isOpen() && count()) { { session.token.length } } @else if (session.isOpen()) { { session.token.length } }',
      '{ session.isOpen() ? session.token.length : session.isOpen() }',
      '@if (session.menu()) { <button (click)="session.menu().close(1)">x</button> }'
    ].join('\n');

    expect(await diagnoseProfile(source)).toEqual([]);
  });

  it('keeps what hasValue() tells of a resource, read after it in the same condition or expression', async () => {
    const source = [
      '@if (posts.hasValue() && posts().length) { { posts()[0].title } }',
      '@if (store.posts.hasValue() && store.posts().length) { { store.posts()[0].title } }',
      '{ store.posts.hasValue() && store.posts().length ? store.posts()[0].title : \'\' }',
      '{ posts.hasValue() ? posts()[0].title + posts().length : \'\' }',
      '@if (posts.hasValue()) { @if (posts.hasValue()) { { posts()[0].title } } }',
      '@if (store.posts.error()) { } @else if (store.posts.hasValue()) { { store.posts().length } { store.posts()[0].title } }',
      '@switch (posts.hasValue() ? posts().length : 0) { @case (1) { } }'
    ].join('\n');

    expect(await diagnoseProfile(source)).toEqual([]);
  });

  it('leaves out null and undefined from a signal of the component in the branches of the @if calling it, keeping the signal where it is not called', async () => {
    const source = [
      '@if (user()) { { user().name } <button (click)="take(user)" (dblclick)="pick(user().name)">{ user().address?.city }</button> }',
      '@if (user()?.address) { { user().address.city } }',
      '@if (!user()) { } @else if (count() === undefined) { { user().name } } @else { { count().toFixed() } }',
      '{ user().name }'
    ].join('\n');

    // Only the read outside of the @if keeps null
    expect(await diagnoseProfile(source)).toEqual([
      ['user()', 'Object is possibly \'null\'.']
    ]);
  });

  it('narrows the item of a @for, a @let and a template parameter, reporting what the condition does not leave out on the call', async () => {
    const source = [
      '@for (row of rows; track $index) { @if (row) { { row.label } } }',
      '@let current = user();',
      '@if (current) { { current.name } { current.address.city } }',
      '<template card(person: { name: string } | null)>@if (person) { { person.name } }</template>'
    ].join('\n');

    expect(await diagnoseProfile(source)).toEqual([
      ['current.address', '\'current.address\' is possibly \'undefined\'.']
    ]);
  });
});

describe('getTemplateDiagnostics of an @await', () => {
  beforeAll(() => {
    project.write('src/account.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      'import type { Signal } from \'@xaendar/reactivity\';',
      // The shape of the resources of core, which the stubs of the project leave out
      'interface ReadonlyResource<T> { (): T; status(): string; error(): unknown; hasValue(): this is ReadonlyResource<Exclude<T, undefined>>; }',
      'interface Resource<T> extends ReadonlyResource<T> { hasValue(): this is Resource<Exclude<T, undefined>>; reload(): boolean; }',
      'type User = { name: string };',
      '@WebComponent({ selector: \'my-account\', templateUrl: \'./account.html\' })',
      'export class Account extends CustomElement {',
      '  declare user: Resource<User | undefined>;',
      '  declare posts: ReadonlyResource<string[] | undefined>;',
      '  declare name: Signal<string>;',
      '  declare ready: boolean;',
      '  declare store: { user: Resource<User | undefined> };',
      '}',
      ''
    ].join('\n'));
  });

  /**
   * Analyzes a source as the template of `Account` and returns its diagnostics as the text they are reported on and their message.
   */
  const diagnoseAccount = async (source: string) => {
    const analysis = await analyzeTemplate(project.path('src/account.html'), source, new Map([[project.path('src/account.ts'), ['Account']]]));
    return getTemplateDiagnostics(analysis).map(({ span, message }) => [source.slice(span.start, span.end), message]);
  };

  it('narrows the value of every resource in its content, the error of its @error unknown, and keeps undefined outside', async () => {
    const source = [
      '@await (user, posts) { { user().name } { posts().length } } @loading { loading } @error (error) { { error } }',
      '@await (user) { } @loading { { user().name } } @error (error) { { error.message } }',
      '{ user().name }'
    ].join('\n');

    // The value keeps undefined out of the content, where the resource is not narrowed
    expect(await diagnoseAccount(source)).toEqual([
      ['user()', 'Object is possibly \'undefined\'.'],
      ['error', '\'error\' is of type \'unknown\'.'],
      ['user()', 'Object is possibly \'undefined\'.']
    ]);
  });

  it('rejects an expression that is no resource', async () => {
    const diagnostics = await diagnoseAccount('@await (name) { }');

    expect(diagnostics).toEqual([['name', expect.stringContaining('does not satisfy the expected type')]]);
  });

  it('rejects an operand that is no resource, the expression checked whole', async () => {
    const diagnostics = await diagnoseAccount('@await (ready ? name : user) { }');

    expect(diagnostics).toEqual([['ready ? name : user', expect.stringContaining('does not satisfy the expected type')]]);
  });

  it('narrows a resource listed by its name in the templates its content declares, and one reached through a member in its content', async () => {
    const source = [
      '@await (user, store.user) {',
      '  <template row()>{ user().name }</template>',
      '  @render row();',
      '  { store.user().name }',
      '}'
    ].join('\n');

    expect(await diagnoseAccount(source)).toEqual([]);
  });

  it('reports once, where it is written, the error of a resource written on several lines', async () => {
    const diagnostics = await diagnoseAccount('@await (store\n  .usr) { }');

    expect(diagnostics).toEqual([['usr', expect.stringContaining('Property \'usr\' does not exist')]]);
  });
});

describe('getTemplateDiagnostics of the iterable of a @for', () => {
  beforeAll(() => {
    project.write('src/listing.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      '@WebComponent({ selector: \'my-listing\', templateUrl: \'./listing.html\' })',
      'export class Listing extends CustomElement {',
      '  declare text: string;',
      '  declare either: string | string[];',
      '  declare kind: \'a\' | \'b\';',
      '  declare several: string | number | Set<string>;',
      '  declare count: number;',
      '  declare mixed: number | { id: number }[];',
      '  declare tags: Set<string>;',
      '  declare entries: Map<string, number>;',
      '  declare anything: any;',
      '  take(value: number | { id: number }): void { }',
      '  pick(name: string, value?: number): void { }',
      '}',
      ''
    ].join('\n'));
  });

  /**
   * Analyzes a source as the template of `Listing` and returns its diagnostics as the text they are reported on and their message.
   */
  const diagnoseListing = async (source: string) => {
    const analysis = await analyzeTemplate(project.path('src/listing.html'), source, new Map([[project.path('src/listing.ts'), ['Listing']]]));
    return getTemplateDiagnostics(analysis).map(({ span, message }) => [source.slice(span.start, span.end), message]);
  };

  it.each([
    ['text', 'string'],
    ['either', 'string | string[]'],
    ['kind', '"a" | "b"'],
    ['several', 'string | number | Set<string>']
  ])('reports the iterable %s, a string at runtime for some of its values, which _forItems throws for', async (name, type) => {
    const source = `@for (item of ${name}; track $index) { a }`;

    expect(await diagnoseListing(source)).toEqual([
      [name, expect.stringContaining(`Argument of type '${type}' is not assignable to parameter of type 'never'.`)]
    ]);
  });

  it('accepts a number, an iterable, a union of them and any, typing their items', async () => {
    expect(await diagnoseListing([
      '@for (index of count; track index) { { take(index) } }',
      '@for (item of mixed; track $index) { { take(item) } }',
      '@for (tag of tags; track tag) { { pick(tag) } }',
      '@for (entry of entries; track entry[0]) { { pick(entry[0], entry[1]) } }',
      '@for (item of anything; track item.id) { { pick(item.name) } }',
      '@for (letter of [...text]; track $index) { { pick(letter) } }'
    ].join('\n'))).toEqual([]);
  });
});

describe('getTemplateDiagnostics host directives', () => {
  beforeAll(() => {
    project.write('src/field.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      'import { Tooltip } from \'./directives\';',
      '@WebComponent({ selector: \'my-field\', hostDirectives: [{ directive: Tooltip, properties: [{ name: \'text\', alias: \'hint\' }], events: [\'shown\'] }], templateUrl: \'./field.html\' })',
      'export class Field extends CustomElement {}',
      ''
    ].join('\n'));
  });

  it('checks the inputs and the events the component exposes against the ones of the directive', async () => {
    const source = '@import { Field } from \'./field\';\n<my-field hint="a" (shown)="select($event)"></my-field>\n<my-field hint="{ 3 }"></my-field>';

    expect(await diagnose(source)).toEqual([
      ['$event', 'Argument of type \'CustomEvent<string>\' is not assignable to parameter of type \'number\'.', DiagnosticCategory.Error],
      ['hint="{ 3 }"', 'Type \'number\' does not satisfy the expected type \'string\'.', DiagnosticCategory.Error]
    ]);
  });

  it('treats what the component does not expose as an attribute and a native event of the element', async () => {
    expect(await diagnose('@import { Field } from \'./field\';\n<my-field text="a" (nope)="select(1)"></my-field>')).toEqual([
      ['nope', '\'nope\' is not an event of <my-field>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.', DiagnosticCategory.Warning]
    ]);
  });
});

describe('getTemplateDiagnostics of an exhaustive @switch', () => {
  beforeAll(() => {
    project.write('src/status.ts', [
      'import { CustomElement, WebComponent } from \'@xaendar/core\';',
      'import type { Signal } from \'@xaendar/reactivity\';',
      'import { Status } from \'./utils\';',
      '@WebComponent({ selector: \'my-status\', templateUrl: \'./status.html\' })',
      'export class StatusView extends CustomElement {',
      '  declare state: Signal<\'idle\' | \'loading\' | \'error\'>;',
      '  declare level: Signal<1 | 2>;',
      '  declare kind: Signal<Status>;',
      '  declare label: Signal<string>;',
      '}',
      ''
    ].join('\n'));
  });

  /**
   * Analyzes a source as the template of `StatusView` and returns its diagnostics as the text they are reported on and
   * their message.
   */
  const diagnoseStatus = async (source: string) => {
    const analysis = await analyzeTemplate(project.path('src/status.html'), source, new Map([[project.path('src/status.ts'), ['StatusView']]]));
    return getTemplateDiagnostics(analysis).map(({ span, message, category }) => [source.slice(span.start, span.end), message, category]);
  };

  it('reports nothing when the cases cover every value of a union', async () => {
    expect(await diagnoseStatus([
      '@import { Status } from \'./utils\';',
      '@switch (state()) { @case (\'idle\') @case (\'loading\') { a } @case (\'error\') { b } @default never; }',
      '@switch (level()) { @case (1) { a } @case (2) { b } @default never; }',
      '@switch (kind()) { @case (Status.Active) { a } @case (Status.Archived) { b } @default never; }',
      '<p @switch (level()) { @case (1) { title="a" } @case (2) { title="b" } @default never; }></p>'
    ].join('\n'))).toEqual([]);
  });

  it('names the values the cases leave uncovered on @default never;, in the content and among the bindings of a tag', async () => {
    expect(await diagnoseStatus([
      '@import { Status } from \'./utils\';',
      '@switch (state()) { @case (\'idle\') { a } @default never; }',
      '@switch (level()) { @case (1) { a } @default never; }',
      '@switch (kind()) { @case (Status.Active) { a } @default never; }',
      '<p @switch (state()) { @case (\'idle\') @case (\'loading\') { title="a" } @default never; }></p>'
    ].join('\n'))).toEqual([
      ['@default never;', '@switch is not exhaustive: no @case covers "loading" | "error". Add the missing @case, or replace @default never; with a @default branch.', DiagnosticCategory.Error],
      ['@default never;', '@switch is not exhaustive: no @case covers 2. Add the missing @case, or replace @default never; with a @default branch.', DiagnosticCategory.Error],
      ['@default never;', '@switch is not exhaustive: no @case covers Status.Archived. Add the missing @case, or replace @default never; with a @default branch.', DiagnosticCategory.Error],
      ['@default never;', '@switch is not exhaustive: no @case covers "error". Add the missing @case, or replace @default never; with a @default branch.', DiagnosticCategory.Error]
    ]);
  });

  it('reports a type no case can cover, as string', async () => {
    expect(await diagnoseStatus('@switch (label()) { @case (\'a\') { a } @default never; }')).toEqual([
      ['@default never;', '@switch is not exhaustive: no @case covers string. Add the missing @case, or replace @default never; with a @default branch.', DiagnosticCategory.Error]
    ]);
  });
});

describe('getTemplateDiagnostics of the syntax of a compiler extension', () => {
  it('reports the errors on the elements inside the blocks of an extension, on the name of their tag', async () => {
    const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child></my-child> }';
    const diagnostics = getTemplateDiagnostics(await project.analyze(source, createRegistry([fakeExtension])));

    expect(diagnostics.map(({ span }) => source.slice(span.start, span.end))).toEqual(['my-child']);
  });

  it('reports the error of a template that cannot be parsed even with the extensions, on its span', async () => {
    const source = '@shout (title) { <b> }';
    const diagnostics = getTemplateDiagnostics(await project.analyze(source, createRegistry([fakeExtension])));

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].category).toBe(DiagnosticCategory.Error);
  });
});

describe('getTemplateDiagnostics with the diagnostics of a compiler extension', () => {
  const source = '<b audit="x">y</b>';
  const diagnostics = vi.fn(() => [{ span: { start: 3, end: 8 }, message: 'audit is unknown', severity: 'warning' as const }, { span: { start: 0, end: 2 }, message: 'no audit here', severity: 'error' as const }]);

  it('adds the problems the extensions find in a template that compiles, after the others', async () => {
    const result = await project.analyze(source, createRegistry([createAuditExtension({ diagnostics })]));

    expect(getTemplateDiagnostics(result).map(({ span, message, category }) => [source.slice(span.start, span.end), message, category])).toEqual([
      ['audit', 'audit is unknown', DiagnosticCategory.Warning],
      ['<b', 'no audit here', DiagnosticCategory.Error]
    ]);
    expect(diagnostics).toHaveBeenCalledWith(expect.objectContaining({ source, ast: result.ast, registry: result.registry }));
  });

  it('adds none to a template that does not compile, and reports the error of an extension, which adds none either', async () => {
    const report = vi.fn();
    const broken = await project.analyze('<b audit="x">', createRegistry([createAuditExtension({ diagnostics })]));
    const failing = await project.analyze(source, createRegistry([createAuditExtension({ diagnostics: () => { throw new Error('broken'); } })]));

    expect(getTemplateDiagnostics(broken).map(({ message }) => message)).not.toContain('audit is unknown');
    expect(getTemplateDiagnostics(failing, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.diagnostics');
  });
});

describe('getTemplateDiagnostics of the translations of the messages', () => {
  const registry = createRegistry([i18nExtension]);
  const source = '<h1 i18n="@@home.title">Hello, { title }!</h1><p i18n="@@home.body">Welcome</p>';
  let translated: FixtureProject;

  beforeAll(() => {
    translated = createFixtureProject();
    translated.write('xaendar.json', JSON.stringify({ i18n: { sourceLocale: 'en', locales: { it: 'locale/it.json' }, missing: 'error' } }));
    translated.write('locale/it.json', JSON.stringify({ 'home.title': 'Ciao, {nome}!' }));
  });

  afterAll(() => {
    translated.dispose();
  });

  it('reports the translations the catalogs of the project lack or hold wrong, on the messages of the template', async () => {
    const result = await translated.analyze(source, registry);
    const found = getTemplateDiagnostics(result).map(({ span, message, category }): [string, string, DiagnosticCategory] => [source.slice(span.start, span.end), message, category]);

    expect(found).toEqual([
      ['i18n="@@home.title"', expect.stringMatching(/^The translation of "home.title" in it is not valid \(unknown-placeholder, column 7\)/), DiagnosticCategory.Error],
      ['i18n="@@home.title"', expect.stringMatching(/^The translation of "home.title" in it is not valid \(missing-placeholder\)/), DiagnosticCategory.Error],
      ['i18n="@@home.body"', 'No translation of "home.body" in it: Welcome', DiagnosticCategory.Error]
    ]);
  });

  it('reports nothing without the extension, which does not know the markers, or without the i18n section', async () => {
    expect(getTemplateDiagnostics(await translated.analyze('<h1>Hi</h1>', registry))).toEqual([]);
    expect((await diagnose(source)).filter(([, message]) => message.startsWith('No translation'))).toEqual([]);
  });
});
