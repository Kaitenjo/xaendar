import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../../internals/src/testing/time-growth.testing';
import { parseTemplate } from '../../../compile/compile';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { Lexer } from '../../lexer/lexer';
import { outlineTemplate, writeEmptyBlock } from './template-outline.utils';

const noop = () => [];
const noopGenerator = async () => undefined;

/**
 * An extension whose blocks need some branches, between their braces or after them.
 */
const REGISTRY = createRegistry([{
  name: 'demo',
  apiVersion: 1,
  lexer: {
    blocks: [
      { keyword: 'pick', body: 'branches', branches: [{ keyword: 'few' }, { keyword: 'rest', required: true }, { keyword: 'last', kind: 'closing', required: true }] },
      { keyword: 'mark', branches: [{ keyword: 'done', required: true }] },
      { keyword: 'plain', parameters: 'none' }
    ]
  },
  typeCheck: { pick: noop, mark: noop, plain: noop },
  clientGenerator: { pick: noopGenerator, mark: noopGenerator, plain: noopGenerator }
}]);

/**
 * Returns the outline of a template, as `text|closer`, each run of spaces written as one.
 */
const outlineOf = (template: string, registry?: ExtensionRegistry) => {
  const { text, closer } = outlineTemplate(template, new Lexer(template, registry).tokenizeTolerant().tokens, registry);
  expect(text).toHaveLength(template.length);
  return `${text.replace(/ +/g, ' ')}|${closer}`;
};

describe('outlineTemplate', () => {
  it.each([
    ['the elements closed', '<p class="a">x</p>y{ ', ' x y{ |'],
    ['the elements closing themselves', '<img src="{ a }" /><p>{ ', ' <p>{ |</p>'],
    ['the void elements without their />', '<p><img src="a"><br>{ ', '<p> { |</p>'],
    ['the elements left open in one that closes', '<div><b>x</div>{ ', ' x { |'],
    ['the elements left open in a block that closes', '@if (a) { <b>x }{ ', '@if (a) { x }{ |'],
    ['the end tags closing nothing', '</b>x{ ', ' x{ |'],
    ['the end tags of an element opened outside of the block', '<b>@if (a) { </b>{ ', '<b>@if (a) { { |}</b>'],
    ['the interpolations of the text, their casts included', '{ a( }x{ b as C }y{ {a: 1} }{ ', ' x y { |'],
    ['the calls of the templates', '@render row(a b) x{ ', ' x{ |']
  ])('blanks out %s', (_name, template, expected) => {
    expect(outlineOf(template)).toBe(expected);
  });

  it.each([
    ['the @import and the @let statements', '@import { A } from \'./a\';@let a = 1;{ ', '@import { A } from \'./a\';@let a = 1;{ |'],
    ['the element refs', '<input #field />{ ', '<input #field />{ |'],
    ['the templates and the names of their parameters', '<template row(a: A)><b>{ a }</b></template>{ ', '<template row(a: A)> </template>{ |'],
    ['the elements a structural directive applies to, whose content is a scope', '<b *role(name="a")><i>@let a = 1;</i></b>{ ', '<b *role(name="a")> @let a = 1; </b>{ |'],
    ['the elements a structural directive applies to on a condition', '<b @if (a) { *role }>@let a = 1;</b>{ ', '<b @if (a) { *role }>@let a = 1;</b>{ |'],
    ['the elements whose content is of another namespace', '<svg><g><circle #c /></g><desc><p #p>a</p></desc></svg>{ ', '<svg> <circle #c /> <desc><p #p>a</p></desc></svg>{ |'],
    ['the blocks', '@for (a of b; track a) { x } @empty { y }{ ', '@for (a of b; track a) { x } @empty { y }{ |']
  ])('keeps %s', (_name, template, expected) => {
    expect(outlineOf(template)).toBe(expected);
  });

  it.each([
    ['the elements and the blocks', '<ul class="a">@for (a of b; track a) { <li>{ ', '<ul class="a">@for (a of b; track a) { <li>{ |</li>}</ul>'],
    ['an element of a scope, whose end tag leaves the scope out', '<b><legacy:acme-a>x</acme-a>{ ', '<b> x { |</b>'],
    ['a tag whose bindings are being written', '<p><b title="{ ', '<p><b title="{ | /></p>'],
    ['the bindings of a directive', '<b @@tip(text="a") @@tap(text="{ ', '<b @@tip(text="a") @@tap(text="{ |) />'],
    ['the bindings of a structural directive', '<b *role(name="{ ', '<b *role(name="{ |) />'],
    ['a @try, with the @catch it needs', '@try { <b>{ ', '@try { <b>{ |</b>} @catch {}']
  ])('closes %s', (_name, template, expected) => {
    expect(outlineOf(template)).toBe(expected);
  });

  it.each([
    ['the branches its braces need', '@pick (a) { @few { { ', '@pick (a) { @few { { |} @rest {} @last {}}'],
    ['the ones already written left out', '@pick (a) { @rest { a } @few { { ', '@pick (a) { @rest { a } @few { { |} @last {}}'],
    ['the one being written left out', '@pick (a) { @last { @if (a) { { ', '@pick (a) { @last { @if (a) { { |}} @rest {}}'],
    ['the branches following it', '@mark (a) { <b>{ ', '@mark (a) { <b>{ |</b>} @done {}'],
    ['no branch at all', '@plain { { ', '@plain { { |}']
  ])('closes a block of an extension with %s', (_name, template, expected) => {
    expect(outlineOf(template, REGISTRY)).toBe(expected);
    // The parser takes the block closed so
    expect(() => parseTemplate(`${template}a }${expected.split('|')[1]}`, REGISTRY)).not.toThrow();
  });

  it.each<[string, (length: number) => string]>([
    ['elements left open before end tags closing nothing', length => `<b>@if (a) { ${'<i>'.repeat(length)}${'</b>'.repeat(length)}{ `],
    ['conditional bindings around structural directives', length => `<b ${'@if (a) { '.repeat(length)}${'*role() '.repeat(length)}title="{ `]
  ])('reads thousands of %s in linear time', (_name, create) => {
    const tokenize = (template: string) => ({ template, tokens: new Lexer(template).tokenizeTolerant().tokens });
    const { template, tokens } = tokenize(create(20_000));
    expect(outlineTemplate(template, tokens).text).toHaveLength(template.length);
    expect(isLinear(({ template, tokens }) => outlineTemplate(template, tokens), 2_500, length => tokenize(create(length)))).toBe(true);
  });
});

describe('writeEmptyBlock', () => {
  it('writes the branches the block needs', () => {
    const blockOf = (template: string) => writeEmptyBlock(new Lexer(template, REGISTRY).tokenizeTolerant().tokens[0], REGISTRY);

    expect(blockOf('@if (')).toBe(' {}');
    expect(blockOf('@pick (')).toBe(' { @rest {} @last {}}');
    expect(blockOf('@mark (')).toBe(' {} @done {}');
  });
});
