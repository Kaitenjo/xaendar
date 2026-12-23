import type { ExtensionModuleMap, ExtensionModuleResult, ExtensionWarning } from '@xaendar/compiler/extension';
import * as typescript from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { getMessageId } from '../utils/message-id/message-id.utils';
import { transformI18nModule } from './transform-i18n-module.state';

const IMPORT = 'import { msg } from \'@xaendar/i18n\';\n';

/**
 * Runs the transform of the extension on a module.
 */
function transform(code: string, options: unknown, fileName = 'a.ts'): { result: ExtensionModuleResult | undefined; warnings: ExtensionWarning[] } {
  const warnings = new Array<ExtensionWarning>();
  const result = transformI18nModule({ code, fileName }, { options, typescript, report: warning => warnings.push(warning) });
  return { result, warnings };
}

/**
 * The code a build of the locale `it` gives a module.
 */
function translate(code: string, catalog: Record<string, string>, missing: 'error' | 'warning' | 'ignore' = 'warning'): string {
  const { result } = transform(code, { locale: 'it', catalog, missing });
  return result!.code;
}

/**
 * Runs the code of a module, its import taken away, as the body of a function giving `result`, with the values it reads.
 */
function run(code: string, values: Record<string, unknown> = {}): unknown {
  return new Function(...Object.keys(values), `${code.replace(IMPORT, '')}\nreturn result;`)(...Object.values(values));
}

/**
 * Decodes the segments of a source map: for each generated line, the generated column and the original line and column.
 */
function decode(map: ExtensionModuleMap): { column: number; line: number; originalColumn: number }[][] {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let line = 0;
  let originalColumn = 0;
  return map.mappings.split(';').map(group => {
    let column = 0;
    return group.split(',').filter(Boolean).map(segment => {
      const numbers = new Array<number>();
      let value = 0;
      let shift = 0;
      for (const char of segment) {
        const digit = chars.indexOf(char);
        value += (digit & 31) << shift;
        if (digit & 32) {
          shift += 5;
        } else {
          numbers.push(value & 1 ? -(value >> 1) : value >> 1);
          value = 0;
          shift = 0;
        }
      }

      column += numbers[0];
      line += numbers[2];
      originalColumn += numbers[3];
      return { column, line, originalColumn };
    });
  });
}

/**
 * Where, in the original code, the position of the generated code maps to: the line and the column, from 0.
 */
function original(map: ExtensionModuleMap, code: string, token: string): { line: number; column: number } {
  const lines = code.split('\n');
  const line = lines.findIndex(text => text.includes(token));
  const column = lines[line].indexOf(token);
  const segments = decode(map)[line].filter(segment => segment.column <= column);
  const segment = segments[segments.length - 1];
  return { line: segment.line, column: segment.originalColumn + (column - segment.column) };
}

describe('transformI18nModule', () => {
  describe('what it leaves alone', () => {
    it('is a module that does not mention the package, never read', () => {
      const unused = { ...typescript, createSourceFile: () => { throw new Error('read'); } } as unknown as typeof typescript;

      expect(transformI18nModule({ code: 'const msg = (s) => s; msg`Hello`;', fileName: 'a.ts' }, { options: { locale: 'it', catalog: {} }, typescript: unused, report: vi.fn() })).toBeUndefined();
    });

    it('is a module with no msg, or with the msg of another package', () => {
      expect(transform(`${IMPORT}const a = 1;`, { locale: 'it', catalog: {} }).result).toBeUndefined();
      expect(transform('import { msg } from \'other\'; msg`Hello`;', { locale: 'it', catalog: {} }).result).toBeUndefined();
    });

    it('is every module of a build with no catalog, the source locale, whose messages are read and checked', () => {
      expect(transform(`${IMPORT}msg\`Hello\`;`, { locale: 'en' })).toEqual({ result: undefined, warnings: [] });
      expect(() => transform(`${IMPORT}msg('Hello');`, { locale: 'en' })).toThrow('msg marks the text of a template literal');
    });

    it('is a message with no translation, which keeps its msg, and what the option missing says is done', () => {
      const code = `${IMPORT}const a = msg\`Hello\`;`;
      const warning = transform(code, { locale: 'it', catalog: { other: 'Altro' } });
      const ignored = transform(code, { locale: 'it', catalog: {}, missing: 'ignore' });

      expect(warning.result).toBeUndefined();
      expect(warning.warnings).toEqual([{ message: `No translation of the message "${getMessageId('Hello', undefined, undefined)}" in the catalog of "it": its text stays the one of the code. Add "${getMessageId('Hello', undefined, undefined)}": "Hello" to it, translated`, span: { start: code.indexOf('msg`'), end: code.length - 1 } }]);
      expect(ignored).toEqual({ result: undefined, warnings: [] });
      expect(() => transform(code, { locale: 'it', catalog: {}, missing: 'error' })).toThrow(/^No translation of the message "[^"]+" in the catalog of "it": Add /);
    });

    it('keeps the msg of a message with no translation among the ones it replaces, an empty translation being none', () => {
      const code = `${IMPORT}const a = msg({ id: 'a' })\`One\`; const b = msg({ id: 'b' })\`Two\`; const c = msg({ id: 'c' })\`Three\`;`;
      const { result, warnings } = transform(code, { locale: 'it', catalog: { a: 'Uno', b: '' } });

      expect(result!.code).toBe(`${IMPORT}const a = \`Uno\`; const b = msg({ id: 'b' })\`Two\`; const c = msg({ id: 'c' })\`Three\`;`);
      expect(warnings.map(({ message }) => message.slice(0, 40))).toEqual(['No translation of the message "b" in the', 'No translation of the message "c" in the']);
    });

    it('is a msg that is not the one of the package', () => {
      const code = `${IMPORT}function f(msg) { return msg\`Hello\`; }\nconst o = { msg: 1 };`;

      expect(transform(code, { locale: 'it', catalog: { [getMessageId('Hello', undefined, undefined)]: 'Ciao' } }).result).toBeUndefined();
    });
  });

  describe('the replacement', () => {
    it('is the template literal of the translation, its interpolations the expressions of the code, when it writes them as the code does', () => {
      const code = `${IMPORT}const result = msg({ id: 'greeting' })\`Hello, \${user.name}! You have \${count + 1} messages.\`;`;
      const output = translate(code, { greeting: 'Ciao, {user_name}! Hai {INTERPOLATION} messaggi.' });

      expect(output).toBe(`${IMPORT}const result = \`Ciao, \${user.name}! Hai \${count + 1} messaggi.\`;`);
      expect(run(output, { user: { name: 'Ann' }, count: 2 })).toBe('Ciao, Ann! Hai 3 messaggi.');
    });

    it('is a text with no interpolation as a template literal of it', () => {
      expect(translate(`${IMPORT}const result = msg\`Hello\`;`, { [getMessageId('Hello', undefined, undefined)]: 'Ciao' })).toBe(`${IMPORT}const result = \`Ciao\`;`);
    });

    it('is the id of the digest too, with the meaning', () => {
      const id = getMessageId('Open', 'verb', undefined);

      expect(translate(`${IMPORT}const result = msg({ meaning: 'verb' })\`Open\`;`, { [id]: 'Apri' })).toBe(`${IMPORT}const result = \`Apri\`;`);
    });

    it('is an arrow function called at once with the expressions in the order of the code when the translation moves them, each evaluated once', () => {
      const code = `${IMPORT}const result = msg(greeting)\`\${first()} and \${second()} and \${third()}\`;`.replace('greeting', '{ id: \'greeting\' }');
      const output = translate(code, { greeting: '{third}, {first}, {second}' });

      expect(output).toBe(`${IMPORT}const result = ((_0, _1, _2) => \`\${_2}, \${_0}, \${_1}\`)(first(), second(), third());`);
      const calls = new Array<string>();
      const value = (name: string) => () => { calls.push(name); return name.toUpperCase(); };

      expect(run(output, { first: value('first'), second: value('second'), third: value('third') })).toBe('THIRD, FIRST, SECOND');
      expect(calls).toEqual(['first', 'second', 'third']);
    });

    it('evaluates what the translation drops or writes twice once, in order, as the code does', () => {
      const code = `${IMPORT}const result = msg({ id: 'a' })\`\${first()}-\${second()}\`;`;
      const twice = translate(code, { a: '{second} {second} {first}' });
      const calls = new Array<string>();
      const value = (name: string) => () => { calls.push(name); return name; };

      expect(twice).toBe(`${IMPORT}const result = ((_0, _1) => \`\${_1} \${_1} \${_0}\`)(first(), second());`);
      expect(run(twice, { first: value('first'), second: value('second') })).toBe('second second first');
      expect(calls).toEqual(['first', 'second']);
    });

    it('evaluates every expression the code writes, the same one twice included, once and in order', () => {
      const code = `${IMPORT}let n = 0; const next = () => ++n;\nconst result = msg({ id: 'a' })\`\${next()} then \${next()}\`;`;
      const same = translate(code, { a: '{next}, poi {next}' });
      const moved = translate(code, { a: 'poi {next}' });

      // Both written in the order of the code: no function is needed
      expect(same).toContain('const result = `${next()}, poi ${next()}`;');
      expect(run(same)).toBe('1, poi 2');
      // The translation writes it once: the second is evaluated all the same, as the code does
      expect(moved).toContain('const result = ((_0, _1) => `poi ${_0}`)(next(), next());');
      expect(run(moved)).toBe('poi 1');
    });

    it('keeps the order of the code for a translation that writes a repeated expression as often', () => {
      const code = `${IMPORT}const result = msg({ id: 'a' })\`\${a} \${b} \${a}\`;`;

      expect(translate(code, { a: '{a} / {b} / {a}' })).toBe(`${IMPORT}const result = \`\${a} / \${b} / \${a}\`;`);
      expect(translate(code, { a: '{b} / {a} / {a}' })).toBe(`${IMPORT}const result = ((_0, _1, _2) => \`\${_1} / \${_0} / \${_0}\`)(a, b, a);`);
    });

    it('writes the expressions of the code as they are, a cast and a comment included', () => {
      const code = `${IMPORT}const result = msg({ id: 'a' })\`\${(user as User).name} \${/* total */ count!}\`;`;

      expect(translate(code, { a: '{count} / {user_name}' }).split('\n')[1]).toBe('const result = ((_0, _1) => `${_1} / ${_0}`)((user as User).name, count!);');
    });

    it('writes the characters a template literal cannot hold as they are', () => {
      const text = 'a ` b ${c} d \\ e \\n f $ g $$ h {i} \\{ \r\n j \n k \u2028 l';
      const escapedText = text.replaceAll('\\', '\\\\').replaceAll('{', '\\{').replaceAll('}', '\\}');
      const output = translate(`${IMPORT}const result = msg({ id: 'a' })\`Hello\`;`, { a: escapedText });

      expect(run(output)).toBe(text);
      expect(output).toContain('\\`');
      expect(output).toContain('\\${c}');
      expect(output).toContain('\\\\');
      expect(output).toContain('\\r');
    });

    it('writes the characters of the catalog the translation escapes as plain text', () => {
      const output = translate(`${IMPORT}const result = msg({ id: 'a' })\`Hello\`;`, { a: 'Usa \\{graffe\\} e \\<tag> e \\\\' });

      expect(run(output)).toBe('Usa {graffe} e <tag> e \\');
    });

    it('goes on from a statement before it which does not end with ;, whatever the replacement starts with', () => {
      const code = `${IMPORT}let result = 1\nmsg({ id: 'a' })\`Hi \${x}\`.trim()\nmsg({ id: 'b' })\`\${y} Hello \${x}\`.trim()\nresult = x + y`;
      const output = translate(code, { a: 'Ciao {x}', b: '{x} Ciao {y}' });

      expect(output).toBe(`${IMPORT}let result = 1\n;\`Ciao \${x}\`.trim()\n;((_0, _1) => \`\${_1} Ciao \${_0}\`)(y, x).trim()\nresult = x + y`);
      expect(run(output, { x: 'X', y: 'Y' })).toBe('XY');
    });

    it('is the one of the module, whatever the name msg is imported under', () => {
      expect(translate('import { msg as t } from \'@xaendar/i18n\';\nconst result = t({ id: \'a\' })`Hello ${n}`;', { a: 'Ciao {n}' })).toBe('import { msg as t } from \'@xaendar/i18n\';\nconst result = `Ciao ${n}`;');
      expect(translate('import * as i18n from \'@xaendar/i18n\';\nconst result = i18n.msg({ id: \'a\' })`Hello ${n}` + i18n.msg({ id: \'b\' })`Bye`;', { a: 'Ciao {n}', b: 'Addio' })).toBe('import * as i18n from \'@xaendar/i18n\';\nconst result = `Ciao ${n}` + `Addio`;');
    });

    it('is the one of a module of any kind, as a transpiler writes it', () => {
      const code = 'import { msg } from "@xaendar/i18n";\nexport const hello = (name) => msg({ id: "hello" })`Hello, ${name}!`;\n';

      for (const fileName of ['a.ts', 'a.mts', 'a.cts', 'a.tsx', 'a.js', 'a.mjs', 'a.cjs', 'a.jsx']) {
        expect(transform(code, { locale: 'it', catalog: { hello: 'Ciao, {name}!' } }, fileName).result!.code).toBe('import { msg } from "@xaendar/i18n";\nexport const hello = (name) => `Ciao, ${name}!`;\n');
      }
    });

    it('leaves the import of msg, which the bundler drops once nothing uses it', () => {
      expect(translate(`${IMPORT}const result = msg({ id: 'a' })\`Hello\`;`, { a: 'Ciao' }).startsWith(IMPORT)).toBe(true);
    });
  });

  describe('the errors', () => {
    it('rejects a translation that is not valid, naming every problem and pointing at the msg', () => {
      const code = `${IMPORT}const a = msg({ id: 'a' })\`Hello, \${name}!\`;`;
      let error: (Error & { cause?: { start: number; end: number } }) | undefined;
      try {
        transform(code, { locale: 'it', catalog: { a: 'Ciao, {nome}! <1>x</1>' } });
      } catch (thrown) {
        error = thrown as Error & { cause?: { start: number; end: number } };
      }

      expect(error!.message).toContain('The translation of the message "a" in the catalog of "it" is not valid:');
      expect(error!.message).toContain('{nome}');
      expect(error!.message).toContain('<1>');
      expect(error!.message).toContain('Hello, {name}!');
      expect(code.slice(error!.cause!.start, error!.cause!.end)).toBe('msg({ id: \'a\' })`Hello, ${name}!`');
    });

    it('rejects a translation that is a plural or a select: a message of code is plain text', () => {
      const code = `${IMPORT}const a = msg({ id: 'a' })\`Hello, \${count}\`;`;

      expect(() => transform(code, { locale: 'it', catalog: { a: '{count, plural, one {Uno} other {{count}}}' } })).toThrow('is not valid');
    });

    it('rejects an entry of the catalog that is not a text', () => {
      expect(() => transform(`${IMPORT}msg({ id: 'a' })\`Hello\`;`, { locale: 'it', catalog: { a: 1 } })).toThrow('The translation of the message "a" is a text in the catalog of "it"');
    });

    it('rejects options that are not valid, as the transform of the templates does', () => {
      expect(() => transform(`${IMPORT}msg\`Hello\``, {})).toThrow('The locale of @xaendar/i18n is a BCP 47 tag');
      expect(() => transform(`${IMPORT}msg\`Hello\``, { locale: 'it', colour: 1 })).toThrow('@xaendar/i18n reads no option "colour"');
    });

    it('rejects a msg with options that are not static, whether or not it has a translation', () => {
      expect(() => transform(`${IMPORT}const a = msg({ id })\`Hello\`;`, { locale: 'it', catalog: { a: 'x' } })).toThrow('The options of msg are written as name');
    });
  });

  describe('the source map', () => {
    it('maps the code after a replacement back to its line, whatever the lines the translation takes', () => {
      const code = `${IMPORT}const a = 1;\nconst b = msg({ id: 'a' })\`Hello\`;\nconst afterOne = 2;\nconst c = msg({ id: 'b' })\`Bye\`;\nconst afterTwo = 3;\n`;
      const { result } = transform(code, { locale: 'it', catalog: { a: 'Ciao\nsu più\nrighe', b: 'Addio' } }, 'src/a.ts');
      const map = result!.map!;

      expect(result!.code).toContain('const b = `Ciao\nsu più\nrighe`;\nconst afterOne');
      expect(map.version).toBe(3);
      expect(map.sources).toEqual(['src/a.ts']);
      expect(map.sourcesContent).toEqual([code]);
      expect(original(map, result!.code, 'const a')).toEqual({ line: 1, column: 0 });
      expect(original(map, result!.code, 'afterOne')).toEqual({ line: 3, column: 6 });
      expect(original(map, result!.code, 'afterTwo')).toEqual({ line: 5, column: 6 });
      expect(original(map, result!.code, '`Addio`').line).toBe(4);
      expect(original(map, result!.code, 'const c')).toEqual({ line: 4, column: 0 });
    });

    it('maps the code of an arrow function to the msg it replaces', () => {
      const code = `${IMPORT}const a = 1;\nconst b = msg({ id: 'a' })\`\${x} \${y}\`;`;
      const { result } = transform(code, { locale: 'it', catalog: { a: '{y} {x}' } });

      expect(original(result!.map!, result!.code, '((_0')).toEqual({ line: 2, column: 10 });
    });
  });
});

describe('the transform of the messages of code for a build holding every locale', () => {
  const RUNTIME = { mode: 'runtime', sourceLocale: 'en' };
  const HELPER = '\nimport { _translateExact } from "@xaendar/i18n";\n';

  it('writes the call looking the message up, with its text and its interpolations, the import at the end of the module', () => {
    const { result, warnings } = transform(`${IMPORT}const hi = (name) => msg({ id: 'hi' })\`Hello, \${name}!\`;\nconst save = () => msg({ id: 'save' })\`Save\`;`, RUNTIME);

    expect(result!.code).toBe(`${IMPORT}const hi = (name) => _translateExact("hi", ["Hello, ",["name"],"!"], [name]);\nconst save = () => _translateExact("save", "Save");${HELPER}`);
    expect(warnings).toEqual([]);
  });

  it('gives each interpolation once, in the order they are written, a repeated one and a list too', () => {
    const { result } = transform(`${IMPORT}const f = () => msg({ id: 'a' })\`\${next()} \${next()} \${a, b}\`;`, RUNTIME);

    expect(result!.code).toContain('[["next"]," ",["next"]," ",["INTERPOLATION"]], [next(), next(), (a, b)])');
  });

  it('keeps the whitespace and the escapes of the text as the code writes them', () => {
    expect(transform(`${IMPORT}const f = () => msg({ id: 'a' })\`  It\\'s {here}\\n \`;`, RUNTIME).result!.code).toContain('_translateExact("a", "  It\'s {here}\\n ")');
  });

  it('names the import with a name the module has not', () => {
    const { result } = transform(`${IMPORT}const _translateExact = 1, __translateExact = 2;\nconst f = () => msg({ id: 'a' })\`Save\`;`, RUNTIME);

    expect(result!.code).toContain('___translateExact("a", "Save")');
    expect(result!.code).toContain('import { _translateExact as ___translateExact } from "@xaendar/i18n";');
  });

  it('maps the code after a message to where it was written', () => {
    const code = `${IMPORT}const f = () => msg({ id: 'a' })\`Save\`; const after = 1;`;
    const { result } = transform(code, RUNTIME);

    expect(original(result!.map!, result!.code, 'after')).toEqual({ line: 1, column: code.split('\n')[1].indexOf('after') });
  });

  it('warns of a message evaluated once when the module is loaded, at its span, and writes its lookup all the same', () => {
    const code = `${IMPORT}const title = msg({ id: 'a' })\`Title\`;`;
    const { result, warnings } = transform(code, RUNTIME);

    expect(result!.code).toContain('const title = _translateExact("a", "Title");');
    expect(warnings).toEqual([{ message: expect.stringContaining('This msg is evaluated once, when its module is loaded') as string, span: { start: code.indexOf('msg({'), end: code.length - 1 } }]);
  });

  it('checks each message against every catalog', () => {
    const code = `${IMPORT}const f = (name) => msg({ id: 'a' })\`Hello, \${name}!\`;`;

    expect(transform(code, { ...RUNTIME, catalogs: { it: { a: 'Ciao, {name}!' }, fr: {} } }).warnings.map(({ message }) => message)).toEqual([expect.stringContaining('No translation of the message "a" in the catalog of "fr": its text stays the one of the code')]);
    expect(() => transform(code, { ...RUNTIME, catalogs: { fr: {} }, missing: 'error' })).toThrow('in the catalog of "fr"');
    expect(() => transform(code, { ...RUNTIME, catalogs: { fr: { a: 'Salut, {nom}' } } })).toThrow('is not valid');
  });

  it('leaves a module without messages alone', () => {
    expect(transform(`${IMPORT}const a = 1;`, RUNTIME).result).toBeUndefined();
    expect(transform('const a = 1;', RUNTIME).result).toBeUndefined();
  });
});
