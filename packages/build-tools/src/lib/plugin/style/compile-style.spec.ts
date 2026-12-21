import { describe, expect, it } from 'vitest';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import { compileStyle } from './compile-style';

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
    ['two names, through two comments', '.a { b: c/* d *//* e */f; }', '.a { b: c/**/f; }'],
    ['a number and a number starting with a .', '.a { b: 0/* d */.5em; }', '.a { b: 0/**/.5em; }'],
    ['a - and a number starting with a .', '.a { b: -/* d */.5; }', '.a { b: -/**/.5; }'],
    ['a dimension and a number starting with a +', '.a { b: 1e/* d */+5; }', '.a { b: 1e/**/+5; }'],
    ['a dimension and a number starting with +.', '.a { b: 1e/* d */+.5; }', '.a { b: 1e/**/+.5; }'],
    ['a name ending in an escape and a name', '.a\\:/* d */b {}', '.a\\:/**/b {}'],
    ['a name ending in a hexadecimal escape and a name', '.a\\31/* d */b {}', '.a\\31/**/b {}'],
    ['a name ending in a hexadecimal escape, with the whitespace ending it, and a name', '.a\\31 /* d */b {}', '.a\\31 /**/b {}'],
    ['a name ending in a hexadecimal escape of six digits, with the CRLF ending it, and a name', '.a\\000031\r\n/* d */b {}', '.a\\000031\n/**/b {}'],
    ['a name ending in an escape and a name, through two comments', '.a\\:/* d *//* e */b {}', '.a\\:/**/b {}'],
    ['a name ending in an escape and a number starting with a ., then two names', '.a\\:/* d */.5 { b: c/* e */f }', '.a\\:/**/.5 { b: c/**/f }']
  ])('keeps a comment empty between %s, which its removal would join', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it.each([
    ['a hexadecimal escape and the whitespace that would end it', '.\\31/* one */ .b{color:red}', '.\\31/**/ .b{color:red}'],
    ['a hexadecimal escape and the line break that would end it', 'a{margin:\\31/**/\n2px}', 'a{margin:\\31/**/\n2px}'],
    ['a hexadecimal escape of six digits and a tab, through two comments', '.a\\000031/* b *//* c */\t.d {}', '.a\\000031/**/\t.d {}'],
    ['a < and the rest of a <!--', 'a{x:</**/!--}', 'a{x:</**/!--}'],
    ['a <! and the rest of a <!--', 'a{x:<!/* b */--}', 'a{x:<!/**/--}'],
    ['a -- and the > of a -->', 'a{x: --/* b */>}', 'a{x: --/**/>}'],
    ['the two characters of a match operator', '[a~/* b */=b], [a|/**/=b], [a^/**/=b], [a$/**/=b], [a*/**/=b] {}', '[a~/**/=b], [a|/**/=b], [a^/**/=b], [a$/**/=b], [a*/**/=b] {}'],
    ['the two characters of a column combinator', 'a |/* b */| b {}', 'a |/**/| b {}']
  ])('keeps a comment empty between %s', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it('removes a comment after an escape that is not a hexadecimal one, or one its whitespace ended, before a whitespace', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a\\g/* b */ .c, .d\\31 /* e */ .f, .g\\31/* h */{}'))).cssText).toBe('.a\\g .c, .d\\31  .f, .g\\31{}');
    expect((await compileStyle('/src/a.css', createHost('.a\\31/* b */'))).cssText).toBe('.a\\31');
  });

  it.each([
    ['its u escaped', 'a{background:\\url(a/*b*/c)}'],
    ['its r escaped by a hexadecimal escape', 'a{background:u\\72l(a/*b*/c)}'],
    ['its l escaped by a hexadecimal escape ended by a space', 'a{background:ur\\6c (a/*b*/c)}'],
    ['every letter escaped, in upper case', 'a{background:\\55\\000052 \\4C(a/*b*/c)}'],
    ['a <!-- before it', 'a{x:<!--url(a/*b*/c)}'],
    ['a line break after a \\ before it', 'a{x:\\\nurl(a/*b*/c)}']
  ])('keeps a comment opening in an unquoted URL whose name is written with %s', async (_, css) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(css);
  });

  it.each([
    ['a hash', 'a{x:#url(a")/*c*/")}', 'a{x:#url(a")/*c*/")}'],
    ['an at-keyword', 'a{x:@url(a")/*c*/")}', 'a{x:@url(a")/*c*/")}'],
    ['a name going on after an escape', 'a{x:a\\:url(a")/*c*/")}', 'a{x:a\\:url(a")/*c*/")}'],
    ['a name holding the escape of another letter', 'a{x:u\\73l(a/*c*/ b)}', 'a{x:u\\73l(a b)}'],
    ['a name holding the escape of no character', 'a{x:url\\110000(a/*c*/ b), \\0url(c/*d*/ e)}', 'a{x:url\\110000(a b), \\0url(c e)}'],
    ['a name ended by a \\ ending the stylesheet', 'a{x:url\\', 'a{x:url\\']
  ])('reads as code, strings and comments included, what follows a url( that is the end of %s', async (_, css, cssText) => {
    expect((await compileStyle('/src/a.css', createHost(css))).cssText).toBe(cssText);
  });

  it('removes a comment between tokens its removal does not join', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a/* b */.c, .d/* e */ .f { g: h/* i */; }'))).cssText).toBe('.a.c, .d .f { g: h; }');
    expect((await compileStyle('/src/a.css', createHost('.a {}/* b */'))).cssText).toBe('.a {}');
    expect((await compileStyle('/src/a.css', createHost('.a { b: c/* d'))).cssText).toBe('.a { b: c');
    expect((await compileStyle('/src/a.css', createHost('.a/* b */+.c, .d/* e */.e5 { f: 1/* g */ .5 +/* h */ 2; }'))).cssText).toBe('.a+.c, .d.e5 { f: 1 .5 + 2; }');
  });

  it('removes a comment after an escape followed by whitespace, or by a token its removal does not join', async () => {
    expect((await compileStyle('/src/a.css', createHost('.a\\: /* b */c, .d\\31  /* e */f, .g\\:/* h */ {}'))).cssText).toBe('.a\\: c, .d\\31  f, .g\\: {}');
    expect((await compileStyle('/src/a.css', createHost('.a\\:/* b *//* c */ d, .e\\: f/* g */:hover {}'))).cssText).toBe('.a\\: d, .e\\: f:hover {}');
    expect((await compileStyle('/src/a.css', createHost('.a { b: c\\'))).cssText).toBe('.a { b: c\\');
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
