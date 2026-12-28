import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser';
import { findEvent } from './find-event.utils';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

describe('findEvent', () => {
  it.each([
    ['on an element', '<a (x)="f()"></a>'],
    ['on a child', '<a><b (x)="f()"></b></a>'],
    ['in a later sibling', '<a></a><b (x)="f()"></b>'],
    ['in a @if', '@if (a) { <b (x)="f()"></b> }'],
    ['in a @else if', '@if (a) { } @else if (b) { <b (x)="f()"></b> }'],
    ['in a @else', '@if (a) { } @else { <b (x)="f()"></b> }'],
    ['in a @for', '@for (item of items; track item) { <b (x)="f()"></b> }'],
    ['in the @empty of a @for', '@for (item of items; track item) { <b></b> } @empty { <b (x)="f()"></b> }'],
    ['in a @case', '@switch (a) { @case (1) { <b (x)="f()"></b> } }'],
    ['in a @default', '@switch (a) { @default { <b (x)="f()"></b> } }'],
    ['in a template', '<template row()><b (x)="f()"></b></template>'],
    ['in a @hydrate', '@hydrate (idle) { <b (x)="f()"></b> }'],
    ['in a @client', '@client { <b (x)="f()"></b> }'],
    ['in a @try', '@try { <b (x)="f()"></b> } @catch { }'],
    ['in a @catch', '@try { <b></b> } @catch (error) { <b (x)="f()"></b> }'],
    ['in a @defer', '@defer (idle) { <b (x)="f()"></b> }'],
    ['in the @placeholder of a @defer', '@defer (idle) { <b></b> } @placeholder { <b (x)="f()"></b> }'],
    ['in the @loading of a @defer', '@defer (idle) { <b></b> } @placeholder { <b></b> } @loading { <b (x)="f()"></b> }'],
    ['in the @error of a @defer', '@defer (idle) { <b></b> } @loading { <b></b> } @error { <b (x)="f()"></b> }'],
    ['in an @await', '@await (a) { <b (x)="f()"></b> }'],
    ['in the @loading of an @await', '@await (a) { <b></b> } @loading { <b (x)="f()"></b> }'],
    ['in the @error of an @await', '@await (a) { <b></b> } @loading { <b></b> } @error { <b (x)="f()"></b> }'],
    ['in the @error of an @await without @loading', '@await (a) { <b></b> } @error { <b (x)="f()"></b> }'],
    ['in a conditional binding', '<a @if (b) { (x)="f()" }></a>'],
    ['in a later branch of a conditional binding', '<a @if (b) { c="1" } @else { (x)="f()" }></a>'],
    ['in a @switch binding', '<a @switch (b) { @case (1) { (x)="f()" } }></a>'],
    ['in a conditional binding of a conditional binding', '<a @if (b) { @if (c) { (x)="f()" } }></a>'],
    ['on a directive', '<a @@tip((x)="f()")></a>'],
    ['on a later directive', '<a @@tip @@other((x)="f()")></a>'],
    ['in a conditional binding of a directive', '<a @@tip(@if (b) { (x)="f()" })></a>'],
    ['on a directive of a conditional binding', '<a @if (b) { @@tip((x)="f()") }></a>']
  ])('finds a listener %s', (_case, template) => {
    expect(findEvent(parse(template))).toMatchObject({ name: 'x' });
  });

  it.each([
    ['in nodes without listeners', '<a b="1" c="{d}"><p>text { e }</p></a>'],
    ['in the bindings of an element without listeners', '<a @if (b) { c="1" } @@tip(d="1")></a>'],
    ['in a @if without an alternate', '@if (a) { <b></b> }'],
    ['in a @for without @empty, and in one with an @empty without listeners', '@for (item of items; track item) { <b></b> } @for (item of items; track item) { } @empty { <b></b> }'],
    ['in a @defer without the blocks following it', '@defer (idle) { <b></b> }'],
    ['in an @await without the blocks following it', '@await (a) { <b></b> }'],
    ['in a @render, a @let and an interpolation', '@let a = 1; { a } @render row()']
  ])('finds nothing %s', (_case, template) => {
    expect(findEvent(parse(template))).toBeUndefined();
  });
});

describe('findEvent in the nodes of an extension', () => {
  const registry = createRegistry([fakeExtension]);
  const parseWith = (template: string) => parseTemplate(template, registry);

  it.each([
    ['in the content of a block', '@shout (a) { <b (x)="f()"></b> }'],
    ['in the branch of a block', '@shout (a) { } @other { <b (x)="f()"></b> }']
  ])('finds the listener %s, read as the generic parser writes the node', (_case, template) => {
    expect(findEvent(parseWith(template))).toMatchObject({ name: 'x' });
  });

  it('finds nothing in the nodes of an extension holding no listener', () => {
    expect(findEvent(parseWith('@shout (a) { <b></b> } @other { c } @bang 2;'))).toBeUndefined();
  });
});
