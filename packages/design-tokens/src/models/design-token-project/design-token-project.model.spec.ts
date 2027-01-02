import { rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../internals/src/testing/time-growth.testing';
import type { DesignTokenProjectOptions } from '../../types/design-token-project-options.type';
import { createTemporaryProject } from '../../testing/temporary-project.testing';
import { DesignTokenProject } from './design-token-project.model';

describe('DesignTokenProject', () => {
  /**
   * Checks a stylesheet of a project, whose tokens are in `tokens.css`.
   *
   * @param css - The stylesheet.
   * @param tokens - The text of `tokens.css`.
   * @param files - The other files.
   * @returns The messages, each after the text it is about.
   */
  function check(css: string, tokens = ':root { --app-accent: red; --app-surface: white }', files: Readonly<Record<string, string>> = {}): string[] {
    const dir = createTemporaryProject({ 'tokens.css': tokens, 'a.css': css, ...files });
    return new DesignTokenProject({ dir, tokens: ['tokens.css'] }).getWarnings(`${dir}/a.css`).map(({ span, message }) => `${css.slice(span.start, span.end)} | ${message}`);
  }

  it('finds a name nothing declares, read without another value', () => {
    expect(check('a { color: var(--app-acent); gap: var(--none); margin: var(--app-accent) }')).toEqual([
      '--app-acent | Nothing declares --app-acent, and var() gives no other value: the declaration reading it has no effect. Did you mean --app-accent?',
      '--none | Nothing declares --none, and var() gives no other value: the declaration reading it has no effect.'
    ]);
    // Any name declared can be the one meant, not only a token
    expect(check('a { --card-gap: 1px; gap: var(--crad-gap) }')[0]).toContain('Did you mean --card-gap?');
  });

  it('finds a token written wrong even with another value, and leaves any other name alone', () => {
    expect(check('a { color: var(--app-acent, red); gap: var(--card-gap, 1px) }')).toEqual(['--app-acent | Nothing declares --app-acent: var() always gives its other value. Did you mean --app-accent?']);
  });

  it('takes for a token a name @property alone gives a value', () => {
    expect(check('a { x: var(--app-raduis, 0) var(--app-radius) }', '@property --app-radius { syntax: "<length>"; inherits: true; initial-value: 8px }')).toEqual(['--app-raduis | Nothing declares --app-raduis: var() always gives its other value. Did you mean --app-radius?']);
  });

  it('knows the names declared by a stylesheet of the project, a template, a script, a package, or made by an interpolation', () => {
    expect(check('a { x: var(--a) var(--b) var(--c) var(--d) var(--e-1) var(--f) var(--g) var(--h) }', undefined, {
      'b.scss': 'b { --a: 1; --e-#{$i}: 2 }',
      'b.html': '<x-a style.--b="{ 1 }"></x-a>',
      'b.ts': 'import "@acme/ui/ui.css"; import "./none.css"; el.style.setProperty("--c", "1"); /** @cssprop --d - The gap. */',
      'c.ts': 'import "@acme/ui/ui.css"',
      'c.css': '@property --f { syntax: "*" }',
      'node_modules/@acme/ui/package.json': '{ "name": "@acme/ui" }',
      'node_modules/@acme/ui/ui.css': '@import "./more.css"; b { --g: 1 }',
      'node_modules/@acme/ui/more.css': '@import "./ui.css"; b { --h: 1 }'
    })).toEqual([]);
  });

  it('knows the names an interpolation of Sass wholly makes, whose mixin is in another file', () => {
    expect(check('a { x: var(--a) var(--b-1) var(--none) }', undefined, {
      'mixin.scss': '@mixin vars($map) { @each $name, $value in $map { #{$name}: #{$value} } }',
      'a.scss': 'a { @include vars((\'--a\': 1)); @include sizes(\'--b\') }'
    })).toEqual(['--none | Nothing declares --none, and var() gives no other value: the declaration reading it has no effect.']);
  });

  it('knows the names starting as the ones an interpolation makes, whichever they are', () => {
    expect(check('a { x: var(--a-1) var(--b-c-1) var(--b) var(--d-1) var(--e) }', undefined, {
      'a.scss': 'a { --d-#{$i}: 1; --b-c-#{$i}: 1; --b-#{$i}: 1; --a-#{$i}: 1 }'
    }).map(message => message.split(' ')[0])).toEqual(['--b', '--e']);
  });

  it('knows the parameters of a @function where it reads them', () => {
    expect(check('@function --shadow(--tint, --size: 2px) { result: 0 var(--size) 4px var(--tint) }')).toEqual([]);
  });

  it('knows the names given with the syntax of Svelte and of Astro, or made by an addition', () => {
    expect(check('a { x: var(--a) var(--b) var(--c-1) }', undefined, {
      'a.svelte': '<Slider --a="1" />',
      'b.astro': '<style define:vars={{ b }}></style>',
      'c.ts': 'el.style.setProperty("--c-" + step, "1")'
    })).toEqual([]);
  });

  it('finds a value given to a name nothing reads which is a token written wrong', () => {
    const template = '<p style.--app-acent="{ 1 }" style.--app-surfce="{ 1 }" style.--card-gap="{ 1 }"></p>';
    const dir = createTemporaryProject({ 'tokens.css': ':root { --app-accent: red; --app-surface: white }', 'a.html': template, 'b.css': 'a { x: var(--app-surfce) }' });

    expect(new DesignTokenProject({ dir, tokens: ['tokens.css'] }).getWarnings(`${dir}/a.html`)).toEqual([
      { span: { start: 9, end: 20 }, message: 'Nothing reads --app-acent: the value given to it has no effect. Did you mean --app-accent?', suggestion: '--app-accent' }
    ]);
  });

  describe('for the stylesheet of the tokens', () => {
    /**
     * Checks the stylesheet of the tokens.
     *
     * @param tokens - The stylesheet.
     * @param css - Another stylesheet.
     * @returns The messages.
     */
    function checkTokens(tokens: string, css = 'a { x: var(--a) var(--b) }'): string[] {
      const dir = createTemporaryProject({ 'tokens.css': tokens, 'a.css': css });
      return new DesignTokenProject({ dir, tokens: ['tokens.css'] }).getWarnings(`${dir}/tokens.css`).map(({ message }) => message);
    }

    it('finds a token a theme alone declares, read without another value', () => {
      const themed = ':root { --a: 1 } [data-theme="dark"] { --a: 2; --b: 1; --b: 2 }';

      expect(checkTokens(themed)).toEqual(['--b has a value only under [data-theme="dark"]: elsewhere the declarations reading it have no effect. Declare it in :root too.']);
      expect(checkTokens(themed, 'a { x: var(--b, 1) }')).toEqual([]);
      expect(checkTokens(themed, 'a { --b: 1; x: var(--b) }')).toEqual([]);
      expect(checkTokens(`${themed} @property --b { syntax: "*" }`)).toEqual([]);
    });

    it('takes the initial value of a registered token for the one of the page, which a theme changes', () => {
      expect(checkTokens('@property --a { syntax: "*"; initial-value: 1 } .dark { --a: 2; --b: 3 }')).toEqual([expect.stringMatching(/^--b has a value only under \.dark/)]);
    });

    it('takes for no theme a rule changing a token that does not inherit', () => {
      expect(checkTokens('@property --a { syntax: "*"; inherits: false; initial-value: 1 } .spinner { --a: 2; --b: 3; x: var(--b) }')).toEqual([]);
    });

    it.each([':where(html)', ':where(:root)', ':is(:root, :host)', 'html:root'])('takes %s for no theme', selector => {
      expect(checkTokens(`${selector} { --a: 1; --b: 2 } .dark { --a: 3 }`)).toEqual([]);
    });

    it('reads no theme in a comment', () => {
      expect(checkTokens(':root /* light */ { --a: 1; --b: 2 } .dark { --a: 3 }', 'a { x: var(--b) }')).toEqual([]);
    });

    it('takes no selector declaring names of its own for a theme, and accepts a token every theme declares', () => {
      expect(checkTokens(':root { --a: 1 } .card { --b: 1 }')).toEqual([]);
      expect(checkTokens('.dark { --a: 1; --b: 2 } .light { --a: 1; --b: 2 }')).toEqual([]);
    });

    it('finds thousands of tokens of one theme, whose selector is long, in a time growing with their number', () => {
      const checkMany = (length: number): string[] => {
        const names = Array.from({ length }, (_, i) => `--b-${i}`);
        return checkTokens(`:root { --a: 1 } ${'.a, '.repeat(length * 2)}.dark { --a: 2; ${names.map(name => `${name}: var(${name});`).join(' ')} }`);
      };
      const messages = checkMany(5000);

      expect(messages).toHaveLength(5000);
      expect(messages[0].length).toBeLessThan(400);
      expect(isLinear(checkMany, 625)).toBe(true);
    });

    it('finds a color registered with @property whose value is a light-dark()', () => {
      expect(checkTokens('@property --a { syntax: "<color>" } @property --b { syntax: "*" } :root { --a: light-dark(red, blue); --b: light-dark(red, blue) }')).toEqual([expect.stringMatching(/^--a is registered as a color with @property/)]);
    });
  });

  it('finds a name written wrong among hundreds of unknown ones, in a project with thousands of tokens', () => {
    const names = Array.from({ length: 3000 }, (_, i) => `--app-surface-${i}-text`);

    expect(check(`a { ${names.slice(0, 500).map(name => `x: var(${name.replace('app', 'other')}, 1);`).join(' ')} y: var(--app-surfcae-7-text, 1) }`, `:root { ${names.map(name => `${name}: 1;`).join(' ')} }`)).toEqual([
      '--app-surfcae-7-text | Nothing declares --app-surfcae-7-text: var() always gives its other value. Did you mean --app-surface-7-text?'
    ]);
  });

  it.each([
    ['as many unknown names as tokens', 5000, 1],
    ['unknown names and tokens of thousands of characters', 2, 5000]
  ])('compares a limited number of characters to look for what is meant by %s', (_case, count, length) => {
    const names = Array.from({ length: count }, (_, i) => String(10_000 + i).repeat(length));
    const start = process.cpuUsage();
    const messages = check(`a { ${names.map(name => `x: var(--${name}-b);`).join(' ')} }`, `:root { ${names.map(name => `--${name}-a: 1;`).join(' ')} }`);

    expect(messages).toHaveLength(count);
    // About a second for the first case, against more than twenty for each one when nothing limits what is compared
    expect(process.cpuUsage(start).user / 1000).toBeLessThan(15_000);
  });

  it('gives the warnings of a file in its order', () => {
    expect(check('a { --app-c: light-dark(red, blue); x: var(--none) } @property --app-c { syntax: "<color>" }').map(message => message.split(' ')[0])).toEqual(['--app-c', '--none']);
  });

  it('tells the stylesheets of the tokens found, each once, and the missing ones', () => {
    const dir = createTemporaryProject({ 'tokens.css': '' });
    const project = new DesignTokenProject({ dir, tokens: ['tokens.css', './tokens.css', 'none.css'] });

    expect(project.tokenFiles).toEqual([`${dir}/tokens.css`]);
    expect(project.missingTokens).toEqual(['none.css']);
  });

  it('reads the files of the project, but the tests, what is installed or built, and the folders left out', () => {
    const dir = createTemporaryProject({ 'a.css': '', 'a.ts': '', 'a.spec.ts': '', 'a.d.ts': '', 'a.md': '', 'dist/a.css': '', 'node_modules/a/a.css': '', '.cache/a.css': '', 'out/a.css': '', 'src/out/a.css': '', 'src/b.css': '', 'src/storybook-static/a.css': '', 'build/a.css': '', 'src/build/a.css': '' });
    const list = (options: Partial<DesignTokenProjectOptions>): string[] => Array.from(new DesignTokenProject({ dir, tokens: [], ...options }).paths, path => path.slice(dir.length + 1)).sort();

    expect(list({ exclude: ['./out/', 'src/b.css', 'none'] })).toEqual(['a.css', 'a.ts', 'src/build/a.css', 'src/out/a.css']);
    // The top of each folder read holds the copy of a build, and a folder given is read wherever it is
    expect(list({ folders: ['src'], exclude: ['out', 'src/b.css'] })).toEqual(['a.css', 'a.ts', 'src/out/a.css']);
    expect(list({ folders: ['build', 'out'], exclude: ['out', 'src'] })).toEqual(['a.css', 'a.ts', 'build/a.css', 'out/a.css']);
  });

  it('reads a stylesheet left out which a file of the project imports', () => {
    const dir = createTemporaryProject({ 'a.css': '@import "./generated/a.css"; a { gap: var(--gap) var(--other) }', 'generated/a.css': ':root { --gap: 1px }', 'generated/b.css': ':root { --other: 1px }' });

    expect(new DesignTokenProject({ dir, tokens: [], exclude: ['generated'] }).getWarnings(`${dir}/a.css`).map(({ message }) => message)).toEqual([expect.stringContaining('--other')]);
  });

  it('warns about no file it does not read, whose own names it does not know, but for the stylesheets the project imports', () => {
    const css = ':host { --mine: 1px } a { gap: var(--mine) }';
    const dir = createTemporaryProject({ 'a.css': '@import "@acme/ui/ui.css";', 'dist/a.css': css, 'out/a.css': css, 'node_modules/@acme/ui/package.json': '{ "name": "@acme/ui" }', 'node_modules/@acme/ui/ui.css': 'a { gap: var(--none) }', 'node_modules/@acme/ui/other.css': css });
    const project = new DesignTokenProject({ dir, tokens: [], exclude: ['out'] });

    expect(['dist/a.css', 'out/a.css', 'node_modules/@acme/ui/other.css'].flatMap(path => project.getWarnings(`${dir}/${path}`))).toEqual([]);
    expect(project.getWarnings(`${dir}/node_modules/@acme/ui/ui.css`)).toHaveLength(1);

    writeFileSync(`${dir}/b.css`, `${css} b { gap: var(--none) }`);
    expect(project.getWarnings(`${dir}/b.css`)).toHaveLength(1);
  });

  it('reads the folders it is given besides its own, a file once, and takes one that cannot be read for empty', () => {
    const dir = createTemporaryProject({ 'app/a.css': '', 'app/lib/b.css': '', 'ui/c.css': '', 'ui/dist/d.css': '' });

    expect(Array.from(new DesignTokenProject({ dir: `${dir}/app`, tokens: [], folders: ['../ui', 'lib', '../none', 'a.css'] }).paths, path => path.slice(dir.length + 1)).sort()).toEqual(['app/a.css', 'app/lib/b.css', 'ui/c.css']);
  });

  it('gives the declarations of a token in the order of the cascade, whichever files are read first', () => {
    const dir = createTemporaryProject({
      'base.css': '@import "./palette.css"; @import "./more.css"; :root { --a: 3 }',
      'palette.css': ':root { --a: 1 }',
      'more.css': '@import "./base.css"; :root { --a: 2 }',
      'brand.css': '@import "./palette.css"; :root { --a: 4 }',
      'app.css': ':host { --a: 5 }'
    });
    const read = (...tokens: string[]): (string[] | undefined)[] => {
      const { variables } = new DesignTokenProject({ dir, tokens });
      return [variables.tokens, variables.declarations].map(names => names.get('--a')?.map(({ value }) => value));
    };

    expect(read('base.css', 'brand.css')).toEqual([['2', '3', '1', '4'], ['2', '3', '1', '4', '5']]);
    expect(read('palette.css', 'base.css')).toEqual([['1', '2', '3'], expect.arrayContaining(['5'])]);
  });

  it('follows the stylesheet a package gives to the language of each file', () => {
    const dir = createTemporaryProject({
      'a.css': '@import "ui";', 'b.scss': '@use "ui";',
      'node_modules/ui/package.json': '{ "exports": { "style": "./ui.css", "sass": "./ui.scss" } }', 'node_modules/ui/ui.css': ':root { --css: 1 }', 'node_modules/ui/ui.scss': ':root { --sass: 1 }'
    });

    expect(Array.from(new DesignTokenProject({ dir, tokens: [] }).variables.declarations.keys())).toEqual(['--css', '--sass']);
  });

  it.each([['pcss', ':root { --ink: red }'], ['postcss', ':root { --ink: red }'], ['sss', ':root\n  --ink: red'], ['styl', ':root\n  --ink red'], ['stylus', ':root\n  --ink red']])('reads the stylesheets of the other languages of Vite: .%s', (extension, text) => {
    const file = `theme.${extension}`;
    const dir = createTemporaryProject({ [file]: text, 'main.ts': `import './${file}';`, 'a.css': 'a { color: var(--ink); fill: var(--inkk, blue) }' });
    const project = new DesignTokenProject({ dir, tokens: [file] });

    expect(project.getWarnings(`${dir}/a.css`).map(({ suggestion }) => suggestion)).toEqual(['--ink']);
    expect(new DesignTokenProject({ dir, tokens: [] }).loads(`${dir}/${file}`)).toBe(true);
  });

  it('reads each file once, until it is told that it changed', () => {
    const dir = createTemporaryProject({ 'a.css': 'a { --a: 1 }' });
    const project = new DesignTokenProject({ dir, tokens: [] });
    const { variables } = project;
    writeFileSync(`${dir}/a.css`, 'a { --b: 1 }');

    expect(project.variables).toBe(variables);
    expect(project.readText(`${dir}/a.css`)).toBe('a { --b: 1 }');
    project.invalidate(`${dir}/a.css`);
    expect(Array.from(project.variables.declarations.keys())).toEqual(['--b']);

    writeFileSync(`${dir}/b.css`, 'a { --c: 1 }');
    project.invalidate(`${dir}/b.css`);
    expect(Array.from(project.variables.declarations.keys())).toEqual(['--b', '--c']);

    rmSync(`${dir}/a.css`);
    project.invalidate(`${dir}/a.css`);
    expect(Array.from(project.variables.declarations.keys())).toEqual(['--c']);

    writeFileSync(`${dir}/b.css`, 'a { --d: 1 }');
    project.invalidate(`${dir}/b.md`);
    expect(Array.from(project.variables.declarations.keys())).toEqual(['--c']);
    project.invalidate();
    expect(Array.from(project.variables.declarations.keys())).toEqual(['--d']);
  });

  it('keeps neither the texts it read, whole or by a value taken out of them, nor what it knows of a file deleted', () => {
    setFlagsFromString('--expose-gc');
    const collect: () => void = runInNewContext('gc');
    const measure = (): number => {
      collect();
      return process.memoryUsage().heapUsed / 1024 / 1024;
    };
    const filler = `/* ${'x'.repeat(100 * 1024)} */`;
    const dir = createTemporaryProject({});
    for (let i = 0; i < 200; i++) {
      writeFileSync(`${dir}/${i}.css`, `.a { --a-${i}: rgb(100 100 100 / 50%) }\n${filler}`);
    }

    const project = new DesignTokenProject({ dir, tokens: [] });
    const before = measure();

    expect(project.variables.declarations.size).toBe(200);
    expect(measure() - before).toBeLessThan(5);

    const read = project.readFile(`${dir}/0.css`);
    rmSync(`${dir}/0.css`);
    expect(project.readFile(`${dir}/0.css`)).toBe(read);
    project.invalidate(`${dir}/0.css`);
    expect(project.readFile(`${dir}/0.css`)).toBeUndefined();
  });

  it('leaves out a file removed since the files were listed, and gives no warning for one that cannot be read', () => {
    const dir = createTemporaryProject({ 'a.css': 'a { --a: 1 }', 'b.css': '' });
    const project = new DesignTokenProject({ dir, tokens: [] });
    expect(project.paths.size).toBe(2);
    rmSync(`${dir}/a.css`);

    expect(project.variables.declarations.size).toBe(0);
    expect(project.getWarnings(`${dir}/a.css`)).toEqual([]);
  });

  it('reads neither a link to a device or to a file of the system, which never end, nor a file larger than anyone writes', () => {
    const dir = createTemporaryProject({ 'a.css': 'a { --a: 1 }', 'large.css': 'a { --b: 1 }' });
    symlinkSync('/dev/zero', `${dir}/zero.css`);
    symlinkSync('/proc/self/status', `${dir}/system.css`);
    symlinkSync('a.css', `${dir}/link.css`);
    truncateSync(`${dir}/large.css`, 10 * 1024 * 1024 + 1);
    const project = new DesignTokenProject({ dir, tokens: ['zero.css'] });

    expect(Array.from(project.variables.declarations, ([name, declarations]) => [name, declarations.length])).toEqual([['--a', 2]]);
    expect(project.readText(`${dir}/zero.css`)).toBeUndefined();
    expect(project.readText(`${dir}/system.css`) ?? '').toBe('');
    expect(project.readText(`${dir}/large.css`)).toBeUndefined();
  });

  it('reads the unsaved text of a file open in an editor, and the one on the disk once it is closed', () => {
    const dir = createTemporaryProject({ 'a.css': 'a { --a: 1 }', 'b.css': 'a { --b: 1 }' });
    let unsaved: string | undefined = 'a { --c: 1 }';
    const project = new DesignTokenProject({ dir, tokens: [], readUnsaved: path => path.endsWith('/a.css') ? unsaved : undefined });
    const read = (): string[] => Array.from(project.variables.declarations.keys());

    expect(read()).toEqual(['--c', '--b']);
    expect(project.variables).toBe(project.variables);
    unsaved = '';
    expect(read()).toEqual(['--b']);
    unsaved = undefined;
    expect(read()).toEqual(['--a', '--b']);
  });

  it('tells whether the pages load a stylesheet: listed, or imported by another file', () => {
    const dir = createTemporaryProject({ 'tokens.css': '@import "./gaps.css";', 'gaps.css': '', 'main.ts': 'import \'./main.css\';', 'main.css': '', 'other.css': '' });
    const project = new DesignTokenProject({ dir, tokens: ['tokens.css'] });

    expect(['tokens', 'gaps', 'main', 'other'].filter(name => project.loads(`${dir}/${name}.css`))).toEqual(['tokens', 'gaps', 'main']);
  });
});
