import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocumentChangeEvent } from 'vscode';
import { registerTagClosing } from './tag-closing';

const mocks = vi.hoisted(() => ({
  onDidChangeTextDocument: vi.fn(),
  insertSnippet: vi.fn(),
  autoClosingTags: true,
  window: { activeTextEditor: undefined as unknown }
}));

vi.mock('vscode', () => ({
  Range: class { constructor(public startLine: number, public startCharacter: number, public endLine: number, public endCharacter: number) {} },
  SnippetString: class {
    public value = '';
    public appendTabstop(n: number): this { this.value += `$${n}`; return this; }
    public appendText(text: string): this { this.value += text; return this; }
  },
  window: mocks.window,
  workspace: {
    onDidChangeTextDocument: mocks.onDidChangeTextDocument,
    getConfiguration: (section: string) => ({ get: (name: string) => section === 'html' && name === 'autoClosingTags' && mocks.autoClosingTags })
  }
}));

/**
 * Tells what is written at the cursor once the last character of a line has been typed.
 *
 * @param text - The line, up to the cursor.
 * @param event - What differs from typing it in the editor in use.
 * @returns The snippet written, `undefined` for none.
 */
function type(text: string, event: { languageId?: string; reason?: number; change?: object; changes?: number; active?: boolean; after?: string } = {}): string | undefined {
  const document = { languageId: event.languageId ?? 'xaendar-template', getText: ({ endCharacter }: { endCharacter: number }) => text.slice(0, endCharacter), lineAt: () => ({ text: `${text}${event.after ?? ''}` }) };
  mocks.window.activeTextEditor = event.active === false ? undefined : { document, insertSnippet: mocks.insertSnippet };

  const start = { translate: (line: number, character: number) => ({ line, character: text.length - 1 + character }) };
  const change = { range: { start }, rangeLength: 0, text: text.at(-1), ...event.change };
  registerTagClosing();
  mocks.onDidChangeTextDocument.mock.lastCall![0]({ document, contentChanges: Array(event.changes ?? 1).fill(change), reason: event.reason } as unknown as TextDocumentChangeEvent);
  return mocks.insertSnippet.mock.lastCall?.[0].value;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.autoClosingTags = true;
});

describe('registerTagClosing', () => {
  it.each([
    ['<div>', 'div'],
    ['<p>a</p><my-card>', 'my-card'],
    ['<my-list(Item) items="{ a > b }" (click)="save(\'>\')">', 'my-list'],
    ['<p @if (size(a) > 1) { hidden }>', 'p'],
    ['<p @@tip<string>(text="a") *drag>', 'p'],
    ['<p @@tip<Map<string, number>>()>', 'p'],
    ['<my-card class.[&>p]:mt-4="{ on() }" class.[&:not([open]>a)]:hidden="{ on() }">', 'my-card'],
    ['<p class.[a b>', 'p'],
    ['<!-- a --><b title=\'>\'>', 'b'],
    ['H<sub>', 'sub'],
    ['<p>it\'s<b>', 'b'],
    ['{ size<string>() }<b>', 'b'],
    ['{ size(\n<b>', 'b'],
    ['@if (a) { <i>a</i>b<b>', 'b'],
    ['<p )>', 'p'],
    ['<p class.[a[b c>', 'p']
  ])('closes the tag opened by %s, leaving the cursor inside', (text, name) => {
    expect(type(text)).toBe(`$0</${name}>`);
    expect(mocks.insertSnippet.mock.lastCall![1]).toEqual({ line: 0, character: text.length });
  });

  it.each(['<br>', '<IMG src="a">', '<my-card />', '</div>', '<p>a >', '{ size<string>', '<p title="{ a >', '<p title="a <b>', '<p @if (a >', '<p @@tip<string>', '<p class.[&>', '<p class.[&[open]>', '<!-- <div>'])('writes nothing after %s', text => {
    expect(type(text)).toBeUndefined();
  });

  it.each([
    ['<div></', 'div'],
    ['<ul><li>a</li><li>b</', 'li'],
    ['<ul><li>a</li></', 'ul'],
    ['<p>a<br><img src="b" /><my-icon /></', 'p'],
    ['<my-list(Item) items="{ a > b }"><!-- <b> --></', 'my-list'],
    ['<legacy:acme-card><b>a</b></', 'legacy:acme-card'],
    ['<p><legacy:acme-card>a</acme-card></', 'p'],
    ['<p>a</b></', 'p'],
    ['<p title="</p>">a</', 'p'],
    ['<p><my-icon class.[&>path]:fill="{ on() }" /></', 'p'],
    ['<p>a <!-- b --></', 'p'],
    ['@if (a < b) { <b>a</', 'b'],
    ['<p title="a" <b>a</', 'b'],
    ['<p><b><i></b></i></', 'p'],
    ['<b><legacy:b></b></', 'b']
  ])('completes the closing tag of %s with the innermost element left open, leaving the cursor after it', (text, name) => {
    expect(type(text)).toBe(`${name}>$0`);
    expect(mocks.insertSnippet.mock.lastCall![1]).toEqual({ line: 0, character: text.length });
    expect(type(text, { after: '></i>' })).toBe(`${name}$0`);
    expect(type(text, { after: 'a <i>b</i>' })).toBe(`${name}>$0`);
  });

  it('completes nothing when the / makes a closing tag of an opening one', () => {
    expect(type('<ul><li>a</', { after: 'li></ul>' })).toBeUndefined();
    expect(type('<p><legacy:acme-card>a</', { after: 'legacy:acme-card >' })).toBeUndefined();
  });

  it.each(['/', 'a/', '<br/', '<p>a</p></', '<br></', '</', '<p title="</', '<p title="--></', '<p>a<b</', '<p @if (a </', '<p class.[&>a </', '<p><!-- <b></'])('completes nothing after %s', text => {
    expect(type(text)).toBeUndefined();
  });

  it.each([
    ['type arguments left open', '<a ', 'x<b<c>', '>', undefined],
    ['brackets holding a >', '<a ', 'x<b [>', ' <i>', '$0</i>'],
    ['tags left open', '', '<a', '>', undefined],
    ['parentheses left open', '<a ', '(b', '>', undefined],
    ['end tags closing nothing', '<a>'.repeat(20_000), '</b>', '</', 'a>$0']
  ])('reads thousands of %s in linear time', (_name, start, repeated, typed, snippet) => {
    const text = `${start}${repeated.repeat(20_000)}${typed}`;
    const before = process.cpuUsage();
    expect(type(text)).toBe(snippet);
    expect(process.cpuUsage(before).user / 1000).toBeLessThan(300);
  });

  it('answers only a > or a / typed in a template with one cursor, unless the setting of VS Code turns it off', () => {
    expect(type('<div></', { changes: 2 })).toBeUndefined();
    expect(type('<div', {})).toBeUndefined();
    expect(type('<div>', { languageId: 'html' })).toBeUndefined();
    expect(type('<div>', { active: false })).toBeUndefined();
    expect(type('<div>', { reason: 1 })).toBeUndefined();
    expect(type('<div>', { changes: 2 })).toBeUndefined();
    expect(type('<div>', { change: { rangeLength: 3 } })).toBeUndefined();

    mocks.autoClosingTags = false;
    expect(type('<div>')).toBeUndefined();
    expect(type('<div></')).toBeUndefined();
  });
});
