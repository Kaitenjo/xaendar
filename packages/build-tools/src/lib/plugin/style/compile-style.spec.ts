import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import { toPosixPath } from '../../utils/path/path.utils';
import { compileStyle, findStyleErrorFile } from './compile-style';

function createHost(readFileResult: string | undefined): NodeCompilerHost {
  return {
    readFile: () => readFileResult
  } as unknown as NodeCompilerHost;
}

describe('compileStyle()', () => {
  it('compiles a .css file, stripping comments and trimming the result', async () => {
    const host = createHost('  /* header comment */\n.button { color: red; } /* trailing */  ');

    const result = await compileStyle('/src/button.css', host);

    expect(result).toEqual({
      cssText: '.button { color: red; }',
      dependencyPaths: ['/src/button.css']
    });
  });

  it.each([
    ['a string', '.a::before { content: "/*"; } .b { color: red; } /* c */', '.a::before { content: "/*"; } .b { color: red; }'],
    ['a string holding its quote escaped', '.a::before { content: \'\\\'/*\'; } /* c */.b {}', '.a::before { content: \'\\\'/*\'; } .b {}'],
    ['a string ended by its line', '.a { content: "a\n/* c */.b {}', '.a { content: "a\n.b {}'],
    ['an unquoted URL', '.a { background: url(http://a.b/*c.png); } /* c */.b {}', '.a { background: url(http://a.b/*c.png); } .b {}'],
    ['an unquoted URL in upper case, its ) escaped', '.a { background: URL( a\\)/*b.png); }/* c */', '.a { background: URL( a\\)/*b.png); }'],
    ['a quoted URL', '.a { background: url( "/*.png" ); }/* c */', '.a { background: url( "/*.png" ); }'],
    ['an escape', '.a\\"/* c */ {}', '.a\\" {}']
  ])('keeps a comment opening in %s, removing the comments after it', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it.each([
    ['an escaped CRLF', '.a::before { content: "a\\\r\n/* b */"; }/* c */', '.a::before { content: "a\\\n/* b */"; }'],
    ['an escaped form feed', '.a::before { content: "a\\\f/* b */"; }/* c */', '.a::before { content: "a\\\n/* b */"; }'],
    ['a hexadecimal escape followed by its line break', '.a::before { content: "\\2014\n/* b */"; }/* c */', '.a::before { content: "\\2014\n/* b */"; }'],
    ['a hexadecimal escape of six digits followed by its CRLF', '.a::before { content: "\\00002A\r\n/* b */"; }/* c */', '.a::before { content: "\\00002A\n/* b */"; }']
  ])('reads a string going on past %s, its line breaks read as \\n', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it('ends a string at a line break after a hexadecimal escape followed by a character', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a { content: "\\2014x\n/* b */.c {}'))).cssText).toBe('.a { content: "\\2014x\n.c {}');
    expect((await compileStyle('/src/a.css', createHost('.a { content: "\\2014'))).cssText).toBe('.a { content: "\\2014');
  });

  it.each([
    ['two dimensions', '.a { margin: 1px/**/2px; }', '.a { margin: 1px/**/2px; }'],
    ['two names', '.a { b: c/* d */e; }', '.a { b: c/**/e; }'],
    ['a name and a URL', '.a { b: c/* d */url(e); }', '.a { b: c/**/url(e); }'],
    ['a name and a (', '.a { b: c/* d */(e); }', '.a { b: c/**/(e); }'],
    ['a number and a %', '.a { b: 1/* d */%; }', '.a { b: 1/**/%; }'],
    ['a # and a name', '.a { b: #/* d */c; }', '.a { b: #/**/c; }'],
    ['a . and a number', '.a { b: ./* d */5; }', '.a { b: ./**/5; }'],
    ['a / and a *', '.a { b: //* d */*; }', '.a { b: //**/*; }'],
    ['a name and an escape', '.a/* d */\\62 {}', '.a/**/\\62 {}'],
    ['two names, through two comments', '.a { b: c/* d *//* e */f; }', '.a { b: c/**/f; }']
  ])('keeps a comment empty between %s, which its removal would join', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it('removes a comment between tokens its removal does not join', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a/* b */.c, .d/* e */ .f { g: h/* i */; }'))).cssText).toBe('.a.c, .d .f { g: h; }');
    expect((await compileStyle('/src/a.css', createHost('.a {}/* b */'))).cssText).toBe('.a {}');
    expect((await compileStyle('/src/a.css', createHost('.a { b: c/* d'))).cssText).toBe('.a { b: c');
  });

  it('reads the comments in the argument of a function named otherwise than url, and a comment never closed to the end', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a { b: my-url(/* c */1); } .b {} /* c'))).cssText).toBe('.a { b: my-url(1); } .b {}');
    expect((await compileStyle('/src/a.css', createHost('.a { b: url('))).cssText).toBe('.a { b: url(');
    expect((await compileStyle('/src/a.css', createHost('url(/*.png)'))).cssText).toBe('url(/*.png)');
    expect((await compileStyle('/src/a.css', createHost('.a { b: "\\'))).cssText).toBe('.a { b: "\\');
  });

  it('returns undefined cssText when the stylesheet file could not be read', async () => {
    const host = createHost(undefined);

    const result = await compileStyle('/src/missing.css', host);

    expect(result).toEqual({
      cssText: undefined,
      dependencyPaths: ['/src/missing.css']
    });
  });

  it('compiles a .scss file with Sass, stripping the comments it keeps', async () => {
    const host = createHost('/* header */\n$color: red;\n.button { color: $color; }');

    const result = await compileStyle('/src/button.scss', host);

    expect(result.cssText).toBe('.button {\n  color: red;\n}');
  });

  it('compiles a .sass file with the indented syntax', async () => {
    const host = createHost('$color: red\n.button\n  color: $color\n');

    const result = await compileStyle('/src/button.sass', host);

    expect(result.cssText).toBe('.button {\n  color: red;\n}');
  });

  it('compiles a .less file with Less', async () => {
    const host = createHost('@color: red;\n.button { color: @color; }');

    const result = await compileStyle('/src/button.less', host);

    expect(result).toEqual({
      cssText: '.button {\n  color: red;\n}',
      dependencyPaths: ['/src/button.less']
    });
  });

  it('throws for an unsupported stylesheet extension', async () => {
    const host = createHost('body {}');

    await expect(compileStyle('/src/button.styl', host))
      .rejects.toThrow('Unsupported stylesheet extension ".styl" for /src/button.styl.');
  });

  it('throws with a "(none)" placeholder when the entry path has no extension', async () => {
    const host = createHost('body {}');

    await expect(compileStyle('/src/button', host))
      .rejects.toThrow('Unsupported stylesheet extension "(none)" for /src/button.');
  });
});

describe('findStyleErrorFile()', () => {
  it('finds the file a Sass or a Less error points at, a file the stylesheet imports included', async () => {
    const dir = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-style-error-'))));
    try {
      writeFileSync(`${dir}/_part.scss`, '.x { color: $missing; }');
      writeFileSync(`${dir}/main.scss`, '@use "part";');
      writeFileSync(`${dir}/part.less`, '.x { color: @missing; }');
      writeFileSync(`${dir}/main.less`, '@import "part.less";');
      const host = new NodeCompilerHost();

      expect(findStyleErrorFile(await compileStyle(`${dir}/main.scss`, host).catch(error => error))).toBe(`${dir}/_part.scss`);
      expect(findStyleErrorFile(await compileStyle(`${dir}/main.less`, host).catch(error => error))).toBe(`${dir}/part.less`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('finds no file for an error naming none', () => {
    expect(findStyleErrorFile(new Error('Unsupported'))).toBeUndefined();
    expect(findStyleErrorFile(null)).toBeUndefined();
    expect(findStyleErrorFile({ span: {} })).toBeUndefined();
    expect(findStyleErrorFile({ span: { url: new URL('https://example.com/a.scss') } })).toBeUndefined();
  });
});
