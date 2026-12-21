import { describe, expect, it } from 'vitest';
import { getKeywordContext } from './keyword-context.utils';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';

/**
 * Returns the keyword context at the end of a template, as `keywords@start-end`.
 */
const contextOf = (template: string) => {
  const context = getKeywordContext(template, template.length);
  return context && `${context.keywords.join(',')}@${context.span.start}-${context.span.end}`;
};

/**
 * Returns the keyword context at the `|` marking the offset of a template, as `keywords@start-end`.
 */
const contextAt = (template: string) => {
  const context = getKeywordContext(template.replace('|', ''), template.indexOf('|'));
  return context && `${context.keywords.join(',')}@${context.span.start}-${context.span.end}`;
};

describe('getKeywordContext', () => {
  it.each([
    ['nothing written yet', '<p>a</p>\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let@9-10'],
    ['a partial keyword', '<p>a</p>\n@fo', 'if,for,switch,hydrate,client,try,defer,await,render,let@9-12'],
    ['a block nested in another one', '@for (item of items) {\n  @', 'if,for,switch,hydrate,client,try,defer,await,render,let@25-26'],
    ['a block after a @for block, or its @empty', '@for (item of items) {\n}\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let,empty@25-26'],
    ['a block in a @case block', '@switch (a) {\n  @case (1) {\n    @', 'if,for,switch,hydrate,client,try,defer,await,render,let@32-33'],
    ['a block in a @else block', '@if (a) {\n} @else {\n  @', 'if,for,switch,hydrate,client,try,defer,await,render,let@22-23'],
    ['a block after a @else block', '@if (a) {\n} @else {\n}\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let@22-23'],
    ['a block after a text', 'text\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let@5-6']
  ])('proposes the blocks of the template content: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['right after the block', '@if (a) {\n}\n@el', 'if,for,switch,hydrate,client,try,defer,await,render,let,else,else if@12-15'],
    ['on the same line', '@if (a) {\n} @', 'if,for,switch,hydrate,client,try,defer,await,render,let,else,else if@12-13'],
    ['after a @else if block', '@if (a) {\n} @else if (b) {\n}\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let,else,else if@29-30']
  ])('proposes @else and @else if after a @if block: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written yet', '@switch (a) {\n  @', 'case,default@16-17'],
    ['after a @case block', '@switch (a) {\n  @case (1) {\n  }\n  @', 'case,default@34-35'],
    ['a block nested in a @case one before the offset', '@switch (a) {\n  @case (1) {\n    @if (b) {\n    }\n  }\n  @', 'case,default@54-55']
  ])('proposes only @case and @default in a @switch block: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['before the offset', '@switch (a) {\n  @default {\n  }\n  @|\n}', 'case@33-34'],
    ['after the offset', '@switch (a) {\n  @|\n  @default {\n  }\n}', 'case@16-17'],
    ['after the offset, the keyword being written ignored', '@switch (a) {\n  @de|\n  @default {\n  }\n}', 'case@16-19']
  ])('proposes only @case in a @switch block declaring its @default %s', (_name, template, expected) => {
    expect(contextAt(template)).toBe(expected);
  });

  it.each([
    ['in a nested @switch', '@switch (a) {\n  @case (1) {\n    @switch (b) {\n      @|\n    }\n  }\n  @default {\n  }\n}'],
    ['holding a nested @switch declaring one', '@switch (a) {\n  @|\n  @case (1) {\n    @switch (b) {\n      @default {\n      }\n    }\n  }\n}'],
    ['in a template that cannot be lexed after the offset', '@switch (a) {\n  @|\n  <b (click="x"></b>\n  @default {\n  }\n}']
  ])('proposes @default in a @switch block declaring none: %s', (_name, template) => {
    expect(contextAt(template)).toMatch(/^case,default@/);
  });

  it.each([
    ['right after the block', '@client {\n}\n@pl', 'if,for,switch,hydrate,client,try,defer,await,render,let,placeholder@12-15'],
    ['on the same line', '@client {\n} @', 'if,for,switch,hydrate,client,try,defer,await,render,let,placeholder@12-13']
  ])('proposes @placeholder after a @client block, as the one of a @client: %s', (_case, source, expected) => {
    const context = getKeywordContext(source, source.length)!;

    expect(`${context.keywords.join(',')}@${context.span.start}-${context.span.end}`).toBe(expected);
    expect(context.clientPlaceholder).toBe(true);
  });

  it.each([
    ['right after the block', '@try {\n}\n@ca', 'catch@9-12'],
    ['on the same line', '@try {\n} @', 'catch@9-10'],
    ['after a block nested in it', '@try {\n  @if (a) {\n  }\n}\n@', 'catch@25-26']
  ])('proposes only @catch after a @try block, which needs one: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['right after the block', '@defer (idle) {\n}\n@', 'placeholder,loading,error'],
    ['after its @placeholder', '@defer (idle) {\n} @placeholder {\n}\n@', 'loading,error'],
    ['after its @error with a name and its @loading', '@defer (idle) {\n} @error (failure) {\n} @loading {\n} @', 'placeholder'],
    ['after all of them', '@defer (idle) {\n} @loading {\n} @placeholder {\n} @error {\n} @', ''],
    ['after a @defer without triggers', '@defer {\n}\n@', 'placeholder,loading,error'],
    ['none after a text following the block', '@defer (idle) {\n} text\n@', ''],
    ['after the times of its @placeholder and of its @loading', '@defer {\n} @placeholder (minimum 1s) {\n} @loading (after 100ms, minimum 1s) {\n} @', 'error']
  ])('proposes the blocks following a @defer not written yet: %s', (_name, template, expected) => {
    const context = getKeywordContext(template, template.length)!;

    expect(context.keywords.slice(10).join(',')).toBe(expected);
    expect(context.clientPlaceholder).toBeUndefined();
  });

  it.each([
    ['right after the block', '@await (user) {\n}\n@', 'loading,error'],
    ['after its @loading', '@await (user, posts) {\n} @loading {\n} @', 'error'],
    ['after its @error with a name', '@await (user) {\n} @error (failure) {\n}\n@', 'loading'],
    ['after both of them', '@await (user) {\n} @error {\n} @loading {\n} @', ''],
    ['none after a text following the block', '@await (user) {\n} text\n@', ''],
    ['none after a @placeholder, which follows no @await', '@await (user) {\n} @placeholder {\n} @', '']
  ])('proposes the blocks following an @await not written yet: %s', (_name, template, expected) => {
    expect(getKeywordContext(template, template.length)!.keywords.slice(10).join(',')).toBe(expected);
  });

  it.each([
    ['the @placeholder of a @client', '@client {\n} @placeholder {\n} @'],
    ['a @placeholder alone', '<p></p>@placeholder {\n} @'],
    ['the start of the content of a @loading', '@defer (idle) {\n} @loading {\n  @'],
    ['the start of the content of an @await', '@await (user) {\n  @']
  ])('proposes no block of a @defer after %s', (_name, template) => {
    expect(getKeywordContext(template, template.length)!.keywords).toEqual(['if', 'for', 'switch', 'hydrate', 'client', 'try', 'defer', 'await', 'render', 'let']);
  });

  it('proposes the blocks of the template content after a @catch block', () => {
    expect(contextOf('@try {\n} @catch (error) {\n}\n@')).toBe('if,for,switch,hydrate,client,try,defer,await,render,let@28-29');
  });

  it.each([
    ['nothing written yet', '@', 'if,for,switch,hydrate,client,try,defer,await,render,let,import@0-1'],
    ['after blank lines only', '\n\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let,import@2-3'],
    ['after other @import statements', '@import { A } from \'./a\';\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let,import@26-27'],
    ['after the ; of a statement on a line of its own', '@import { A } from \'./a\'\n;\n@', 'if,for,switch,hydrate,client,try,defer,await,render,let,import@27-28']
  ])('proposes @import before anything else: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it('proposes no @import after a no-break space, which is content', () => {
    expect(contextOf('@import { A } from \'./a\';\n\u00A0\n@')).toBe('if,for,switch,hydrate,client,try,defer,await,render,let@28-29');
  });

  it('proposes @import after the byte order mark a template starts with', () => {
    expect(contextOf('\uFEFF@')).toBe('if,for,switch,hydrate,client,try,defer,await,render,let,import@1-2');
  });

  it.each([
    ['the bindings of a tag', '<b @', 'if,switch@3-4'],
    ['a conditional binding after a @if one', '<b @if (a) { title="x" } @', 'if,switch,else,else if@25-26'],
    ['the bindings of a directive', '<b @@tooltip(text="a" @', 'if,switch@22-23']
  ])('proposes the conditional bindings among %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['the @default never; of a tag declaring no @switch', '<div @default never; } @', 'if,switch@23-24'],
    ['the same after a conditional binding that is closed', '<div @if (a) { title="x" } @default never; } @', 'if,switch@45-46']
  ])('proposes the conditional bindings after a } closing no block: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['plain text', '<p>a</p>'],
    ['the @@ of a directive', '<b @@'],
    ['an interpolation', '{ @'],
    ['a template that cannot be lexed', '<b (click="@']
  ])('finds no keyword in %s', (_name, template) => {
    expect(contextOf(template)).toBeUndefined();
  });
});

describe('getKeywordContext with extensions', () => {
  const registry = createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'mine', parameters: 'none' }, { keyword: 'bind', parameters: 'none' }] },
    typeCheck: { mine: () => [], bind: () => [] },
    clientGenerator: { mine: async () => undefined, bind: async () => undefined },
    editor: { keywords: [{ keyword: 'bind', context: 'binding' }] }
  }]);

  it('proposes the keywords of the blocks an extension declares in the content, and the ones it gives for the bindings of a tag', () => {
    const content = getKeywordContext('<p></p>\n@', 9, registry);
    const binding = getKeywordContext('<p @', 4, registry);

    expect(content?.extensions).toEqual([{ extension: 'x', keyword: 'mine', context: 'content' }]);
    expect(binding?.extensions).toEqual([{ extension: 'x', keyword: 'bind', context: 'binding' }]);
  });

  it('proposes none for an extension without keywords, nor without extensions', () => {
    expect(getKeywordContext('<p></p>\n@', 9, createRegistry([{ name: 'y', apiVersion: 1 }]))).toEqual({ keywords: expect.any(Array), span: { start: 8, end: 9 } });
    expect(getKeywordContext('<p></p>\n@', 9)?.extensions).toBeUndefined();
  });
});

describe('getKeywordContext in a block of an extension holding only its branches', () => {
  const noop = () => [];
  const registry = createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: {
      blocks: [
        { keyword: 'pick', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'few' }, { keyword: 'rest', required: true }] },
        { keyword: 'choose', body: 'branches', branches: [{ keyword: 'rest', required: true }] },
        { keyword: 'alone', body: 'branches', branches: [{ keyword: 'final', kind: 'closing' }] },
        { keyword: 'tail', branches: [{ keyword: 'end' }] }
      ]
    },
    typeCheck: { pick: noop, choose: noop, alone: noop, tail: noop },
    clientGenerator: { pick: async () => undefined, choose: async () => undefined, alone: async () => undefined, tail: async () => undefined },
    editor: { keywords: [{ keyword: 'few', context: { inside: 'pick' }, detail: 'A few' }] }
  }]);
  const keywordsOf = (template: string) => {
    const context = getKeywordContext(template, template.length, registry);
    return context && { keywords: context.keywords, extensions: context.extensions?.map(({ keyword }) => keyword) };
  };

  it('proposes the branches the block declares, the case of the compiler among them, and no other keyword', () => {
    expect(keywordsOf('@pick (n) {\n  @')).toEqual({ keywords: ['case'], extensions: ['few', 'rest'] });
    expect(keywordsOf('@choose (n) {\n  @')).toEqual({ keywords: [], extensions: ['rest'] });
    expect(keywordsOf('<p>@pick (n) { @case (1) { x } @')).toEqual({ keywords: ['case'], extensions: ['few', 'rest'] });
  });

  it('does not propose the branches written, but for the ones that repeat, nor the ones written inside another branch', () => {
    expect(keywordsOf('@pick (n) { @few { } @case (1) { @if (a) { } } @')).toEqual({ keywords: ['case'], extensions: ['rest'] });
    expect(keywordsOf('@pick (n) { @few { @rest { } } @')).toEqual({ keywords: ['case'], extensions: ['rest'] });
    expect(keywordsOf('@choose (n) { @rest { } @')).toBeUndefined();
    // A branch keeps its own kind, which is the one written
    expect(keywordsOf('@alone (n) { @')).toEqual({ keywords: [], extensions: ['final'] });
    expect(keywordsOf('@alone (n) { @final { } @')).toBeUndefined();
  });

  it('proposes the keywords of the content in the content of a branch, and after a block the extension declares', () => {
    expect(getKeywordContext('@pick (n) { @rest { @', 21, registry)?.keywords).toContain('if');
    expect(getKeywordContext('@pick (n) { @few { x } @', 24, registry)?.extensions?.map(({ keyword }) => keyword)).toEqual(['rest']);
    expect(getKeywordContext('@tail (n) { } @', 15, registry)?.extensions?.map(({ keyword }) => keyword)).toEqual(['pick', 'choose', 'alone', 'tail', 'end']);
    expect(getKeywordContext('@pick (n) { @rest { } }\n@', 25, registry)?.extensions?.map(({ keyword }) => keyword)).toEqual(['pick', 'choose', 'alone', 'tail']);
  });

  it('proposes nothing in a block of a registry holding no extension', () => {
    expect(getKeywordContext('@pick (n) { @', 13)).toBeUndefined();
  });
});

