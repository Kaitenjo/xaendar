import type { Function } from '@xaendar/types';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { Lexer } from '../lexer/lexer/lexer';
import { Parser } from '../parser/parser/parser';
import type { TemplateError } from '../models/template-error/template-error.model';

/**
 * The snippets of the documentation site, which resolves no `@xaendar/compiler`: this spec compiles what they show.
 */
const SNIPPETS = join(import.meta.dirname, '../../../../src/docs/src/snippets');

/**
 * A mistake a snippet shows: the text it writes, and the template holding it when the text alone is not one.
 */
type Mistake = string | readonly [written: string, toTemplate: Function<[written: string], string>];

/**
 * Writes a binding on an element.
 */
const onElement = (binding: string) => `<b ${binding}></b>`;

/**
 * Writes the content of a template after its `@import`, on the second line.
 */
const afterImport = (content: string) => `@import { Directive } from './directive.ts';\n${content}`;

/**
 * The mistakes the lexer and the parser report, by the snippet showing them.
 */
const MISTAKES: Readonly<Record<string, readonly Mistake[]>> = {
  'components/is-attribute-errors.txt': ['<button is="{name()}">Copy</button>'],
  'components/two-way-binding-errors.txt': ['<ex-stepper [(value)]="{quantity()}" />', '<ex-stepper [(value)]="quantity()" />'],
  'directives/custom-errors.txt': [['<p @@exTint @@exTint(color="red")>…</p>', afterImport]],
  'directives/nested-directives-error.txt': [['<p @@exTint(@@exTooltip(text="Hi"))>…</p>', afterImport]],
  'directives/structural-errors.txt': [['<p *exVisibleWhen(condition="{ shown() }" (click)="log()")>…</p>', afterImport], ['<p *exVisibleWhen(@if (ready()) { condition="{ shown() }" })>…</p>', afterImport]],
  'templates/at-sign-error.txt': ['<p>Write to info@example.com</p>'],
  'templates/attr-prefix-errors.txt': ['<ex-dialog attr.class="wide" />'],
  'templates/bound-twice-error.txt': ['<p title="static"\n  @if (on()) {\n    title="bound"\n  }\n>…</p>'],
  'templates/class-binding-error.txt': ['<li class.done="true">…</li>'],
  'templates/closing-case-error.txt': ['<div>x</DIV>'],
  'templates/defer-errors.txt': ['@defer () { … }', '@defer (never) { … }', '@defer (timer) { … }', '@defer (timer(soon)) { … }', '@defer (hover(a.b)) { … }', '@defer (idle, idle(1s)) { … }', '@hydrate (hover(more)) { … }', '@defer (idle) { … } @loading { … } @loading { … }', '@defer { … } @placeholder (after 1s) { … }', '@loading { … }'],
  'templates/element-ref-errors.txt': ['<div @if (a()) { #panel }></div>', '<input #field="name" />', '<input #root />', '<div #panel *visible></div>'],
  'templates/event-argument-errors.txt': [['(click)="save(); close()"', onElement], ['(click)="select?.(1)"', onElement], ['(click)="save"', onElement], ['(click)="() => save()"', onElement], ['(click)="count = 0"', onElement]],
  'templates/for-errors.txt': [['track task.id; let i = $index', written => `@for (task of tasks(); ${written}) { }`], '@if (a) { } @empty { }', ['} @empty (none) { }', written => `@for (task of tasks(); track task) { ${written}`]],
  'templates/forbidden-expressions.txt': ['{ count = 1 }', '{ new Date() }', '{ items.map(i => i * 2) }', '{ this.count() }', '{ (item as Row).id }', '{ /a/.test(text) }', '{ (a, b) }', '{ a; b }'],
  'templates/if-errors.txt': ['@if(ready()) { … }', '<p>…</p>\n@else { … }', '@if (user(); as u) { … }'],
  'templates/import-errors.txt': ['@import Card from \'./card.xd.component.ts\''],
  'templates/key-event-errors.txt': [['(keydown.ctrl.s)="save()"', onElement], ['(keydown.)="save()"', onElement], ['(keydown.shift.shift.a)="select()"', onElement]],
  'templates/less-than-error.txt': ['<p>1 < 2</p>'],
  'templates/let-errors.txt': ['@let root = 1;', '@let total = price()'],
  'templates/quotes-error.txt': ['<ex-card title=\'Tea\' />'],
  'templates/reusable-template-errors.txt': ['<template row() title="{a}"></template>', '<template><b>{ name() }</b></template>', '<template><b (click)="go()"></b></template>', '<template shadowrootmode="open"></template>', '@render row(...pair())'],
  'templates/script-style-error.txt': ['<style>p { color: red }</style>'],
  'templates/try-errors.txt': ['@try { … }', '@catch (error) { … }', '@try { … } @catch (e.message) { }'],
  'templates/void-element-error.txt': ['<input type="text">'],
  'tools/plugin-errors.txt': [['', () => '<input type="text">']],
  'tools/test-template-error.txt': [['', () => '<input type="text">']]
};

/**
 * Reads the error of a mistake: its description, the one the build prints for it, and the text the build shows under it.
 */
function readError(mistake: Mistake): { detail: string; located: string; phased: string; excerpt: string } {
  const template = typeof mistake === 'string' ? mistake : mistake[1](mistake[0]);
  try {
    new Parser(template, new Lexer(template).tokenize()).parse();
  } catch (error) {
    const { detail, message } = error as TemplateError;
    const [located, ...excerpt] = stripVTControlCharacters(message).split('\n');
    return { detail, located, phased: `${located.slice(0, located.indexOf(' '))} ${detail}`, excerpt: excerpt.join('\n') };
  }

  throw new Error(`The template compiles: ${template}`);
}

describe('the errors shown by the documentation', () => {
  const snippets = readdirSync(SNIPPETS, { recursive: true, encoding: 'utf-8' })
    .filter(path => path.endsWith('.txt'))
    .map(path => ({ path: path.replaceAll('\\', '/'), text: readFileSync(join(SNIPPETS, path), 'utf-8') }));

  it.each(snippets.filter(({ path }) => path in MISTAKES))('are the ones of the compiler in $path', ({ path, text }) => {
    const errors = MISTAKES[path].map(readError);
    for (const [i, mistake] of MISTAKES[path].entries()) {
      expect(text).toContain(typeof mistake === 'string' ? mistake : mistake[0]);
      expect(text).toContain(errors[i].detail);
    }

    // A message saying the phase is one of these mistakes, at the position it says, if any
    const written = text.match(/\[(?:Lexer|Parser)\].*/g) ?? [];
    expect(errors.flatMap(({ located, phased }) => [located, phased])).toEqual(expect.arrayContaining(written));
    if (/^ ---> /m.test(text) && written.length === 1) {
      expect(text).toContain(errors[0].excerpt);
    }
  });

  it('are all read by this spec', () => {
    expect(snippets.filter(({ path, text }) => /\[(?:Lexer|Parser)\]/.test(text) && !(path in MISTAKES)).map(({ path }) => path)).toEqual([]);
  });
});
