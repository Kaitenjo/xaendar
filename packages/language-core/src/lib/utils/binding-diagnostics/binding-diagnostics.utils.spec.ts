import { DiagnosticCategory } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTemplateDiagnostics } from '../../template-diagnostics/template-diagnostics';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';
import { IDLE_LISTENER_CODE, UNCALLED_VALUE_CODE, WRITTEN_OBJECT_CODE } from './binding-diagnostics.utils';

const APP = [
  'import type { Signal } from \'@xaendar/reactivity\';',
  'import { CustomElement, WebComponent } from \'@xaendar/core\';',
  '@WebComponent({ selector: \'my-app\', templateUrl: \'./app.html\' })',
  'export class App<Item> extends CustomElement {',
  '  label!: Signal<string>;',
  '  loading!: Signal<boolean>;',
  '  maybe?: Signal<string>;',
  '  store!: { name: Signal<string> };',
  '  rows!: Signal<{ id: number }[]>;',
  '  anything: any;',
  '  unknown: unknown;',
  '  item!: Item;',
  '  created!: Date;',
  '  user!: { first: string };',
  '  names!: Signal<string[]>;',
  '  pair!: [string, string] | null;',
  '  tokens!: DOMTokenList;',
  '  empty!: {};',
  '  flags!: Record<string, boolean>;',
  '  both!: { first: string } & { last: string };',
  '  brand!: string & { readonly brand: \'kind\' };',
  '  add(): void { }',
  '}'
].join('\n');
let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
  project.write('src/app.ts', APP);
});

afterAll(() => {
  project.dispose();
});

/**
 * Analyzes a template and returns the text its diagnostics of the values left uncalled are reported on, with the message.
 */
const diagnose = async (source: string) => getTemplateDiagnostics(await project.analyze(source))
  .filter(({ code, category }) => code === UNCALLED_VALUE_CODE && category === DiagnosticCategory.Error)
  .map(({ span, message }) => [source.slice(span.start, span.end), message]);

/**
 * Analyzes a template and returns the text its diagnostics of the objects written as strings are reported on, with the message.
 */
const diagnoseObjects = async (source: string) => getTemplateDiagnostics(await project.analyze(source))
  .filter(({ code, category }) => code === WRITTEN_OBJECT_CODE && category === DiagnosticCategory.Error)
  .map(({ span, message }) => [source.slice(span.start, span.end), message]);

const written = (name: string): string[] => [name, `'${name}' is a signal or a function, not the value to write: call it to read its value, ${name}().`];
const condition = (name: string): string[] => [name, `'${name}' is a signal or a function, always true: call it to read its value, ${name}().`];
const unnamed = (text: string): string[] => [text, 'This expression is a signal or a function, not the value to write: call it to read its value.'];

describe('getBindingDiagnostics', () => {
  it('reports what a text and an attribute write, in every block', async () => {
    expect(await diagnose('<p>{ label }</p>\n<p title="{ label }" class="{ (label) }" data-x="{store.name}">{ add }</p>')).toEqual([
      written('label'), written('label'), written('label'), written('store.name'), written('add')
    ]);
    expect(await diagnose('@if (loading()) { @for (row of rows(); track row.id) { <b>{ row.id }{ label }</b> } } @else { { maybe } }')).toEqual([written('label'), written('maybe')]);
    expect(await diagnose('@let text = label;\n<p>{ text }{ text() }</p>')).toEqual([written('text')]);
    expect(await diagnose('<p>{ loading() ? label : \'\' }</p>')).toEqual([unnamed('loading() ? label : \'\'')]);
  });

  it('names the signal whose length, or name, is read without its call, wherever the template reads it', async () => {
    const uncalled = '(this: never) => \'call the signal to read its value\'';
    project.write('src/app.ts', APP.replace('  label!', `  items!: (() => string[]) & { get(): string[]; readonly length: ${uncalled}; readonly name: ${uncalled} };\n  user$!: (() => { name: string }) & { readonly name: ${uncalled} };\n  add1(count: number): void { }\n  label!`).replace('maybe?: Signal<string>;', `maybe?: (() => string[]) & { readonly length: ${uncalled} };`));
    const messages = async (source: string): Promise<string[]> => getTemplateDiagnostics(await project.analyze(source)).filter(({ category }) => category === DiagnosticCategory.Error).map(({ message }) => message);
    const length = '\'items\' is a signal, whose length is the one of a function: call it to read its value, items().length.';
    const sources = [
      '{ items.length }',
      '{ `${items.length} rows` }',
      '{ items.length * 2 }',
      '<p title="{ items.length }" class.on="{ items.length }" class.off="{ !items.length }"></p>',
      '@if (items.length) { a }',
      '@if (!items.length) { a }',
      '@if (items.length > 0) { a }',
      '@for (index of items.length; track index) { a }',
      '@import { Child } from \'./child\';\n<my-child label="a" size="{ items.length }"></my-child>',
      '<p (click)="add1(items.length)"></p>',
      '@let count = items.length;\n@if (count > 0) { a }',
      '@let count = items.length;\n{ count }'
    ];
    const found = new Array<string[]>();
    for (const source of sources) {
      found.push(await messages(source));
    }

    expect(found).toEqual(sources.map((_, index) => index === 3 ? [length, length, length] : [length]));
    expect(await messages('{ user$.name }')).toEqual(['\'user$\' is a signal, whose name is the one of a function: call it to read its value, user$().name.']);
    const maybe = '\'maybe\' is a signal, whose length is the one of a function: call it to read its value, maybe?.().length.';
    expect(await messages('<p class.on="{ maybe?.length }" class.off="{ !maybe?.length }">{ maybe?.length }</p>')).toEqual([maybe, maybe, maybe]);
    expect(await messages('{ items.length() }')).toEqual([length]);
    expect(await messages('@switch (items.length) { @case (0) { a } @default { b } }')).toEqual([length]);
    project.write('src/app.ts', APP);
  });

  it('reports what a string holds, in the inputs and in the event handlers too', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="{ `n: ${label}` }" />\n<p title="{ \'n: \' + label }">{ label + \'!\' }</p>')).toEqual([
      written('label'), written('label'), written('label')
    ]);
  });

  it('reports a condition TypeScript does not check, not one a missing function makes false', async () => {
    expect(await diagnose('<p class.on="{ loading }" part.on="{ maybe }">{ !loading ? 1 : 2 }{ !maybe ? 1 : 2 }</p>')).toEqual([condition('loading'), condition('loading')]);
  });

  it('reports nothing for the values, the types it does not know and the inputs taking a function', async () => {
    expect(await diagnose('<p title="{ label() }" class.on="{ loading() }">{ anything }{ unknown }{ item }{ created }{ 1 + 1 }{ \'a\' + label() }{ `${label()}` }{ !loading() }</p>')).toEqual([]);
  });

  it('warns about a listener only reading a signal', async () => {
    const source = '<button (click)="open()" (keydown.enter)="open.set(true)" (input)="add()" (bubbling)="label()">{ open() }</button>\n<my-child label="a" [(count)]="open" />';
    project.write('src/app.ts', 'export class App {\n  open!: (() => boolean) & { get(): boolean, set(value: boolean): void };\n  add(): void { }\n label!: () => string;\n}');
    const warnings = getTemplateDiagnostics(await project.analyze(source)).filter(({ code }) => code === IDLE_LISTENER_CODE);
    project.write('src/app.ts', APP);

    expect(warnings).toEqual([{
      span: { start: source.indexOf('open()'), end: source.indexOf('open()') + 4 },
      message: 'This listener does nothing: open() only reads the signal. Write it, as in open.set(…), or call a method of the component.',
      category: DiagnosticCategory.Warning,
      code: IDLE_LISTENER_CODE
    }]);
  });

  it('reports an attribute of a component that is no input', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="a" data-x="{ label }" attr.title="{ label }" class.on="{ loading }" />')).toEqual([
      written('label'), written('label'), condition('loading')
    ]);
    // What it reads is checked like on a native element
    expect(getTemplateDiagnostics(await project.analyze('@import { Child } from \'./child\';\n<my-child label="a" data-x="{ missing }" />')).map(({ message }) => message)).toEqual([
      expect.stringContaining('\'missing\'')
    ]);
  });
});

describe('getBindingDiagnostics of the objects written as strings', () => {
  const object = 'An object is written as [object Object]: ';
  const list = 'A list is written with commas between its items: ';
  const hints = {
    text: 'write one of its values, or JSON.stringify(…).',
    class: 'toggle each class with class.name="{ … }", or give it to @@class.',
    style: 'set each property with style.name="{ … }", or give an object to @@style.',
    part: 'toggle each part with part.name="{ … }".'
  };

  it('tells the interpolation with two braces of other frameworks, in a text and in an attribute', async () => {
    expect(await diagnoseObjects('<p title="{{ user }}">Hello {{ label }}</p>\n@for (row of rows(); track row.id) { {{ row }} }')).toEqual([
      ['{ user }', 'An interpolation has one brace on each side: write { user }, not {{ user }}.'],
      ['{ label }', 'An interpolation has one brace on each side: write { label() }, not {{ label }}.'],
      ['{ row }', 'An interpolation has one brace on each side: write { row }, not {{ row }}.']
    ]);
  });

  it('reports an object written in a text or an attribute, not the value of a member', async () => {
    expect(await diagnoseObjects('<p title="{ ({ first: 1 }) }">{{}}{{ ...user }}{ `${({ user, label })}` }</p>')).toEqual([
      ['{ first: 1 }', object + hints.text], ['{}', object + hints.text], ['{ ...user }', object + hints.text], ['{ user, label }', object + hints.text]
    ]);
    expect(await diagnoseObjects('<p title="{ user }" data-names="{ names() }">{ user }{ names() }{ created }</p>')).toEqual([]);
  });

  it('reports an object or a list given to the class, the style or the part of an element', async () => {
    expect(await diagnoseObjects('@import { Child } from \'./child\';\n<p class="{{ on: loading() }}" style="{ user }" part="{ names() }"></p>\n<my-child label="a" class="{ pair }" @if (loading()) { style="{ [1] }" }></my-child>')).toEqual([
      ['{ on: loading() }', object + hints.class], ['user', object + hints.style], ['names()', list + hints.part], ['pair', list + hints.class], ['[1]', list + hints.style]
    ]);
    expect(await diagnoseObjects('<p class="{ flags }" style="{ both }"></p>')).toEqual([['flags', object + hints.class], ['both', object + hints.style]]);
  });

  it('reports the ones in the strings of the class, the style or the part, not in the ones of another attribute', async () => {
    expect(await diagnoseObjects('<p class="{ `card ${names()}` }" style="{ loading() ? \'color: \' + user : null }" title="{ `Names: ${names()}, ${user}` }"></p>')).toEqual([
      ['names()', list + hints.class], ['user', object + hints.style]
    ]);
  });

  it('reports nothing for what has a string of its own, or a type telling nothing', async () => {
    expect(await diagnoseObjects('<p class="{ tokens }" style="{ label() }" part="{ anything }"></p><b class="{ empty }" part="{ item }" style="{ null }"></b><i class="{ brand }"></i>')).toEqual([]);
  });
});
