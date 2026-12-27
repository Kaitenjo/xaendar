import { describe, expect, it, vi } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser';
import { DeclaredNames } from '../../models/declared-names/declared-names.model';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ElementNode } from '../../types/nodes/element-node.type';
import { assertUniqueAttributes, assertUniqueInBranches, readAttributeName } from './unique-attributes.utils';

/**
 * Parses the element of a template.
 */
const elementOf = (template: string) => (new Parser(template, new Lexer(template).tokenize()).parse() as ElementNode[])[0];

/**
 * Counts `x` and `attr.x` as the same attribute.
 */
const attributeKey = ({ name, attribute }: AttributeNode) => attribute ?? name;

describe('assertUniqueAttributes', () => {
  it('counts the attributes by their key, the branches of a conditional binding apart from each other', () => {
    const { attributes, conditionalBindings } = elementOf('<my-el title="a" @if (cond()) { attr.id="b" } @else { id="c" }></my-el>');
    expect(() => assertUniqueAttributes(attributes, conditionalBindings, attributeKey, key => `"${key}" twice`)).not.toThrow();

    const duplicated = elementOf('<my-el title="a" @if (cond()) { attr.title="b" }></my-el>');
    expect(() => assertUniqueAttributes(duplicated.attributes, duplicated.conditionalBindings, attributeKey, key => `"${key}" twice`)).toThrow('"title" twice');
  });

  it.each([
    ['of the element', '<my-el lang="a" @if (c()) { x="1" } @else { LANG="b" }></my-el>', 'lang then LANG'],
    ['of the same branch, after one of a sibling branch', '<my-el @if (a()) { lang="a" } @else { LANG="b" Lang="c" }></my-el>', 'LANG then Lang'],
    ['of an earlier conditional binding', '<my-el @if (a()) { lang="a" } @else { LANG="b" } @if (b()) { Lang="c" }></my-el>', 'LANG then Lang']
  ])('gives the attribute bound again with the one it binds the same as, %s', (_description, template, message) => {
    const { attributes, conditionalBindings } = elementOf(template);
    const lowerCaseKey = ({ name }: AttributeNode) => name.toLowerCase();

    expect(() => assertUniqueAttributes(attributes, conditionalBindings, lowerCaseKey, (_key, attribute, previous) => `${previous.name} then ${attribute.name}`)).toThrow(message);
  });
});

describe('readAttributeName', () => {
  it('writes the ASCII letters of a name in lower case and the other ones as written, as the parser of the browser does', () => {
    expect(readAttributeName('aria-Label')).toBe('aria-label');
    expect(readAttributeName('data-ÉTÉ')).toBe('data-ÉtÉ');
    expect(readAttributeName('\u212A')).toBe('\u212A');
  });
});

describe('assertUniqueInBranches', () => {
  it('adds the names of the branches to the ones declared, once every branch is checked', () => {
    const { conditionalBindings } = elementOf('<div @if (cond()) { id="a" } @else { title="b" }></div>');
    const declared = new DeclaredNames();
    declared.add('lang');
    const before = new Array<string[]>();
    assertUniqueInBranches(conditionalBindings, declared, branch => {
      before.push(['lang', 'id', 'title'].filter(name => declared.has(name)));
      declared.add(branch.attributes[0].name);
    });
    expect(before).toEqual([['lang'], ['lang']]);
    expect(declared.takeBack(0)).toEqual(['lang', 'id', 'title']);
  });

  it.each([
    ['conditional bindings', (count: number) => Array.from({ length: count }, (_, i) => `@if (a) { b${i}="c" }`).join(' ')],
    ['attributes, then cases', (count: number) => `${Array.from({ length: count }, (_, i) => `b${i}="c"`).join(' ')} @switch (a) {${Array.from({ length: count }, (_, i) => `@case (${i}) { }`).join(' ')}}`]
  ])('looks at each name a fixed number of times on an element with many %s', (_description, write) => {
    const lookups = (count: number) => {
      const { attributes, conditionalBindings } = elementOf(`<p ${write(count)} />`);
      const spies = [vi.spyOn(Set.prototype, 'has'), vi.spyOn(Set.prototype, 'add')];
      assertUniqueAttributes(attributes, conditionalBindings, attributeKey, key => key);
      const calls = spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
      spies.forEach(spy => spy.mockRestore());
      return calls;
    };

    expect(lookups(400)).toBeLessThanOrEqual(lookups(100) * 4 + 10);
  });
});
