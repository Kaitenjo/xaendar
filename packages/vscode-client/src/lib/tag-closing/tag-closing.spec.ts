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
 * Tells what is written after the cursor once the last character of a line has been typed.
 *
 * @param text - The line, up to the cursor.
 * @param event - What differs from typing it in the editor in use.
 * @returns The snippet written, `undefined` for none.
 */
function type(text: string, event: { languageId?: string; reason?: number; change?: object; changes?: number; active?: boolean } = {}): string | undefined {
  const document = { languageId: event.languageId ?? 'xaendar-template', getText: ({ endCharacter }: { endCharacter: number }) => text.slice(0, endCharacter) };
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
    ['<!-- a --><b title=\'>\'>', 'b'],
    ['H<sub>', 'sub'],
    ['<p>it\'s<b>', 'b'],
    ['{ size<string>() }<b>', 'b']
  ])('closes the tag opened by %s, leaving the cursor inside', (text, name) => {
    expect(type(text)).toBe(`$0</${name}>`);
    expect(mocks.insertSnippet.mock.lastCall![1]).toEqual({ line: 0, character: text.length });
  });

  it.each(['<br>', '<IMG src="a">', '<my-card />', '</div>', '<p>a >', '{ size<string>', '<p title="{ a >', '<p title="a <b>', '<p @if (a >', '<p @@tip<string>', '<!-- <div>'])('writes nothing after %s', text => {
    expect(type(text)).toBeUndefined();
  });

  it('answers only a > typed in a template with one cursor, unless the setting of VS Code turns it off', () => {
    expect(type('<div', {})).toBeUndefined();
    expect(type('<div>', { languageId: 'html' })).toBeUndefined();
    expect(type('<div>', { active: false })).toBeUndefined();
    expect(type('<div>', { reason: 1 })).toBeUndefined();
    expect(type('<div>', { changes: 2 })).toBeUndefined();
    expect(type('<div>', { change: { rangeLength: 3 } })).toBeUndefined();

    mocks.autoClosingTags = false;
    expect(type('<div>')).toBeUndefined();
  });
});
