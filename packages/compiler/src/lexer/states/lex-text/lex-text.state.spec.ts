import { describe, expect, it } from 'vitest';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { Lexer } from '../../lexer/lexer';
import { endOfFile, LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import type { TextToken } from '../../types/tokens/text-token.type';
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

  it('drops a CR ending the input, as the LF it is read as', () => {
    const cursor = new LexerCursor('hello\r');
    expect(lexText(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.TEXT, parts: ['hello'] }]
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

  describe('the content of an element whose whitespace is content', () => {
    const inside = (type: TokenType, history: LexerTransitionFunctionContext['history'] = []): LexerTransitionFunctionContext => ({
      history,
      tokens: [{ type: TokenType.TAG_OPEN_NAME, parts: ['pre'], span: { start: 0, end: 4 } }, { type, parts: [], span: { start: 4, end: 5 } } as never],
      preformatted: true
    });

    it.each([
      ['before an element', TokenType.TAG_CLOSE_NAME, '\n  <b>', '\n  '],
      ['before an interpolation', TokenType.INTERPOLATION_EXPRESSION, '\r\n\t{b}', '\n\t'],
      ['before a block', TokenType.TAG_CLOSE_NAME, '\n@if (a) {', '\n'],
      ['before a @let', TokenType.TAG_CLOSE_NAME, '\n@let a = 1;', '\n'],
      ['before the closing tag', TokenType.TAG_CLOSE_NAME, '\n</pre>', '\n'],
      ['after the start of a block', TokenType.BLOCK_OPEN, '\n  <b>', '\n  ']
    ])('keeps the whitespace written %s', (_name, previous, input, text) => {
      expect(lexInput(input, inside(previous)).tokens).toEqual([{ type: TokenType.TEXT, parts: [text] }]);
    });

    it('keeps the whitespace before the } closing a block, which has its own span', () => {
      expect(lexInput(' \n}', inside(TokenType.TAG_CLOSE_NAME, [LexerState.FLOW_CONTROL_BLOCK])).tokens).toEqual([
        { type: TokenType.TEXT, parts: [' \n'], span: { start: 0, end: 2 } },
        { type: TokenType.BLOCK_CLOSE, span: { start: 2, end: 3 } }
      ]);
      expect(lexInput('}', inside(TokenType.TAG_CLOSE_NAME, [LexerState.FLOW_CONTROL_BLOCK])).tokens).toEqual([{ type: TokenType.BLOCK_CLOSE, span: { start: 0, end: 1 } }]);
    });

    it('drops the whitespace before the keyword of a branch, and the one ending the input', () => {
      expect(lexInput(' @else {', inside(TokenType.BLOCK_CLOSE)).tokens).toBeUndefined();
      expect(lexInput('\n@case (1) {', inside(TokenType.BLOCK_OPEN)).tokens).toBeUndefined();
      expect(lexInput(' \n', inside(TokenType.BLOCK_CLOSE)).tokens).toBeUndefined();
    });
  });

  describe('the line break after an opening tag', () => {
    const opened = (name: string): Token[] => [
      { type: TokenType.TAG_OPEN_NAME, parts: [name], span: { start: 0, end: name.length + 1 } },
      { type: TokenType.TAG_OPEN_END, parts: [], span: { start: name.length + 1, end: name.length + 2 } }
    ];
    const read = (name: string, content: string, tokens = opened(name), start = 1) => {
      const cursor = new LexerCursor(`>${content}<b>`);
      cursor.advance(start);
      return lexText(cursor, { history: [], tokens }).tokens?.map(token => 'parts' in token && token.parts[0]);
    };

    it.each(['pre', 'PRE', 'listing', 'textarea'])('is no content of a <%s>, as in HTML', name => {
      expect(read(name, '\na')).toEqual(['a']);
      expect(read(name, '\r\na')).toEqual(['a']);
      expect(read(name, '\ra')).toEqual(['a']);
      expect(read(name, '\n\na')).toEqual(['\na']);
      expect(read(name, '\n')).toBeUndefined();
    });

    it('is content of the other elements', () => {
      expect(read('p', '\na')).toEqual(['\na']);
      expect(read('xmp', '\na')).toEqual(['\na']);
    });

    it('is content after a space, a comment, or the empty interpolation that emits no token', () => {
      expect(read('pre', ' \na')).toEqual([' \na']);
      expect(read('pre', '<!-- b -->\na')).toEqual(['\na']);
      expect(read('pre', '{}\na', opened('pre'), 3)).toEqual(['\na']);
    });

    it('is not in the span of the text written before the } of a block', () => {
      const cursor = new LexerCursor('>\na}');
      cursor.advance();

      expect(lexText(cursor, { history: [LexerState.FLOW_CONTROL_BLOCK], tokens: opened('pre') }).tokens?.[0]).toEqual({ type: TokenType.TEXT, parts: ['a'], span: { start: 2, end: 3 } });
    });
  });

  describe('whitespace between nodes', () => {
    // The > of an opening tag always follows the name of its tag
    const after = (type: TokenType, registry?: ExtensionRegistry): LexerTransitionFunctionContext => ({
      history: [],
      tokens: [{ type: TokenType.TAG_OPEN_NAME, parts: ['p'], span: { start: 0, end: 2 } }, { type, parts: [], span: { start: 2, end: 3 } } as never],
      registry
    });

    it.each([
      ['two interpolations', TokenType.INTERPOLATION_EXPRESSION, ' {b}'],
      ['an interpolation closed by a cast and an interpolation', TokenType.CAST, ' {b}'],
      ['an interpolation and an element', TokenType.INTERPOLATION_EXPRESSION, ' <b>'],
      ['a closed element and an interpolation', TokenType.TAG_CLOSE_NAME, ' {b}'],
      ['a self-closed element and an element', TokenType.TAG_SELF_CLOSE, '\t<b>'],
      ['a block and an element', TokenType.BLOCK_CLOSE, ' <b>'],
      ['a @render and an interpolation', TokenType.RENDER_CALL, ' {b}'],
      ['two blocks', TokenType.BLOCK_CLOSE, ' @for (a of b; track a) {'],
      ['an interpolation and an @if', TokenType.INTERPOLATION_EXPRESSION, ' @if (a) {'],
      ['an interpolation and an @if whose condition is on another line', TokenType.INTERPOLATION_EXPRESSION, ' @if\n(a) {'],
      ['an element and a @switch', TokenType.TAG_CLOSE_NAME, ' @switch (a) {'],
      ['an element and a @render', TokenType.TAG_CLOSE_NAME, ' @render row()'],
      ['an element and a @try', TokenType.TAG_CLOSE_NAME, ' @try {'],
      ['an element and a @defer', TokenType.TAG_CLOSE_NAME, ' @defer {'],
      ['an element and an @await', TokenType.TAG_CLOSE_NAME, ' @await (a) {'],
      ['an element and a @hydrate', TokenType.TAG_CLOSE_NAME, ' @hydrate {'],
      ['an element and a @client', TokenType.TAG_CLOSE_NAME, ' @client {']
    ])('keeps the whitespace separating %s on the same line', (_name, previous, input) => {
      expect(lexInput(input, after(previous)).tokens).toEqual([{ type: TokenType.TEXT, parts: [input[0]] }]);
    });

    it.each([
      ['it holds a line break', TokenType.INTERPOLATION_EXPRESSION, ' \n {b}'],
      ['it holds a line break before a block', TokenType.INTERPOLATION_EXPRESSION, ' \n @if (a) {'],
      ['it follows the start of an element', TokenType.TAG_OPEN_END, ' {b}'],
      ['it follows the start of a block', TokenType.BLOCK_OPEN, ' <b>'],
      ['it follows a @let', TokenType.LET_DECLARATION, ' <b>'],
      ['it follows an @import', TokenType.IMPORT_PATH, ' <b>'],
      ['it precedes a closing tag', TokenType.INTERPOLATION_EXPRESSION, ' </p>'],
      ['it precedes a @let, which renders nothing', TokenType.INTERPOLATION_EXPRESSION, ' @let a = 1;'],
      ['it precedes a keyword that is none', TokenType.INTERPOLATION_EXPRESSION, ' @fi (a) {'],
      ['it precedes a keyword cut before its end', TokenType.INTERPOLATION_EXPRESSION, ' @if'],
      ['it precedes the @ ending the template', TokenType.INTERPOLATION_EXPRESSION, ' @']
    ])('drops the whitespace when %s', (_name, previous, input) => {
      expect(lexInput(input, after(previous)).tokens).toBeUndefined();
    });

    it.each(['@else {', '@else if (a) {', '@empty {', '@case (1) {', '@default {', '@default never;', '@catch {', '@placeholder {', '@loading {', '@error {'])('drops the whitespace between a block and the %s going on with it', branch => {
      expect(lexInput(` ${branch}`, after(TokenType.BLOCK_CLOSE)).tokens).toBeUndefined();
    });

    it('drops the whitespace at the start of the template', () => {
      expect(lexInput(' {b}', context).tokens).toBeUndefined();
    });

    it('keeps the whitespace around the blocks of an extension, not the one before their branches', () => {
      const registry = createRegistry([fakeExtension]);
      const read = (input: string, previous: TokenType) => lexInput(input, after(previous, registry)).tokens;

      expect(read(' @shout (a) {', TokenType.INTERPOLATION_EXPRESSION)).toEqual([{ type: TokenType.TEXT, parts: [' '] }]);
      expect(read(' <b>', TokenType.EXTENSION)).toEqual([{ type: TokenType.TEXT, parts: [' '] }]);
      expect(read(' @other {', TokenType.BLOCK_CLOSE)).toBeUndefined();
      expect(lexInput(' @shout (a) {', after(TokenType.INTERPOLATION_EXPRESSION)).tokens).toBeUndefined();
    });
  });

  describe('the whitespace around a template', () => {
    const textsOf = (template: string) => new Lexer(template).tokenize().filter(({ type }) => type === TokenType.TEXT).map(token => (token as TextToken).parts[0]);

    it.each([
      ['after the last text', '{a}€\n', ['€']],
      ['after the last text, a comment included', '{a} b \t\r\n<!-- c -->\n', [' b']],
      ['before the first text', '\n  Total {a}', ['Total ']],
      ['before the first text, after the statements and the @let', '@import { A } from \'./a\';\n@let b = 1;\n@let c = 2;\nTotal {a}', ['Total ']],
      ['around the only text', ' \n a  b\n ', ['a  b']]
    ])('is dropped %s', (_name, template, texts) => {
      expect(textsOf(template)).toEqual(texts);
    });

    it.each([
      ['written as a character reference', '&#32;a&#10;\n', ['&#32;a&#10;']],
      ['made of a no-break space', '\n\u00a0a\u00a0\n', ['\u00a0a\u00a0']],
      ['of a text next to an interpolation, an element or a block', '{a} b {c}\nd <i></i> e @if (f) { g } ', [' b ', '\nd ', ' e ', ' g ']]
    ])('is kept when %s', (_name, template, texts) => {
      expect(textsOf(template)).toEqual(texts);
    });
  });

  describe('characters only JavaScript reads as whitespace', () => {
    const after: LexerTransitionFunctionContext = { history: [], tokens: [{ type: TokenType.TAG_OPEN_NAME, parts: ['td'], span: { start: 0, end: 3 } }, { type: TokenType.TAG_OPEN_END, parts: [], span: { start: 3, end: 4 } }] };

    it.each([
      ['a no-break space', '\u00A0'],
      ['an ideographic space', '\u3000'],
      ['a zero width no-break space', '\uFEFF'],
      ['a vertical tab', '\v']
    ])('keeps a text made of %s, which the browser renders', (_name, text) => {
      expect(lexInput(`${text}</td>`, after).tokens).toEqual([{ type: TokenType.TEXT, parts: [text] }]);
    });

    it('keeps a no-break space written on a line of its own, with the line breaks around it', () => {
      expect(lexInput('\n  \u00A0\n<p>', after).tokens).toEqual([{ type: TokenType.TEXT, parts: ['\n  \u00A0\n'] }]);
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
