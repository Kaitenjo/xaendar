import { describe, expect, it } from 'vitest';
import { endOfFile, LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { lexText } from './lex-text.state';

const context: LexerTransitionFunctionContext = { history: [], tokens: [] };

describe('lexText', () => {
  it('emits accumulated text and transitions to TAG_OPEN_NAME before an opening tag', () => {
    const cursor = new LexerCursor('hello<div>');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TAG_OPEN_NAME,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
    });
  });

  it('transitions to TAG_CLOSE before a closing tag', () => {
    const cursor = new LexerCursor('hello</div>');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TAG_CLOSE,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
    });
  });

  it('transitions to TAG_OPEN_NAME before a < ending the input, which that state reports: the < is not dropped', () => {
    expect(lexText(new LexerCursor('hello <'), context)).toEqual({
      state: LexerState.TAG_OPEN_NAME,
      tokens: [{ type: TokenType.TEXT, parts: ['hello '] }]
    });
    expect(lexText(new LexerCursor('<'), context)).toEqual({ state: LexerState.TAG_OPEN_NAME });
  });

  it('transitions to INTERPOLATION and pushes state before {', () => {
    const cursor = new LexerCursor('hello{value}');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.INTERPOLATION,
      pushState: true,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
    });
  });

  it('transitions to FLOW_CONTROL before @', () => {
    const cursor = new LexerCursor('hello@if');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.FLOW_CONTROL,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
    });
  });

  it('emits BLOCK_CLOSE and pops state when } closes a flow-control block', () => {
    const cursor = new LexerCursor('hello}');
    const blockContext: LexerTransitionFunctionContext = { history: [LexerState.FLOW_CONTROL_BLOCK], tokens: [] };
    expect(lexText(cursor, blockContext)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'], span: { start: 0, end: 5 } }, { type: TokenType.BLOCK_CLOSE, span: { start: 5, end: 6 } }],
      popState: true
    });
  });

  it('gives the text and the } closing a block each its own span, the comments and the spaces around the text in its own', () => {
    const input = '<!-- a --> hello <!-- b --> }';
    const cursor = new LexerCursor(input);
    const blockContext: LexerTransitionFunctionContext = { history: [LexerState.FLOW_CONTROL_BLOCK], tokens: [] };
    const { tokens } = lexText(cursor, blockContext);

    expect(tokens).toEqual([
      { type: TokenType.TEXT, parts: [' hello  '], span: { start: 0, end: 28 } },
      { type: TokenType.BLOCK_CLOSE, span: { start: 28, end: 29 } }
    ]);
    expect(input.slice(28, 29)).toBe('}');
  });

  it('emits only BLOCK_CLOSE when no text precedes the closing }', () => {
    const cursor = new LexerCursor('  }');
    const blockContext: LexerTransitionFunctionContext = { history: [LexerState.FLOW_CONTROL_BLOCK], tokens: [] };
    expect(lexText(cursor, blockContext)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.BLOCK_CLOSE, span: { start: 2, end: 3 } }],
      popState: true
    });
  });

  it('treats } as literal text when not closing a flow-control block', () => {
    const cursor = new LexerCursor('hel}lo<div>');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TAG_OPEN_NAME,
      tokens: [{ type: TokenType.TEXT, parts: ['hel}lo'] }]
    });
  });

  it('keeps line breaks, reading CR LF and a lone CR as LF', () => {
    const cursor = new LexerCursor('he\nl\r\nl\ro<div>');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TAG_OPEN_NAME,
      tokens: [{ type: TokenType.TEXT, parts: ['he\nl\nl\no'] }]
    });
  });

  it('keeps a CR ending the input as LF', () => {
    const cursor = new LexerCursor('hello\r');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.TEXT, parts: ['hello\n'] }]
    });
  });

  it('emits no TEXT token when a structural boundary is the very first character', () => {
    const cursor = new LexerCursor('<div>');
    expect(lexText(cursor, context)).toEqual({ state: LexerState.TAG_OPEN_NAME });
  });

  it('emits the accumulated text when the input ends mid-text (EOF)', () => {
    const cursor = new LexerCursor('hello');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
    });
  });

  it('rethrows the EOF error when no text has been accumulated', () => {
    const cursor = new LexerCursor('');
    expect(() => lexText(cursor, context)).toThrow();
  });

  it('rethrows a non-EOF error encountered while reading', () => {
    const boom = new Error('boom');
    const fakeCursor = {
      currentChar: { index: -1 },
      peek: () => { throw boom; }
    } as unknown as LexerCursor;

    expect(() => lexText(fakeCursor, context)).toThrow(boom);
  });

  describe('the content of an element the parser of HTML does not parse', () => {
    const token = (type: TokenType, ...parts: string[]) => ({ type, parts, span: { start: 0, end: 1 } }) as Token;
    const after = (name: string): LexerTransitionFunctionContext => ({
      history: [],
      tokens: [token(TokenType.TAG_OPEN_NAME, name), token(TokenType.ATTRIBUTE, 'title'), token(TokenType.TAG_OPEN_END)]
    });

    const lex = (content: string, name: string) => {
      const cursor = new LexerCursor(content);
      return { result: lexText(cursor, after(name)), index: cursor.currentChar.index };
    };

    it.each([
      ['a stylesheet', 'style', '@media (max-width: 1px) { a { color: red } }', '</style>'],
      ['a script', 'script', 'if (a < b) { run(`${a}`) } // @x <!-- {', '</script>'],
      ['a script holding tags', 'script', 'a = "<p></p><style></style>"', '</script>'],
      ['an element named in upper case', 'STYLE', '@x {', '</style>'],
      ['an end tag in upper case', 'style', '@x {', '</STYLE>'],
      ['an end tag followed by a space', 'script', '@x {', '</script >'],
      ['an end tag followed by a line break', 'script', '@x {', '</script\n>'],
      ['an end tag followed by a /', 'script', '@x {', '</script/>'],
      ['a name only starting like the one of the element', 'style', 'a </styles> { </stylex', '</style>']
    ])('reads %s as it is written, up to the end tag', (_description, name, content, endTag) => {
      expect(lex(`${content}${endTag}<p>`, name)).toEqual({
        result: { state: LexerState.TAG_CLOSE, tokens: [{ type: TokenType.TEXT, parts: [content] }] },
        index: content.length - 1
      });
    });

    it.each([
      ['empty', ''],
      ['blank', ' \n\t']
    ])('emits no token for an %s content', (_description, content) => {
      expect(lex(`${content}</style>`, 'style')).toEqual({ result: { state: LexerState.TAG_CLOSE, tokens: undefined }, index: content.length - 1 });
    });

    it.each([
      ['an element never closed', 'script', 'a { <p>'],
      ['an end tag cut before its end', 'script', 'a {</script'],
      ['the end tag of another element', 'script', 'a {</style>'],
      ['a <plaintext>, which nothing closes', 'plaintext', 'a @b { </plaintext> <p>'],
      ['a <PLAINTEXT>', 'PLAINTEXT', 'a {</PLAINTEXT>']
    ])('reads up to the end of the input for %s', (_description, name, content) => {
      expect(lex(content, name)).toEqual({
        result: { state: LexerState.TEXT, tokens: [{ type: TokenType.TEXT, parts: [content] }] },
        index: content.length - 1
      });
    });

    it('emits no token for a blank content ending the input, then throws the end of the input', () => {
      const cursor = new LexerCursor('  ');
      expect(lexText(cursor, after('script'))).toEqual({ state: LexerState.TEXT, tokens: undefined });
      expect(() => lexText(cursor, after('script'))).toThrow(expect.objectContaining({ cause: endOfFile }));
    });

    it('throws the end of the input when nothing follows the opening tag', () => {
      expect(() => lexText(new LexerCursor(''), after('style'))).toThrow(expect.objectContaining({ cause: endOfFile }));
    });

    it('looks for each end tag from where its content starts', () => {
      expect(lex('a{}</style>', 'style').result.tokens).toEqual([{ type: TokenType.TEXT, parts: ['a{}'] }]);
      expect(lex('b{}</style>a{}</style>', 'style').result.tokens).toEqual([{ type: TokenType.TEXT, parts: ['b{}'] }]);
    });

    it.each([
      ['another element', [token(TokenType.TAG_OPEN_NAME, 'styles'), token(TokenType.TAG_OPEN_END)]],
      ['a self-closed <style />', [token(TokenType.TAG_OPEN_NAME, 'style'), token(TokenType.TAG_SELF_CLOSE)]],
      ['what follows the end tag', [token(TokenType.TAG_OPEN_NAME, 'style'), token(TokenType.TAG_OPEN_END), token(TokenType.TAG_CLOSE_NAME, 'style')]],
      ['an element opened after it', [token(TokenType.TAG_OPEN_NAME, 'style'), token(TokenType.TAG_SELF_CLOSE), token(TokenType.TAG_OPEN_NAME, 'p'), token(TokenType.TAG_OPEN_END)]]
    ])('reads the content of %s as a content of the template', (_description, tokens) => {
      expect(lexText(new LexerCursor('a @if'), { history: [], tokens })).toEqual({ state: LexerState.FLOW_CONTROL, tokens: [{ type: TokenType.TEXT, parts: ['a '] }] });
    });
  });

  describe('whitespace between inline nodes', () => {
    // The > of an opening tag always follows the name of its tag
    const after = (type: TokenType): LexerTransitionFunctionContext => ({
      history: [],
      tokens: [{ type: TokenType.TAG_OPEN_NAME, parts: ['p'], span: { start: 0, end: 2 } }, { type, parts: [], span: { start: 2, end: 3 } } as never]
    });

    it.each([
      ['two interpolations', TokenType.INTERPOLATION_EXPRESSION, ' {b}'],
      ['an interpolation closed by a cast and an interpolation', TokenType.CAST, ' {b}'],
      ['an interpolation and an element', TokenType.INTERPOLATION_EXPRESSION, ' <b>'],
      ['a closed element and an interpolation', TokenType.TAG_CLOSE_NAME, ' {b}'],
      ['a self-closed element and an element', TokenType.TAG_SELF_CLOSE, '\t<b>']
    ])('keeps the whitespace separating %s on the same line', (_name, previous, input) => {
      expect(lexInput(input, after(previous)).tokens).toEqual([{ type: TokenType.TEXT, parts: [input[0]] }]);
    });

    it.each([
      ['it holds a line break', TokenType.INTERPOLATION_EXPRESSION, ' \n {b}'],
      ['it follows the start of an element', TokenType.TAG_OPEN_END, ' {b}'],
      ['it follows a block', TokenType.BLOCK_CLOSE, ' <b>'],
      ['it precedes a closing tag', TokenType.INTERPOLATION_EXPRESSION, ' </p>'],
      ['it precedes a flow-control keyword', TokenType.INTERPOLATION_EXPRESSION, ' @if']
    ])('drops the whitespace when %s', (_name, previous, input) => {
      expect(lexInput(input, after(previous)).tokens).toBeUndefined();
    });

    it('drops the whitespace at the start of the template', () => {
      expect(lexInput(' {b}', context).tokens).toBeUndefined();
    });
  });

  describe('characters only JavaScript reads as whitespace', () => {
    it.each([
      ['a no-break space', '\u00A0'],
      ['an ideographic space', '\u3000'],
      ['a zero width no-break space', '\uFEFF'],
      ['a vertical tab', '\v']
    ])('keeps a text made of %s, which the browser renders', (_name, text) => {
      const after: LexerTransitionFunctionContext = { history: [], tokens: [{ type: TokenType.TAG_OPEN_NAME, parts: ['td'], span: { start: 0, end: 3 } }, { type: TokenType.TAG_OPEN_END, parts: [], span: { start: 3, end: 4 } }] };
      expect(lexInput(`${text}</td>`, after).tokens).toEqual([{ type: TokenType.TEXT, parts: [text] }]);
    });

    it('keeps a no-break space written on a line of its own, with the line breaks around it', () => {
      expect(lexInput('\n  \u00A0\n<p>', context).tokens).toEqual([{ type: TokenType.TEXT, parts: ['\n  \u00A0\n'] }]);
    });

    it('keeps a text made of a no-break space before the } closing a block', () => {
      const blockContext: LexerTransitionFunctionContext = { history: [LexerState.FLOW_CONTROL_BLOCK], tokens: [] };
      expect(lexInput('\u00A0}', blockContext).tokens).toEqual([{ type: TokenType.TEXT, parts: ['\u00A0'], span: { start: 0, end: 1 } }, { type: TokenType.BLOCK_CLOSE, span: { start: 1, end: 2 } }]);
    });

    it('still drops a text made of the ASCII whitespace of HTML, a form feed included', () => {
      expect(lexInput(' \t\f\n<p>', context).tokens).toBeUndefined();
    });
  });
});

/**
 * Runs `lexText` over the input.
 */
function lexInput(input: string, lexerContext: LexerTransitionFunctionContext) {
  return lexText(new LexerCursor(input), lexerContext);
}
