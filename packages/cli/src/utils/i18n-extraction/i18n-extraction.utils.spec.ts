import { clearCompilerExtensionsCache } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadI18nTools } from '../i18n-tools/i18n-tools.utils';
import { extractProjectMessages, findSourceFiles } from './i18n-extraction.utils';

/**
 * Temporary folder holding the fixture projects.
 */
let root: string;

/**
 * Writes some files under the temporary folder, as JSON when they are not strings.
 *
 * @param files - The content of each file, by path relative to the temporary folder.
 */
function write(files: Record<string, unknown>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

/**
 * A component of the fixture projects.
 */
function component(name: string, templateUrl: string, extra = ''): string {
  return `import { WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: '${name}', templateUrl: '${templateUrl}' })\nexport class ${name.replaceAll('-', '')} {${extra}}\n`;
}

/**
 * The package of the messages as a project installs it: its module is the real one, built from the sources of the repository.
 */
const I18N_PACKAGE = {
  'node_modules/@xaendar/i18n/package.json': { name: '@xaendar/i18n', version: '1.0.0', xaendar: { compilerExtension: './compiler.js' } },
  'node_modules/@xaendar/i18n/compiler.js': 'export * from \'@xaendar/i18n/compiler\';\nexport { default } from \'@xaendar/i18n/compiler\';\n'
};

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-extract-i18n-')));
  const app = (files: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries({
    'package.json': { name: 'app', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'tsconfig.json': { compilerOptions: { target: 'esnext', experimentalDecorators: true }, include: ['src/**/*.ts'], exclude: ['**/*.spec.ts'] },
    ...I18N_PACKAGE,
    ...files
  }).map(([path, content]) => [`app/${path}`, content]));
  write(app({
    'src/home/home.xd.component.ts': component('app-home', './home.xd.component.html'),
    'src/home/home.xd.component.html': '<h1 i18n="|Shown on the home page@@home.title">Hello, { user.name }!</h1>\n<p i18n>Open the <a href="/x">settings</a> now</p>\n<button i18n.title="Verb|Closes the dialog" title="Close">Go</button>\n',
    'src/shop/cart.xd.component.ts': component('app-cart', './cart.xd.component.html'),
    'src/shop/cart.xd.component.html': '@plural (count) { @one { One item } @other { { count } items } }\n<p i18n="@@home.title">Hello, { user.name }!</p>',
    'src/shop/share.xd.component.ts': `${component('app-share-a', './cart.xd.component.html')}${component('app-share-b', './cart.xd.component.html').split('\n').slice(2).join('\n')}`,
    'src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const greet = (name: string) => msg`Welcome back, ${name}!`;\n',
    'src/plain.ts': 'export const answer = 42;\n',
    'src/locale.ts': 'import { setLocale } from \'@xaendar/i18n\';\nexport const start = () => setLocale(\'it\');\n',
    // A customized built-in element may render no template: it has no messages
    'src/button.xd.component.ts': 'import { WebComponent } from \'@xaendar/core\';\n\n@WebComponent({ selector: \'app-button\', extends: \'button\' })\nexport class AppButton extends HTMLButtonElement {}\n',
    'src/types.d.ts': 'declare const x: number;\n',
    'src/main.spec.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const x = msg`In a spec`;\n',
    'node_modules/other/index.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const x = msg`Installed`;\n',
    'src/.hidden/secret.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const x = msg`Hidden`;\n',
    'src/dist/out.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const x = msg`Built`;\n'
  }));
  write(Object.fromEntries(Object.entries({
    'package.json': { name: 'broken', dependencies: { '@xaendar/i18n': '^1.0.0' } },
    'tsconfig.json': { include: ['src/**/*.ts'] },
    ...I18N_PACKAGE,
    'src/a.xd.component.ts': component('app-a', './a.xd.component.html'),
    'src/a.xd.component.html': '<p i18n="@@same">One text</p>',
    'src/d.xd.component.ts': component('app-d', './d.xd.component.html'),
    'src/d.xd.component.html': '<p>@if (</p>',
    'src/b.xd.component.ts': component('app-b', './b.xd.component.html'),
    'src/b.xd.component.html': '<p i18n="@@same">Another text</p>',
    'src/e.xd.component.ts': component('app-e', './e.xd.component.html'),
    'src/e.xd.component.html': '<p i18n>   </p>',
    'src/f.xd.component.ts': component('app-f', './f.xd.component.html'),
    'src/f.xd.component.html': '@import { msg } from \'@xaendar/i18n\'\n<p i18n>A text</p>\n<p>{ msg`Another` }</p>',
    'src/c.xd.component.ts': component('app-c', './missing.xd.component.html'),
    'src/code.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const a = msg`a`;\nexport const b = msg({ id: 1 })`b`;\n',
    'src/clash.xd.component.ts': 'import { Property, WebComponent } from \'@xaendar/core\';\n\n@WebComponent({ selector: \'app-clash\', templateUrl: \'./a.xd.component.html\' })\nexport class Clash {\n  @Property(\'x\', { alias: \'b\' }) accessor a!: string;\n  @Property() accessor b!: string;\n}\n',
    'src/dynamic.xd.component.ts': 'import { WebComponent } from \'@xaendar/core\';\nconst url = \'./x\';\n@WebComponent({ selector: \'app-dynamic\', templateUrl: url })\nexport class Dynamic {}\n'
  }).map(([path, content]) => [`broken/${path}`, content])));
  write({ 'bare/package.json': { name: 'bare' }, 'bare/tsconfig.json': { include: ['src/**/*.ts'] }, 'bare/src/a.ts': 'export const a = 1;\n', 'empty/package.json': {} });
});

afterEach(() => {
  clearCompilerExtensionsCache();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('findSourceFiles()', () => {
  it('finds the modules the tsconfig.json includes, but the declarations and what is in node_modules, dist or a hidden folder', () => {
    expect(findSourceFiles(`${root}/app`).map(file => file.slice(root.length + 5))).toEqual([
      'src/button.xd.component.ts',
      'src/home/home.xd.component.ts',
      'src/locale.ts',
      'src/messages.ts',
      'src/plain.ts',
      'src/shop/cart.xd.component.ts',
      'src/shop/share.xd.component.ts'
    ]);
  });

  it('finds the modules the tsconfig.json includes outside the folder of the project', async () => {
    write({
      'shop/tsconfig.json': { include: ['src/**/*.ts', '../shared/**/*.ts'] },
      'shop/src/main.ts': 'export const answer = 42;\n',
      ...Object.fromEntries(Object.entries(I18N_PACKAGE).map(([path, content]) => [`shop/${path}`, content])),
      'shop/package.json': { name: 'shop', dependencies: { '@xaendar/i18n': '^1.0.0' } },
      'shared/texts.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const saved = () => msg`Saved`;\n',
      'shared/dist/texts.ts': 'export const built = 1;\n',
      'shared/.cache/texts.ts': 'export const hidden = 1;\n'
    });

    expect(findSourceFiles(`${root}/shop`).map(file => file.slice(root.length + 1))).toEqual(['shared/texts.ts', 'shop/src/main.ts']);
    const { messages } = await extractProjectMessages(`${root}/shop`, {}, await loadI18nTools(`${root}/shop`));
    expect(messages.map(({ message, file, line }) => [message.text, file, line])).toEqual([['Saved', '../shared/texts.ts', 2]]);
  });

  it('stops on a tsconfig.json that cannot be read, which would leave the catalog without messages', () => {
    write({ 'copied/tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }] } });

    expect(() => findSourceFiles(`${root}/copied`)).toThrow(expect.objectContaining({ name: 'I18nCommandError', message: expect.stringMatching(/cannot be read:\n.*tsconfig\.app\.json' not found\.$/) }));
  });

  it('finds nothing without a tsconfig.json', () => {
    expect(findSourceFiles(`${root}/empty`)).toEqual([]);
  });
});

describe('extractProjectMessages()', () => {
  it('extracts the messages of the templates and of the modules, with the file and the line of each', async () => {
    const tools = await loadI18nTools(`${root}/app`);

    const { messages, problems, templates, modules } = await extractProjectMessages(`${root}/app`, {}, tools);

    expect(problems).toEqual([]);
    expect({ templates, modules }).toEqual({ templates: 2, modules: 1 });
    expect(messages.map(({ message, file, line }) => [message.id, message.kind, message.text, file, line])).toEqual([
      ['home.title', 'text', 'Hello, {user_name}!', 'src/home/home.xd.component.html', 1],
      [expect.any(String), 'text', 'Open the <1>settings</1> now', 'src/home/home.xd.component.html', 2],
      [expect.any(String), 'attribute', 'Close', 'src/home/home.xd.component.html', 3],
      [expect.any(String), 'code', 'Welcome back, {name}!', 'src/messages.ts', 2],
      [expect.any(String), 'plural', '{count, plural, one {One item} other {{count} items}}', 'src/shop/cart.xd.component.html', 1],
      ['home.title', 'text', 'Hello, {user_name}!', 'src/shop/cart.xd.component.html', 2],
    ]);
  });

  it('reports what cannot be read, naming the file and the line, and the id shared by different messages', async () => {
    const tools = await loadI18nTools(`${root}/broken`);

    const { problems } = await extractProjectMessages(`${root}/broken`, {}, tools);

    expect(problems.map(({ file, line, severity, message }) => `${file}:${line}: ${severity}: ${message.split('\n')[0].slice(0, 90)}`).sort()).toMatchInlineSnapshot(`
      [
        "src/a.xd.component.html:1: error: The id "same" is used by different messages: "One text" at src/a.xd.component.html:1 and "",
        "src/c.xd.component.ts:undefined: error: The template ./missing.xd.component.html of appc does not exist: its messages cannot be ex",
        "src/clash.xd.component.ts:undefined: error: Cannot read the components of the file: Failed to extract metadata from an imported compon",
        "src/code.ts:3: error: The option id of msg is a text written in the code, 'like this', not a variable or an expr",
        "src/d.xd.component.html:1: error: Expected CONDITION after IF, got EOF",
        "src/e.xd.component.html:1: error: <p> is marked with i18n but holds no text: a message is a text, which interpolations and e",
        "src/f.xd.component.html:3: error: msg marks a message of the code, and the ones a template writes are neither extracted nor ",
      ]
    `);
  });

  it('gives the ids of the libraries of the workspace apart, and reports what cannot be read there', async () => {
    const i18n = (id: string) => `<p i18n="@@${id}">Text</p>`;
    write({
      'workspace/package.json': { name: 'workspace', dependencies: { '@xaendar/i18n': '^1.0.0' } },
      'workspace/tsconfig.json': { include: ['src/**/*.ts', 'libraries/shared/src/**/*.ts'] },
      'workspace/node_modules/@xaendar/i18n/package.json': I18N_PACKAGE['node_modules/@xaendar/i18n/package.json'],
      'workspace/node_modules/@xaendar/i18n/compiler.js': I18N_PACKAGE['node_modules/@xaendar/i18n/compiler.js'],
      'workspace/src/a.xd.component.ts': component('app-a', './a.xd.component.html'),
      'workspace/src/a.xd.component.html': i18n('app.title'),
      'workspace/libraries/ui/tsconfig.json': { extends: '../../tsconfig.json', include: ['src/**/*.ts'] },
      'workspace/libraries/ui/src/ui-tip.xd.component.ts': component('ui-tip', './ui-tip.xd.component.html'),
      'workspace/libraries/ui/src/ui-tip.xd.component.html': i18n('ui.tip'),
      'workspace/libraries/ui/src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const close = msg({ id: \'ui.close\' })`Close`;\n',
      // The tsconfig.json of the project includes it: its messages are the ones of the project
      'workspace/libraries/shared/tsconfig.json': { include: ['src/**/*.ts'] },
      'workspace/libraries/shared/src/messages.ts': 'import { msg } from \'@xaendar/i18n\';\nexport const ok = msg({ id: \'shared.ok\' })`OK`;\n'
    });
    const dir = `${root}/workspace`;
    const tools = await loadI18nTools(dir);
    const libs = { '@acme/ui': { root: 'libraries/ui' }, '@acme/shared': { root: 'libraries/shared' } };

    const extraction = await extractProjectMessages(dir, { libs }, tools);

    expect(extraction).toMatchObject({ problems: [], templates: 1, modules: 1 });
    expect(extraction.messages.map(({ message }) => message.id)).toEqual(['shared.ok', 'app.title']);
    expect(extraction.libraryIds).toEqual(new Set(['ui.close', 'ui.tip']));

    write({ 'workspace/libraries/ui/src/ui-tip.xd.component.html': '<p>@if (</p>' });
    expect((await extractProjectMessages(dir, { libs }, tools)).problems).toEqual([expect.objectContaining({ file: 'libraries/ui/src/ui-tip.xd.component.html', line: 1, severity: 'error' })]);
  });

  it('fails when the compiler extensions of the project cannot be loaded', async () => {
    const tools = await loadI18nTools(`${root}/app`);

    await expect(extractProjectMessages(`${root}/app`, { compilerExtensions: ['./missing.js'] }, tools)).rejects.toThrow('Cannot find the compiler extension ./missing.js');
  });
});
