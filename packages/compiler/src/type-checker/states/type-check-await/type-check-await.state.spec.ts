import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { AwaitNode } from '../../../parser/types/nodes/await-node.type';
import { TypeCheckContext } from '../../models/context/context';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { typeCheckAwait } from './type-check-await.state';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as AwaitNode;
const processNode: ProcessNode = () => [{ text: 'child;' }];
const SHAPE = '{ (): unknown; status(): string; error(): unknown; hasValue(): boolean }';
const NARROWED_USER = ['// @ts-ignore', 'const __await0_user = root.user.hasValue() ? root.user() : undefined as never;'];

describe('typeCheckAwait', () => {
  it('checks the shape of each resource, the content where every one holds a value, then the @loading as a scope and the @error as a catch', () => {
    const template = '@await (user, store.posts) { <input #field /> } @loading { b } @error (failure) { c }';
    const lines = typeCheckAwait(parse(template), processNode, new TypeCheckContext());

    expect(lines.map(({ text }) => text)).toEqual([
      `(root.user) satisfies ${SHAPE};`,
      `(root.store.posts) satisfies ${SHAPE};`,
      '// @ts-ignore',
      'const __await0_user = root.user.hasValue() ? root.user() : undefined as never;',
      '// @ts-ignore',
      'if (root.user.hasValue() && root.store.posts.hasValue()) {',
      '  let field!: (globalThis.HTMLElementTagNameMap extends { \'input\': infer Type } ? Type : globalThis.HTMLElement);',
      '  child;',
      '}',
      '{',
      '  child;',
      '}',
      'try { }',
      'catch (failure) {',
      '  child;',
      '}'
    ]);

    // The resources are mapped onto the template, the constants and the condition are not
    const user = lines[0].mappings!.find(({ columnStart, columnEnd }) => lines[0].text.slice(columnStart, columnEnd) === 'root.user')!;
    expect(template.slice(user.original.start, user.original.end)).toBe('user');
    const shape = lines[0].mappings!.find(({ columnStart }) => lines[0].text.startsWith('satisfies', columnStart))!;
    expect(template.slice(shape.original.start, shape.original.end)).toBe('user');
    expect(lines[0].text.slice(shape.columnStart, shape.columnEnd)).toBe(`satisfies ${SHAPE}`);
    expect(lines[3].mappings).toBeUndefined();
    expect(lines[5].mappings).toBeUndefined();
    const [{ columnStart, columnEnd, original }] = lines[13].mappings!;
    expect(template.slice(original.start, original.end)).toBe('failure');
    expect(lines[13].text.slice(columnStart, columnEnd)).toBe('failure');
  });

  it('checks only the content of an @await without the blocks following it, and an @error without a name as a catch without a binding', () => {
    expect(typeCheckAwait(parse('@await (user) { a }'), processNode, new TypeCheckContext()).map(({ text }) => text))
      .toEqual([`(root.user) satisfies ${SHAPE};`, ...NARROWED_USER, '// @ts-ignore', 'if (root.user.hasValue()) {', '  child;', '}']);
    expect(typeCheckAwait(parse('@await (user) { a } @error { b }'), processNode, new TypeCheckContext()).map(({ text }) => text))
      .toEqual([`(root.user) satisfies ${SHAPE};`, ...NARROWED_USER, '// @ts-ignore', 'if (root.user.hasValue()) {', '  child;', '}', 'try { }', 'catch {', '  child;', '}']);
  });

  it('reads the error as a value of the @error, not from the component', () => {
    const contexts = new Array<TypeCheckContext>();
    const capture: ProcessNode = (_node, context) => {
      contexts.push(context);
      return [];
    };

    typeCheckAwait(parse('@await (user) { a } @error (failure) { b }'), capture, new TypeCheckContext());

    expect(contexts[0].hasUnresolvableIdentifier('failure')).toBe(false);
    expect(contexts[1].hasUnresolvableIdentifier('failure')).toBe(true);
  });

  it('checks a resource whole, between parentheses, when it is an operand', () => {
    expect(typeCheckAwait(parse('@await (ready ? user : guest) { a }'), processNode, new TypeCheckContext()).map(({ text }) => text))
      .toEqual([`(root.ready ? root.user : root.guest) satisfies ${SHAPE};`, '{', '  child;', '}']);
  });

  it('narrows the references on one line, whatever the line breaks, the comments, the keys and the optional chains between their parts', () => {
    const template = '@await ((store!) // the store\n  .user, cache?.[\'posts\'][0], user, user) { a }';
    expect(typeCheckAwait(parse(template), processNode, new TypeCheckContext()).map(({ text }) => text)).toEqual([
      `((root.store!) // the store\n  .user) satisfies ${SHAPE};`,
      `(root.cache?.['posts'][0]) satisfies ${SHAPE};`,
      `(root.user) satisfies ${SHAPE};`,
      `(root.user) satisfies ${SHAPE};`,
      ...NARROWED_USER,
      '// @ts-ignore',
      'if (root.store!.user.hasValue() && root.cache?.["posts"][0].hasValue() && root.user.hasValue() && root.user.hasValue()) {',
      '  child;',
      '}'
    ]);
  });

  it('narrows no resource TypeScript does not narrow: a call, a key read from a value', () => {
    expect(typeCheckAwait(parse('@await (load(), cache[key]) { a }'), processNode, new TypeCheckContext()).map(({ text }) => text))
      .toEqual([`(root.load()) satisfies ${SHAPE};`, `(root.cache[root.key]) satisfies ${SHAPE};`, '{', '  child;', '}']);
  });

  it('reads a resource listed by its name through the constant of its value in the content, not in the @loading nor the @error', () => {
    const contexts = new Array<TypeCheckContext>();
    const capture: ProcessNode = (_node, context) => {
      contexts.push(context);
      return [];
    };

    typeCheckAwait(parse('@await (user, store.posts) { a } @loading { b } @error { c }'), capture, new TypeCheckContext());

    expect(contexts.map(context => context.getNarrowedSignal('user'))).toEqual(['__await0_user', undefined, undefined]);
    expect(contexts[0].getNarrowedSignal('posts')).toBeUndefined();
  });
});
