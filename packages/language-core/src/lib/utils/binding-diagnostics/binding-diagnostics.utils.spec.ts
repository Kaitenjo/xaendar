import { DiagnosticCategory } from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTemplateDiagnostics } from '../../template-diagnostics/template-diagnostics';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';
import { IDLE_LISTENER_CODE, UNCALLED_VALUE_CODE, WRITTEN_OBJECT_CODE } from './binding-diagnostics.utils';

const TIMEOUT = 60_000;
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
  }, TIMEOUT);

  it('reports what a string holds, in the inputs and in the event handlers too', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="{ `n: ${label}` }" />\n<p title="{ \'n: \' + label }">{ label + \'!\' }</p>')).toEqual([
      written('label'), written('label'), written('label')
    ]);
  }, TIMEOUT);

  it('reports a condition TypeScript does not check, not one a missing function makes false', async () => {
    expect(await diagnose('<p class.on="{ loading }" part.on="{ maybe }">{ !loading ? 1 : 2 }{ !maybe ? 1 : 2 }</p>')).toEqual([condition('loading'), condition('loading')]);
  }, TIMEOUT);

  it('reports nothing for the values, the types it does not know and the inputs taking a function', async () => {
    expect(await diagnose('<p title="{ label() }" class.on="{ loading() }">{ anything }{ unknown }{ item }{ created }{ 1 + 1 }{ \'a\' + label() }{ `${label()}` }{ !loading() }</p>')).toEqual([]);
  }, TIMEOUT);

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
  }, TIMEOUT);

  it('reports an attribute of a component that is no input', async () => {
    expect(await diagnose('@import { Child } from \'./child\';\n<my-child label="a" data-x="{ label }" attr.title="{ label }" class.on="{ loading }" />')).toEqual([
      written('label'), written('label'), condition('loading')
    ]);
    // What it reads is checked like on a native element
    expect(getTemplateDiagnostics(await project.analyze('@import { Child } from \'./child\';\n<my-child label="a" data-x="{ missing }" />')).map(({ message }) => message)).toEqual([
      expect.stringContaining('\'missing\'')
    ]);
  }, TIMEOUT);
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
  }, TIMEOUT);

  it('reports an object written in a text or an attribute, not the value of a member', async () => {
    expect(await diagnoseObjects('<p title="{ ({ first: 1 }) }">{{}}{{ ...user }}{ `${({ user, label })}` }</p>')).toEqual([
      ['{ first: 1 }', object + hints.text], ['{}', object + hints.text], ['{ ...user }', object + hints.text], ['{ user, label }', object + hints.text]
    ]);
    expect(await diagnoseObjects('<p title="{ user }" data-names="{ names() }">{ user }{ names() }{ created }</p>')).toEqual([]);
  }, TIMEOUT);

  it('reports an object or a list given to the class, the style or the part of an element', async () => {
    expect(await diagnoseObjects('@import { Child } from \'./child\';\n<p class="{{ on: loading() }}" style="{ user }" part="{ names() }"></p>\n<my-child label="a" class="{ pair }" @if (loading()) { style="{ [1] }" }></my-child>')).toEqual([
      ['{ on: loading() }', object + hints.class], ['user', object + hints.style], ['names()', list + hints.part], ['pair', list + hints.class], ['[1]', list + hints.style]
    ]);
    expect(await diagnoseObjects('<p class="{ flags }" style="{ both }"></p>')).toEqual([['flags', object + hints.class], ['both', object + hints.style]]);
  }, TIMEOUT);

  it('reports the ones in the strings of the class, the style or the part, not in the ones of another attribute', async () => {
    expect(await diagnoseObjects('<p class="{ `card ${names()}` }" style="{ loading() ? \'color: \' + user : null }" title="{ `Names: ${names()}, ${user}` }"></p>')).toEqual([
      ['names()', list + hints.class], ['user', object + hints.style]
    ]);
  }, TIMEOUT);

  it('reports nothing for what has a string of its own, or a type telling nothing', async () => {
    expect(await diagnoseObjects('<p class="{ tokens }" style="{ label() }" part="{ anything }"></p><b class="{ empty }" part="{ item }" style="{ null }"></b><i class="{ brand }"></i>')).toEqual([]);
  }, TIMEOUT);
});
