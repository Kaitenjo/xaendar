import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import * as typescript from 'typescript';
import { describe, expect, it } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';
import { extractMessages } from '../message-extraction/message-extraction.utils';
import { getMessageId } from '../message-id/message-id.utils';
import { extractCodeMessages, findCodeMessages } from './code-messages.utils';

const IMPORT = 'import { msg } from \'@xaendar/i18n\';\n';
const extract = (code: string, fileName = 'a.ts') => extractCodeMessages(code, fileName, typescript);
const texts = (body: string, header = IMPORT) => extract(header + body).map(({ text }) => text);

/**
 * The error a read of the code throws, with the code its span points at.
 */
function failure(code: string): { message: string; at: string } {
  try {
    findCodeMessages(code, 'a.ts', typescript);
  } catch (error) {
    const { message, cause } = error as Error & { cause: { start: number; end: number } };
    return { message, at: code.slice(cause.start, cause.end) };
  }

  throw new Error('no error');
}

describe('extractCodeMessages', () => {
  describe('the messages', () => {
    it('extracts nothing from a module that does not import msg of the package', () => {
      expect(extract('const msg = (s: TemplateStringsArray) => s[0]; msg`Hello`;')).toEqual([]);
      expect(extract('import { msg } from \'other\'; msg`Hello`;')).toEqual([]);
      expect(extract('import type { msg } from \'@xaendar/i18n\'; let a: typeof msg;')).toEqual([]);
      expect(extract('import { type msg } from \'@xaendar/i18n\'; let a: typeof msg;')).toEqual([]);
      expect(extract('import { formatDate } from \'@xaendar/i18n\'; formatDate(1);')).toEqual([]);
      expect(extract('import \'@xaendar/i18n\'; msg`Hello`;')).toEqual([]);
    });

    it('extracts the text of a template literal as the code writes it, with the id of its digest', () => {
      const code = `${IMPORT}const a = msg\`Hello\`;`;
      const [message] = extract(code);

      expect(message).toEqual({
        id: getMessageId('Hello', undefined, undefined),
        kind: 'code',
        text: 'Hello',
        explicitId: false,
        placeholders: [],
        span: { start: code.indexOf('msg`'), end: code.length - 1 }
      });
      expect(message).not.toHaveProperty('meaning');
      expect(message).not.toHaveProperty('description');
    });

    it('reads a text with an escape the language does not read as its raw text, which msg writes when it runs', () => {
      expect(texts('msg`a \\unicode ${b} \\xZ`;')).toEqual(['a \\\\unicode {b} \\\\xZ']);
    });

    it('keeps the whitespace and the line breaks, which a code string holds exactly', () => {
      expect(texts('msg`  a\n\n   b\t `;')).toEqual(['  a\n\n   b\t ']);
    });

    it('writes the characters of the catalog format with a backslash, the text read from the code first', () => {
      expect(texts('msg`a \\\\ {b} <c> \\` \\n`;')).toEqual(['a \\\\ \\{b\\} \\<c> ` \n']);
    });

    it('writes each interpolation as the placeholder named after its expression, as a template does', () => {
      const [message] = extract(`${IMPORT}msg\`\${user.name} \${a.b()} \${count + 1} \${other.thing + 1} \${user . name} \${x()}\`;`);

      expect(message.text).toBe('{user_name} {a_b} {INTERPOLATION} {INTERPOLATION_1} {user_name} {x}');
      expect(message.placeholders).toEqual([
        { name: 'user_name', kind: 'interpolation', expression: 'user.name' },
        { name: 'a_b', kind: 'interpolation', expression: 'a.b()' },
        { name: 'INTERPOLATION', kind: 'interpolation', expression: 'count + 1' },
        { name: 'INTERPOLATION_1', kind: 'interpolation', expression: 'other.thing + 1' },
        { name: 'x', kind: 'interpolation', expression: 'x()' }
      ]);
    });

    it('ignores what only TypeScript writes around an interpolation, so that the code and its transpiled form agree', () => {
      expect(texts('msg`${(count as number)} ${count!} ${<number>count} ${count satisfies number} ${(count)}`;')).toEqual(['{count} {count} {count} {count} {count}']);
    });

    it('names a chain of members after its members whatever TypeScript writes inside it, and this', () => {
      expect(texts('msg`${(a as A)!.b} ${<A>a.c()} ${this.d} ${a?.e} ${a.f(1)} ${a.g<T>()} ${(order() as Order)?.total}`;')).toEqual(['{a_b} {a_c} {d} {a_e} {a_f} {INTERPOLATION} {order_total}']);
    });

    it.each([
      ['a formatter', 'Paid { formatCurrency(paid, \'EUR\') } of { formatCurrency(order()?.total, \'EUR\') }', 'Paid {paid} of {order_total}'],
      ['a fallback', 'Hello { user()?.name ?? \'guest\' }, { formatDate(post.date ?? now(), { dateStyle: \'long\' }) }', 'Hello {user_name}, {post_date}'],
      ['what only TypeScript reads', 'On { formatDate(day as Date) } { formatDate(order()?.date as Date) } { user!.name } { formatDate(order!.date!) }', 'On {day} {order_date} {user_name} {order_date_1}'],
      ['a count', '{ files().length } files, { total() * 2 } more', '{files_length} files, {INTERPOLATION} more'],
      ['a callee', 'Done { formatPercent(done() / total()) } { names.join(\', \') } { f(a) + g(b) }', 'Done {formatPercent} {names_join} {INTERPOLATION}']
    ])('gives %s the names, and so the id, a template gives it', (_, content, text) => {
      const [written] = extractMessages(parseTemplate(`<p i18n>${content}</p>`, createRegistry([i18nExtension])));
      const [message] = extract(`${IMPORT}msg\`${content.replace(/\{ (?!dateStyle)/g, '${ ')}\`;`);

      expect(message.text).toBe(text);
      expect(written.text).toBe(text);
      expect(message.id).toBe(written.id);
    });

    it('gives the same message the transpiled code and the source give', () => {
      const typed = extract(`${IMPORT}msg\`Hi \${(user as User).name}, \${count as number} left\`;`);
      const plain = extract(`${IMPORT}msg\`Hi \${(user).name}, \${count} left\`;`);

      expect(typed.map(({ id, text }) => [id, text])).toEqual(plain.map(({ id, text }) => [id, text]));
    });

    it('gives the id, the meaning and the description of the options of msg', () => {
      const [named, meant, described] = extract(`${IMPORT}msg({ id: 'home.greeting' })\`Hello\`; msg({ meaning: 'header', "description": \`shown after login\` })\`Hello\`; msg({ description: 'x' })\`Hello\`;`);

      expect(named).toMatchObject({ id: 'home.greeting', explicitId: true, text: 'Hello' });
      expect(meant).toMatchObject({ id: getMessageId('Hello', 'header', undefined), meaning: 'header', description: 'shown after login', explicitId: false });
      expect(meant.id).not.toBe(getMessageId('Hello', undefined, undefined));
      expect(described).toMatchObject({ id: getMessageId('Hello', undefined, undefined), description: 'x' });
      expect(described).not.toHaveProperty('meaning');
    });

    it('spans the whole expression, the tag and the options included', () => {
      const code = `${IMPORT}const a = msg({ id: 'a' })\`Hello \${name}\`;`;
      const [message] = extract(code);

      expect(code.slice(message.span.start, message.span.end)).toBe('msg({ id: \'a\' })`Hello ${name}`');
    });

    it('extracts the messages of a module in the order they are written', () => {
      const code = `${IMPORT}function a() { return msg\`One\`; }\nconst b = [msg\`Two\`, msg\`Three \${x}\`];\nclass C { d = msg\`Four\`; }`;

      expect(extract(code).map(({ text }) => text)).toEqual(['One', 'Two', 'Three {x}', 'Four']);
    });
  });

  describe('the names of msg', () => {
    it('follows the name the module imports it under', () => {
      expect(texts('t`Hello`; t({ id: \'a\' })`Bye`;', 'import { msg as t } from \'@xaendar/i18n\';\n')).toEqual(['Hello', 'Bye']);
      expect(texts('msg`No`;', 'import { msg as t } from \'@xaendar/i18n\';\n')).toEqual([]);
      expect(texts('t`Hello`;', 'import { formatDate, msg as t, pluralCategory } from \'@xaendar/i18n\';\n')).toEqual(['Hello']);
    });

    it('follows the namespace the module imports the package under, whose other uses are no message', () => {
      const header = 'import * as i18n from \'@xaendar/i18n\';\n';

      expect(texts('i18n.msg`Hello`; i18n.msg({ id: \'a\' })`Bye`; i18n.formatDate(1); i18n.locale(); const f = i18n;', header)).toEqual(['Hello', 'Bye']);
    });

    it('reads a message in a module of any kind', () => {
      for (const fileName of ['a.ts', 'a.mts', 'a.cts', 'a.tsx', 'a.js', 'a.mjs', 'a.cjs', 'a.jsx']) {
        expect(extract(`${IMPORT}msg\`Hello\`;`, fileName).map(({ text }) => text)).toEqual(['Hello']);
      }
    });

    it('reads a message in the code a transpiler wrote, with no type', () => {
      expect(extract('import { msg } from "@xaendar/i18n";\nexport const hello = (name) => msg`Hello, ${name}!`;', 'a.js').map(({ text }) => text)).toEqual(['Hello, {name}!']);
    });
  });

  describe('what is not the msg of the package', () => {
    it('is any name a function, a block, a for loop, a catch or a class declares again', () => {
      const body = [
        'function f(msg) { return msg`a`; }',
        'const g = (msg) => msg`b`;',
        'const h = function msg() { return msg`c`; };',
        'const i = ({ x: [, msg] }) => msg`d`;',
        'function j() { { const msg = 1; return msg`e`; } }',
        'function k() { msg`f`; var msg = 1; }',
        'function l() { if (a) { var msg = 1; } return msg`g`; }',
        'function m() { let msg = (s) => s; function n() {} return msg`h`; }',
        'function o() { function msg() {} return msg`i`; }',
        'function p() { class msg {} return msg`j`; }',
        'function q() { enum msg {} return msg`k`; }',
        'for (let msg of []) { msg`l`; }',
        'for (const msg in {}) msg`m`;',
        'for (let msg = 1; ;) msg`n`;',
        'try { x(); } catch (msg) { msg`o`; }',
        'const q2 = class msg { m() { return msg`q`; } };',
        'switch (1) { case 1: const msg = 1; msg`r`; }',
        'namespace N { const msg = 1; msg`s`; }',
        'class Z { m(msg) { return msg`t`; } get x() { return 1; } constructor(msg) { msg`u`; } }'
      ];

      // None is the message of the package: only the last use, outside every one, is
      expect(texts(`${body.join('\n')}\nmsg\`only\`;`)).toEqual(['only']);
    });

    it('is not shadowed by what declares no name: an anonymous function or class, a catch with no variable, a for with no declaration', () => {
      expect(texts('const f = function () { return msg`a`; }; const c = class { m() { return msg`b`; } }; try { x(); } catch { msg`c`; } for (i = 0; i < 1; i++) msg`d`; for (const k in msg`e`) {} function ov(a: string): void; function ov(a: unknown) { msg`f`; }')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    });

    it('is a declaration of an enclosing scope that does not shadow the code after it', () => {
      expect(texts('function f(msg) {}\nfunction g() { return msg`g`; }\n{ const msg = 1; }\nmsg`after`;')).toEqual(['g', 'after']);
    });

    it('is a property, a key or a type named msg', () => {
      expect(texts('foo.msg`a`; const o = { msg: 1 }; o.msg; type T = typeof msg; let x: { msg: string }; class C { msg = 1; static msg() {} get msg() { return 1; } set msg(v) {} } enum E { msg } const { msg: renamed } = o; a?.msg; import ns = N.msg;')).toEqual([]);
      expect(texts('interface Toast { msg: string; show?(msg: string): void } interface Call<msg> { msg(): msg } function f() { type msg = string; }')).toEqual([]);
    });

    it('is a function of the package with another name, called with something else', () => {
      expect(texts('formatDate`x`;')).toEqual([]);
    });

    it('is a re-export from the package, the msg of another module', () => {
      expect(texts('export { msg } from \'@xaendar/i18n\'; export * from \'@xaendar/i18n\';')).toEqual([]);
    });

    it('is a label named msg', () => {
      expect(texts('msg: for (;;) { break msg; } cont: for (;;) { continue cont; }')).toEqual([]);
    });

    it('is a JSX attribute named msg, or one written in a module with JSX', () => {
      expect(extract(`${IMPORT}const a = <p msg="x">{msg\`Hello\`}</p>;`, 'a.tsx').map(({ text }) => text)).toEqual(['Hello']);
    });
  });

  describe('the errors', () => {
    it.each([
      ['called with a string', 'msg(\'Hello\');', 'msg(\'Hello\')'],
      ['called with a template literal', 'msg(`Hello`);', 'msg(`Hello`)'],
      ['called with a template literal and the options after', 'msg(`Hello`)({ id: \'a\' });', 'msg(`Hello`)'],
      ['called with the options and no template literal', 'const a = msg({ id: \'a\' });', 'msg({ id: \'a\' })'],
      ['used as a value', 'const t = msg;', 'msg'],
      ['passed to a function', 'run(msg);', 'msg'],
      ['called with no argument', 'msg();', 'msg()'],
      ['the default of a destructured name', 'const { a = msg } = o;', 'msg'],
      ['written as a shorthand property', 'const o = { msg };', 'msg'],
      ['exported', 'export { msg };', 'msg']
    ])('rejects msg %s', (_description, body, at) => {
      const { message, at: where } = failure(IMPORT + body);

      expect(where).toBe(at);
      expect(message).toMatch(/^msg marks the text of a template literal, as a tag: write msg`Hello, \$\{name\}!` or msg\(\{ id: 'greeting' \}\)`Hello, \$\{name\}!`, never call it with a string nor use it as a value$/);
    });

    it('rejects a msg of the namespace used as a value', () => {
      expect(failure('import * as i18n from \'@xaendar/i18n\';\nconst t = i18n.msg;').at).toBe('i18n.msg');
    });

    it.each([
      ['no argument', 'msg()`Hello`', 'msg takes the options of the message as one object literal'],
      ['two arguments', 'msg({ id: \'a\' }, 1)`Hello`', 'msg takes the options of the message as one object literal'],
      ['a variable', 'msg(options)`Hello`', 'msg takes the options of the message as one object literal'],
      ['an array', 'msg([])`Hello`', 'msg takes the options of the message as one object literal'],
      ['a spread', 'msg({ ...options })`Hello`', 'with no spread, shorthand, method or computed name'],
      ['a computed name', 'msg({ [key]: \'a\' })`Hello`', 'with no spread, shorthand, method or computed name'],
      ['a shorthand', 'msg({ id })`Hello`', 'with no spread, shorthand, method or computed name'],
      ['a method', 'msg({ id() { return \'a\'; } })`Hello`', 'with no spread, shorthand, method or computed name'],
      ['an unknown option', 'msg({ ident: \'a\' })`Hello`', 'msg reads no option "ident": its options are id, meaning, description'],
      ['a value that is a variable', 'msg({ id: name })`Hello`', 'The option id of msg is a text written in the code'],
      ['a value with an interpolation', 'msg({ meaning: `a${b}` })`Hello`', 'The option meaning of msg is a text written in the code'],
      ['a number', 'msg({ description: 1 })`Hello`', 'The option description of msg is a text written in the code'],
      ['an option twice', 'msg({ id: \'a\', id: \'b\' })`Hello`', 'The option id of msg is written more than once'],
      ['an empty text', 'msg({ meaning: \'\' })`Hello`', 'The option meaning of msg is an empty text'],
      ['an id with a character the catalogs do not allow', 'msg({ id: \'a b\' })`Hello`', '"a b" is not a valid id of a message']
    ])('rejects options of %s', (_description, call, message) => {
      expect(failure(`${IMPORT}${call};`).message).toContain(message);
    });

    it('points at the option that is wrong, or at the call when it has no object', () => {
      expect(failure(`${IMPORT}msg({ id: 'a', ident: 'b' })\`Hello\`;`).at).toBe('ident: \'b\'');
      expect(failure(`${IMPORT}msg(options)\`Hello\`;`).at).toBe('msg(options)');
    });

    it('rejects a message with no text but interpolations', () => {
      for (const body of ['msg`${a}`', 'msg``', 'msg`${a}${b}`']) {
        const { message, at } = failure(`${IMPORT}${body};`);

        expect(message).toContain('A msg has no text to translate');
        expect(at).toBe(body);
      }
    });

    it('rejects a msg inside the interpolation of another, pointing at the inner one', () => {
      const { message, at } = failure(`${IMPORT}msg\`Total: \${msg\`km\`}\`;`);

      expect(message).toContain('A msg is written inside the interpolation of another');
      expect(at).toBe('msg`km`');
    });
  });
});

describe('the plurals of extractCodeMessages', () => {
  const PLURAL = 'import { msg, msgPlural } from \'@xaendar/i18n\';\n';

  it('gives one message with every form, in the order of the catalogs, its texts as they are written', () => {
    const code = `${PLURAL}msgPlural(files().length, { other: \`\${files().length} {files} of \${user.name} \`, 'one': 'One file', 1.0: "Just <one>", 0: \`No files\` }, { id: 'f', meaning: 'm', description: 'd' });`;

    expect(extract(code)).toEqual([{
      id: 'f',
      kind: 'plural',
      text: '{files_length, plural, =1 {Just \\<one>} =0 {No files} one {One file} other {{files_length} \\{files\\} of {user_name} }}',
      meaning: 'm',
      description: 'd',
      explicitId: true,
      placeholders: [
        { name: 'files_length', kind: 'interpolation', expression: 'files().length' },
        { name: 'user_name', kind: 'interpolation', expression: 'user.name' }
      ],
      span: { start: PLURAL.length, end: code.length - 1 }
    }]);
  });

  it('is the message of a @plural with the same forms', () => {
    const [block] = extractMessages(parseTemplate('@plural (count()) { @other { { count() } files of { user.name } } @case (0) { No files } @one { One file } }', createRegistry([i18nExtension])));
    const [call] = extract(`${PLURAL}msgPlural(count(), { one: 'One file', 0: 'No files', other: \`\${count()} files of \${user.name}\` });`);

    expect(call.text).toBe(block.text);
    expect(call.id).toBe(block.id);
    expect(call.placeholders).toEqual(block.placeholders);
  });

  it('follows the names of the imports', () => {
    expect(texts('p(a, { other: \'x\' });', 'import { msgPlural as p } from \'@xaendar/i18n\';\n')).toEqual(['{a, plural, other {x}}']);
    expect(texts('i18n.msgPlural(a, { other: \'x\' }); i18n.pluralCategory(1);', 'import * as i18n from \'@xaendar/i18n\';\n')).toEqual(['{a, plural, other {x}}']);
    expect(texts('const f = msgPlural => msgPlural(a);', PLURAL)).toEqual([]);
  });

  it('gives the number, then the values of the forms in the order the code writes them, one for each placeholder', () => {
    const [site] = findCodeMessages(`${PLURAL}const f = () => msgPlural((n as number), { other: \`\${n} \${b()} \${a}\`, one: \`\${a} \${n}\` });`, 'a.ts', typescript);

    expect(site.message.text).toBe('{n, plural, one {{a} {n}} other {{n} {b} {a}}}');
    expect(site.expressions).toEqual([{ name: 'n', source: '(n as number)' }, { name: 'b', source: 'b()' }, { name: 'a', source: 'a' }]);
    expect(site.callee).toBe('msgPlural');
    expect(site.runsAtLoad).toBeUndefined();
    expect(findCodeMessages(`${PLURAL}msgPlural(n, { other: 'x' }).trim();`, 'a.ts', typescript)[0]).toMatchObject({ startsStatement: true, runsAtLoad: true });
  });

  it.each([
    ['msgPlural', 'msgPlural is called with the number, the text of each form', 'msgPlural'],
    ['msgPlural(n)', 'msgPlural is called with', 'msgPlural(n)'],
    ['msgPlural(n, {}, {}, 1)', 'msgPlural is called with', 'msgPlural(n, {}, {}, 1)'],
    ['msgPlural(...args, {})', 'msgPlural is called with', 'msgPlural(...args, {})'],
    ['msgPlural(n, forms)', 'The forms of msgPlural are an object literal', 'forms'],
    ['msgPlural(n, { ...forms })', 'The forms of msgPlural are written as name: text', '...forms'],
    ['msgPlural(n, { other })', 'The forms of msgPlural are written as name: text', 'other'],
    ['msgPlural(n, { other() {} })', 'The forms of msgPlural are written as name: text', 'other() {}'],
    ['msgPlural(n, { [-1]: \'x\' })', 'The forms of msgPlural are written as name: text', '[-1]: \'x\''],
    ['msgPlural(n, { others: \'x\' })', '"others" is no form of a plural', 'others: \'x\''],
    ['msgPlural(n, { \'1.0\': \'x\' })', '"1.0" is no form of a plural', '\'1.0\': \'x\''],
    ['msgPlural(n, { other: text })', 'The form other of msgPlural is a text written there', 'other: text'],
    ['msgPlural(n, { other: msg`x` })', 'not a variable, an expression or a msg', 'other: msg`x`'],
    ['msgPlural(n, { 1: \'a\', 1.0: \'b\', other: \'x\' })', 'The form 1 of msgPlural is written more than once', '1.0: \'b\''],
    ['msgPlural(n, { one: \'x\' })', 'msgPlural has no form other', '{ one: \'x\' }'],
    ['msgPlural(n, { one: \'\', other: `${n}` })', 'A msgPlural has no text to translate', '{ one: \'\', other: `${n}` }'],
    ['msgPlural(n, { other: \'x\' }, options)', 'msgPlural takes the options of the message as one object literal', 'msgPlural(n, { other: \'x\' }, options)'],
    ['msgPlural(n, { other: \'x\' }, { key: \'a\' })', 'msgPlural reads no option "key"', 'key: \'a\''],
    ['msgPlural(n, { other: \'x\' }, { id })', 'The options of msgPlural are written as name: \'text\'', 'id'],
    ['msg`You have ${msgPlural(n, { other: \'x\' })}`', 'Write the sentence in each form', 'msgPlural(n, { other: \'x\' })'],
    ['msgPlural(n, { other: `x ${msg`km`}` })', 'A msg is written inside the interpolation of another', 'msg`km`']
  ])('refuses %s', (body, message, at) => {
    const found = failure(`${PLURAL}${body};`);

    expect(found.message).toContain(message);
    expect(found.at).toBe(at);
  });
});

describe('findCodeMessages', () => {
  it('names a private member by its name, apart from the public one', () => {
    const [{ expressions }] = findCodeMessages(`${IMPORT}class A { b() { return msg\`\${this.#name()}, \${this.name()} x\`; } }`, 'a.ts', typescript);

    expect(expressions).toEqual([{ name: 'name', source: 'this.#name()' }, { name: 'name_1', source: 'this.name()' }]);
  });

  it('gives each message the expressions of its interpolations as the code writes them, in order, with the names of their placeholders', () => {
    const [site] = findCodeMessages(`${IMPORT}msg\`\${ (a as A).b } and \${ c(1,\n 2) } and \${a.b}\`;`, 'a.ts', typescript);

    expect(site.expressions).toEqual([{ name: 'a_b', source: '(a as A).b' }, { name: 'c', source: 'c(1,\n 2)' }, { name: 'a_b', source: 'a.b' }]);
    expect(site.message.placeholders.map(({ name }) => name)).toEqual(['a_b', 'c']);
  });

  it('tells a message that starts a statement, which a replacement starting with ( or a backtick would go on from the one before', () => {
    const code = `${IMPORT}msg\`a\`;\nmsg\`b\`.trim();\nconst c = msg\`c\`;\nfoo(msg\`d\`);\n(msg\`e\`);\nif (x) msg\`f\`; else msg\`g\`;\nfunction h() { msg\`h\`; return msg\`i\`; }\nswitch (x) { case 1: msg\`j\` }\nnamespace N { msg\`k\`; }`;

    expect(findCodeMessages(code, 'a.ts', typescript).map(({ message, startsStatement }) => [message.text, startsStatement])).toEqual([['a', true], ['b', true], ['c', false], ['d', false], ['e', false], ['f', false], ['g', false], ['h', true], ['i', false], ['j', true], ['k', true]]);
  });
});

describe('findCodeMessages telling what runs when the module is loaded', () => {
  /**
   * The texts of the messages of a module that run once, when it is loaded.
   */
  const atLoad = (code: string) => findCodeMessages(`${IMPORT}${code}`, 'a.ts', typescript).filter(({ runsAtLoad }) => runsAtLoad).map(({ message }) => message.text);

  it('tells the ones out of any function: a constant, what a statement of the module or a call reads', () => {
    expect(atLoad('const a = msg`a`;\nif (x) { log(msg`b`); }\nexport default { title: msg`c` };')).toEqual(['a', 'b', 'c']);
  });

  it('tells none of what a function, an arrow, a method, an accessor or a constructor holds', () => {
    expect(atLoad('function a(x = msg`a`) { return msg`b`; }\nconst b = () => msg`c`;\nconst c = function () { return msg`d`; };\nconst d = { e() { return msg`e`; }, get f() { return msg`f`; }, set f(v) { log(msg`g`); } };\nclass E { constructor() { log(msg`h`); } m() { return msg`i`; } get n() { return msg`j`; } }')).toEqual([]);
  });

  it('tells the static fields, the static blocks, the decorators and the computed names of a class, not the fields of its instances', () => {
    expect(atLoad('@tag(msg`a`)\nclass A {\n  static b = msg`b`;\n  static { log(msg`c`); }\n  d = msg`d`;\n  @tag(msg`e`) e = msg`f`;\n  @tag(msg`g`) g() { return msg`h`; }\n  [msg`i`]() {}\n  [msg`j`] = 1;\n}')).toEqual(['a', 'b', 'c', 'e', 'g', 'i', 'j']);
  });

  it('tells none of a class a function declares, its static members run at each call', () => {
    expect(atLoad('const make = () => class { static a = msg`a`; static { log(msg`b`); } };')).toEqual([]);
  });
});

describe('findCodeMessages telling the interpolations that are lists', () => {
  it('marks the expressions parted by commas, which the item of an array cannot hold as they are', () => {
    const [site] = findCodeMessages(`${IMPORT}msg\`\${a, b} and \${(a, b)} and \${a + b}\`;`, 'a.ts', typescript);

    expect(site.expressions.map(({ source, isSequence }) => [source, isSequence])).toEqual([['a, b', true], ['(a, b)', undefined], ['a + b', undefined]]);
  });
});
