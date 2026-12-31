import { createRegistry, defineExtension } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import type { LanguageService, QuickInfo } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuditExtension } from '../testing/audit-extension/audit-extension.utils';
import { createFixtureProject } from '../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../types/fixture-project.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import { getTemplateHover } from './template-hover';

const template = [
  '@import { Child } from \'./child\';',
  '@import { Tooltip } from \'./directives\';',
  '<my-child label="{title}" (closed)="select(1)" @@tooltip(text="a" (shown)="select(2)")></my-child>',
  '@for (item of items; track item.id) { {item.name} }'
].join('\n');

let project: FixtureProject;
let analysis: TemplateAnalysis;

beforeAll(async () => {
  project = createFixtureProject();
  analysis = (await project.analyze(template)).analysis!;
  // Builds the program and type-checks the shim once, so that the tests ask TypeScript about a warm program
  analysis.languageService.getSemanticDiagnostics(analysis.shimPath);
});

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
 * Returns a copy of the analysis whose language service answers a quick info.
 */
const withQuickInfo = (quickInfo: Partial<QuickInfo> | undefined): TemplateAnalysis => ({
  ...analysis,
  languageService: { ...analysis.languageService, getQuickInfoAtPosition: () => quickInfo } as unknown as LanguageService
});

describe('getTemplateHover', () => {
  it('shows the JSDoc of the class on the tag name of a component, in the opening and in the closing tag', () => {
    const hover = getTemplateHover(analysis, at('my-child'));

    expect(hover?.contents).toContain('class Child');
    expect(hover?.contents).toContain('A child component.');
    expect(analysis.source.slice(hover!.span.start, hover!.span.end)).toBe('my-child');
    expect(getTemplateHover(analysis, at('my-child', 1))?.contents).toContain('A child component.');
  });

  it('adds the parts the component exposes on its tag name, telling the ones expressions write, alone when TypeScript knows nothing', () => {
    project.write('src/child.html', '<b part="label"></b><i part.icon="{1}"></i>');
    expect(getTemplateHover(analysis, at('my-child'))?.contents).toMatch(/A child component\.[\s\S]*\*\*Parts\*\*: `label`, `icon`$/);

    project.write('src/child.html', '<b part="{kind}"></b>');
    const hover = getTemplateHover(withQuickInfo(undefined), at('my-child'));
    expect(hover?.contents).toBe('**Parts**: none, but parts expressions write');
    expect(analysis.source.slice(hover!.span.start, hover!.span.end)).toBe('my-child');

    project.write('src/child.html', '<b part="{kind}"></b><i part="label"></i>');
    expect(getTemplateHover(analysis, at('my-child'))?.contents).toMatch(/\*\*Parts\*\*: `label`, and parts expressions write$/);

    // A name never ends its code span: what follows would be markdown, whose images load
    project.write('src/child.html', '<b part="a`![x](y)`"></b>');
    expect(getTemplateHover(analysis, at('my-child'))?.contents).toMatch(/\*\*Parts\*\*: `` a`!\[x\]\(y\)` ``$/);

    project.write('src/child.html', '<b></b>');
    expect(getTemplateHover(analysis, at('my-child'))?.contents).not.toContain('Parts');
    expect(getTemplateHover(analysis, at('label'))?.contents).not.toContain('Parts');
  });

  it('shows the JSDoc of the class on the selector of a directive, and on the name of an imported symbol', () => {
    expect(getTemplateHover(analysis, at('tooltip('))?.contents).toContain('Shows a tooltip.');
    expect(getTemplateHover(analysis, at('Child'))?.contents).toContain('A child component.');
  });

  it('shows the JSDoc of the @Property on an attribute, with its tags', () => {
    const { contents } = getTemplateHover(analysis, at('label'))!;

    expect(contents).toContain('(accessor) Child.label: InputSignal<string>');
    expect(contents).toContain('The text of the child.');
    expect(contents).toContain('*@example* — <my-child label="a" />');
  });

  it('shows the JSDoc of the @Event on an event, inherited ones included', () => {
    expect(getTemplateHover(analysis, at('closed'))?.contents).toContain('Emitted when the child is closed.');
  });

  it('shows what TypeScript knows about the identifiers of the expressions', () => {
    const hover = getTemplateHover(analysis, at('title'));

    expect(hover?.contents).toContain('title: string');
    expect(hover?.contents).toContain('The title of the page.');
    expect(analysis.source.slice(hover!.span.start, hover!.span.end)).toBe('title');
    expect(getTemplateHover(analysis, at('select'))?.contents).not.toContain('\n\n\n');
    expect(getTemplateHover(analysis, at('item'))?.contents).toContain('item');
  });

  it('shows nothing on the path of an @import, outside of a symbol, or when the declaration is unknown', () => {
    expect(getTemplateHover(analysis, at('./directives'))).toBeUndefined();
    expect(getTemplateHover(analysis, analysis.source.indexOf('\n@for'))).toBeUndefined();
    expect(getTemplateHover(withQuickInfo(undefined), at('my-child'))).toBeUndefined();
    expect(getTemplateHover(withQuickInfo(undefined), at('title'))).toBeUndefined();
  });

  it('shows nothing when the shim is not in the program, or the symbol is not mapped onto the template', () => {
    expect(getTemplateHover({ ...analysis, shimPath: '/missing.ts' }, at('title'))).toBeUndefined();
    expect(getTemplateHover(withQuickInfo({ displayParts: [], textSpan: { start: 0, length: 1 } }), at('title'))).toBeUndefined();
  });

  it('writes the tags without text, and quick infos without documentation or tags', () => {
    const textSpan = { start: 0, length: 0 };
    const displayParts = [{ text: 'foo', kind: 'text' }];

    expect(getTemplateHover(withQuickInfo({ displayParts, textSpan, tags: [{ name: 'deprecated' }] }), at('my-child'))?.contents).toBe('```ts\nfoo\n```\n\n*@deprecated*');
    expect(getTemplateHover(withQuickInfo({ displayParts, textSpan }), at('my-child'))?.contents).toBe('```ts\nfoo\n```');
  });
});

describe('getTemplateHover of imported symbols', () => {
  it('shows the JSDoc of a signal read by calling it, the one of the call signature when it has none', async () => {
    project.write('src/state.ts', [
      'type Signal<T> = { set(value: T): void } & {',
      '  /**',
      '   * Get the current value.',
      '   *',
      '   * @returns The current value.',
      '   */',
      '  (): T;',
      '};',
      '/** The state of the cart. */',
      'export declare const cart: {',
      '  /** The items of the cart. */',
      '  items: Signal<number[]>;',
      '  /** @deprecated Use items. */',
      '  rows: Signal<number[]>;',
      '  total: Signal<number>;',
      '};',
      ''
    ].join('\n'));
    const source = '@import { cart } from \'./state\';\n{ cart.items() }{ cart.rows() }{ cart.total() }';
    const { analysis: called } = await project.analyze(source);
    const contentsOf = (text: string) => getTemplateHover(called!, source.indexOf(text) + 1)?.contents;

    expect(contentsOf('items()')).toBe('```ts\n(property) items: () => number[]\n```\n\nThe items of the cart.');
    expect(contentsOf('rows()')).toBe('```ts\n(property) rows: () => number[]\n```\n\n*@deprecated* — Use items.');
    expect(contentsOf('total()')).toBe('```ts\n(property) total: () => number\n```\n\nGet the current value.\n\n*@returns* — The current value.');
  });

  it('shows what TypeScript knows about a name it has no definition of', async () => {
    const source = '@import { formatDate } from \'./utils\';\n{ formatDate(1).missing() }';
    const { analysis: called } = await project.analyze(source);

    expect(getTemplateHover(called!, source.indexOf('missing') + 1)?.contents).toBe('```ts\nany\n```');
  });

  it('shows what TypeScript knows about an imported symbol, on its @import and in the expressions', async () => {
    const source = '@import { formatDate } from \'./utils\';\n{ formatDate(1) }';
    const symbols = (await project.analyze(source)).analysis!;

    expect(getTemplateHover(symbols, source.indexOf('formatDate') + 1)?.contents).toContain('formatDate(value: number): string');
    expect(getTemplateHover(symbols, source.lastIndexOf('formatDate') + 1)?.contents).toContain('Formats a date.');
  });

  it('shows what TypeScript knows about a type named by a cast', async () => {
    const source = '@import { Row } from \'./utils\';\n{ items[0] as Row }';
    const symbols = (await project.analyze(source)).analysis!;

    expect(getTemplateHover(symbols, source.lastIndexOf('Row') + 1)?.contents).toContain('interface Row');
  });
});

describe('getTemplateHover of a component reading templates from its content', () => {
  let listProject: FixtureProject;

  beforeAll(() => {
    listProject = createFixtureProject();
  });

  afterAll(() => {
    listProject.dispose();
  });

  it('adds the templates the component reads from its content on its tag name, with the parameters its accessors declare', async () => {
    listProject.write('src/list.html', '');
    listProject.write('src/list.ts', [
      'import { Query, QuerySignal, TemplateRef, WebComponent } from \'@xaendar/core\';',
      'type ContentTemplate<Params extends unknown[]> = { template: TemplateRef<Params> };',
      '@WebComponent({ selector: \'my-list\', templateUrl: \'./list.html\' })',
      'export class List {',
      '  @Query.contentTemplate(\'row\') public accessor row!: QuerySignal<TemplateRef<[user: { name: string }, index: number]> | null>;',
      '  @Query.contentTemplateRequired(\'empty\') public accessor empty!: QuerySignal<TemplateRef<[]>>;',
      '  @Query.contentTemplateAll(\'columns\') public accessor columns!: QuerySignal<readonly ContentTemplate<[row: number]>[]>;',
      '  @Query.contentTemplate(\'loose\') public accessor loose!: QuerySignal<TemplateRef<unknown[]> | null>;',
      '  @Query.contentTemplate(\'bare\') public accessor bare!: QuerySignal<TemplateRef | null>;',
      '  @Query.contentTemplate(\'untyped\') public accessor untyped;',
      '}',
      ''
    ].join('\n'));
    const source = '@import { List } from \'./list\';\n<my-list></my-list>';
    const listAnalysis = (await listProject.analyze(source)).analysis!;
    const contents = getTemplateHover(listAnalysis, source.indexOf('my-list') + 1)?.contents;

    expect(contents).toMatch(/\n\n\*\*Content templates\*\*: `row\(user: \{ name: string \}, index: number\)`, `empty\(\)` \(required\), `columns\(row: number\)` \(any number\), `loose\(…\)`, `bare\(…\)`, `untyped\(…\)`$/);

    // An accessor TypeScript cannot read, as for a component of a compiled library
    const metadatas = listAnalysis.metadatas.map(metadata => (metadata.type === 'component' && metadata.contentTemplates
      ? { ...metadata, contentTemplates: new Map([...metadata.contentTemplates].map(([name, template]) => [name, { ...template, declaration: { fileName: '/nowhere.ts', span: { start: 0, end: 1 } } }])) }
      : metadata));
    expect(getTemplateHover({ ...listAnalysis, metadatas }, source.indexOf('my-list') + 1)?.contents).toContain('`row(…)`');
  });

  it('writes the parts before the content templates', async () => {
    listProject.write('src/list.html', '<b part="label"></b>');
    const source = '@import { List } from \'./list\';\n<my-list></my-list>';
    const hover = getTemplateHover((await listProject.analyze(source)).analysis!, source.indexOf('my-list') + 1);

    expect(hover?.contents).toMatch(/\*\*Parts\*\*: `label`\n\n\*\*Content templates\*\*: `row/);
  });
});

describe('getTemplateHover in the blocks of a compiler extension', () => {
  it('shows the JSDoc of the class on the tag name of a component inside a block of an extension', async () => {
    const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
    const { analysis: extended } = await project.analyze(source, createRegistry([fakeExtension]));

    expect(getTemplateHover(extended!, source.indexOf('my-child') + 2)?.contents).toContain('A child component.');
  });
});

describe('getTemplateHover with the hover of a compiler extension', () => {
  const source = '@import { Child } from \'./child\';\n@shout (title) { <my-child label="{loud}"></my-child> } @other { none }';
  const hover = vi.fn((node: { span: { start: number, end: number }, kind: string }, { branch, offset }: { branch?: { kind: string }, offset: number }) => ({ contents: `${node.kind}:${branch?.kind ?? 'block'}:${offset}`, span: node.span }));
  const extended = defineExtension({ ...fakeExtension, editor: { ...fakeExtension.editor, hover } });

  it('asks the extension where the compiler has nothing to show, for its nodes only', async () => {
    const { analysis: extension } = await project.analyze(source, createRegistry([extended]));
    const keyword = source.indexOf('@shout') + 1;

    expect(getTemplateHover(extension!, keyword)).toEqual({ contents: `shout:block:${keyword}`, span: expect.objectContaining({ start: source.indexOf('@shout') }) });
    const branch = source.indexOf('@other') + 1;
    expect(getTemplateHover(extension!, branch)?.contents).toBe(`shout:other:${branch}`);
    // The first line holds no node of the extension
    expect(getTemplateHover(extension!, 2)).toBeUndefined();
  });

  it('shows what the compiler knows before asking the extension', async () => {
    hover.mockClear();
    const { analysis: extension } = await project.analyze(source, createRegistry([extended]));

    expect(getTemplateHover(extension!, source.indexOf('my-child') + 2)?.contents).toContain('A child component.');
    expect(hover).not.toHaveBeenCalled();
  });

  it('reports the error of an extension and shows nothing, as without it', async () => {
    const failing = defineExtension({ ...fakeExtension, editor: { hover: () => { throw new Error('broken'); } } });
    const { analysis: extension } = await project.analyze(source, createRegistry([failing]));
    const report = vi.fn();

    expect(getTemplateHover(extension!, source.indexOf('@shout') + 1, report)).toBeUndefined();
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/fake', 'editor.hover');
  });
});

describe('getTemplateHover with the hover of the elements of a compiler extension', () => {
  const source = '<b audit="save"><i audit="inner">x</i></b><u>none</u>';
  const hover = vi.fn((element: { tagName: string }, { offset }: { offset: number }) => ({ contents: `${element.tagName}:${offset}`, span: { start: 0, end: 3 } }));

  it('asks the extension where the compiler has nothing to show, for the elements holding its data, the innermost first', async () => {
    const { analysis } = await project.analyze(source, createRegistry([createAuditExtension({ element: { hover } })]));
    const inner = source.indexOf('inner') + 1;

    expect(getTemplateHover(analysis!, inner)).toEqual({ contents: `i:${inner}`, span: { start: 0, end: 3 } });
    expect(getTemplateHover(analysis!, 2)?.contents).toBe('b:2');
    expect(getTemplateHover(analysis!, source.indexOf('none'))).toBeUndefined();
  });

  it('goes on with the next element when the innermost answers nothing, and reports the error of an extension', async () => {
    const answers = vi.fn((element: { tagName: string }) => { if (element.tagName === 'i') { throw new Error('broken'); } return { contents: 'outer', span: { start: 0, end: 3 } }; });
    const { analysis } = await project.analyze(source, createRegistry([createAuditExtension({ element: { hover: answers } })]));
    const report = vi.fn();

    expect(getTemplateHover(analysis!, source.indexOf('inner') + 1, report)?.contents).toBe('outer');
    expect(report).toHaveBeenCalledWith(new Error('broken'), '@acme/audit', 'editor.element.hover');
  });

  it('shows nothing when the extension gives no function for the elements', async () => {
    const { analysis } = await project.analyze(source, createRegistry([createAuditExtension({})]));

    expect(getTemplateHover(analysis!, 2)).toBeUndefined();
  });
});
