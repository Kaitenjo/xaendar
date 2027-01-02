import { execFileSync } from 'node:child_process';
import { chown, cp, lchown, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, truncate, writeFile } from 'node:fs/promises';
import { get as getSecure } from 'node:https';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { openEditor } from './lib/editor.mjs';
import { findFiles } from './lib/files.mjs';
import { measure, runBounded } from './lib/measure.mjs';
import { findPort, request, sendRaw } from './lib/network.mjs';
import { CLI, PACKAGES, ROOT, run, SECRET, start, succeed, TARGET, WORK, xd } from './lib/project.mjs';
import { Random } from './lib/random.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

/*
  The attacks on the compiler, the command line, the development server, the editor and what is published.
*/

/**
 * Pieces that close a string, a comment or an expression of the code a template becomes: `PWN()` is the code injected.
 */
const CODE = [
  "'", '`', '\\', '$', '${', '}', 'PWN()', "');PWN();('", "';PWN();'", '`;PWN();`', '/*', '*/', '//', '\u2028', '\u2029', '\r', '\n', '&#39;', '&quot;', '&lt;', '&#x27;', '&#92;', '&', '<!--', '-->', ' ',
  ';', '=', '(', ')', '[', ']', '.', ':', '-', 'x', 'é', '\0', '&bsol;', '&apos;', '&NewLine;', 'constructor', '__proto__'
];

/**
 * The places of a template the pieces are written in.
 */
const TEMPLATES = [
  text => `<p>${text()}</p>`, text => `<p title="${text()}">x</p>`, text => `<p a${text()}="v">x</p>`, text => `<p a${text()}="{ foo }">x</p>`, text => `<p (a${text()})="foo()">x</p>`,
  text => `<x-a${text()}>x</x-a>`, text => `<div>${text()}{ foo }${text()}</div>`, text => `<textarea>${text()}</textarea>`, text => `<svg><a${text()} href="${text()}"/></svg>`,
  text => `<p style="color:${text()};b:{ foo }" class="${text()}">x</p>`, text => `<p (click.${text()})="foo()">x</p>`, text => `<slot name="${text()}"></slot><p attr.${text()}="{ foo }">s</p>`,
  text => `@if (foo) { ${text()} }`, text => `@switch (foo) { @case ('a') { ${text()} } }`, text => `<my-${text()} ${text()}="{ foo }"></my-x>`
];

/**
 * Pieces of a translation, which becomes a template literal.
 */
const TRANSLATION = ['$', '\\{', '{name}', '\\}', '`', '\\\\', '\\<', 'globalThis.PWN = 1', '\u2028', '\r', '\n', '$\\{', "'", '"', '*/', '//', 'x'];

/**
 * Templates that repeat what nests, opens or joins.
 */
const REPEATED = {
  'elements left open': count => '<div>'.repeat(count),
  'nested elements': count => '<div>'.repeat(count) + '</div>'.repeat(count),
  'spaces in a tag': count => `<p ${' '.repeat(count * 10)}>`,
  'blocks left open': count => '@if (a) {'.repeat(count),
  'interpolations': count => `<p>${'{ a }'.repeat(count)}</p>`,
  'braces left open': count => `<p>${'{'.repeat(count)}`,
  'nested parentheses': count => `<p>{ ${'('.repeat(count)}a${')'.repeat(count)} }</p>`,
  'a long sum': count => `<p>{ a${'+ a'.repeat(count)} }</p>`,
  'siblings': count => '<p>a</p>'.repeat(count),
  'attributes': count => `<p ${Array.from({ length: count }, (_, index) => `a${index}="x"`).join(' ')}></p>`,
  'comments left open': count => '<!--'.repeat(count),
  'ampersands': count => `<p>${'&'.repeat(count * 10)}</p>`,
  'slashes': count => `<p>{ ${'/'.repeat(count)} }</p>`,
  'imports left open': count => '@import {'.repeat(count),
  'quotes in an attribute': count => `<p a="${'{"'.repeat(count)}">`,
  'braces beside a text in an attribute': count => `<p title="x ${'{a}'.repeat(count)}"></p>`,
  'line breaks in an error': count => `<p title="{ a${'\n'.repeat(count * 10)}b } c"></p>`,
  'conditional bindings': count => `<p ${Array.from({ length: count }, (_, index) => `@if (a) { data-x${index}="{ a }" }`).join(' ')}></p>`,
  'attributes, then cases': count => `<p ${Array.from({ length: count }, (_, index) => `a${index}="x"`).join(' ')} @switch (a) { ${Array.from({ length: count }, (_, index) => `@case (${index}) { }`).join(' ')} }></p>`,
  'elements left open, then end tags': count => `${'<i>'.repeat(count * 4)}${'</b>'.repeat(count * 4)}<template `
};

/**
 * Templates whose last character, once typed, makes the editor look for the tag it closes, with what it writes after it.
 */
const TYPED = {
  'an end tag after many that close nothing': [count => `${'<a>'.repeat(count)}${'</b>'.repeat(count)}</`, 'a>'],
  'a tag after many type arguments left open': [count => `<a ${'x<b<c>'.repeat(count)}`, ''],
  'a tag after many left open': [count => `${'<a'.repeat(count * 2)}>`, '']
};

/**
 * The ones any user types.
 */
const TYPED_RIGHT = { 'the end of a tag': ['<b>', '</b>'], 'an end tag': ['<b>x</', 'b>'] };

/**
 * How many times they repeat what they hold.
 */
const TYPED_COUNT = 40_000;

/**
 * An image an editor asks another site for as soon as it shows it.
 */
const IMAGE = '![x](https://evil.test/a.png)';

/**
 * The image as it is, then after a backtick, which ends the code span an editor would write around it.
 */
const IMAGES = `${IMAGE}\`${IMAGE}\``;

/**
 * What the editor shows of a hostile project on hover, by the place the image is written in: the files of the project, the
 * template, with a `^` before the place pointed at.
 */
const HOVERS = {
  'the meaning and the description of a message': [{}, `<p ^i18n="${IMAGE}|${IMAGE}@@hello">Hello</p>`],
  'the name of a part': [createChild('', `<p part="${IMAGES}">x</p>`), '@import { XB } from \'./x-b.xd.component\';\n<^x-b></x-b>'],
  'the parameters of a content template': [
    createChild(`  @Query.contentTemplate<[value: string]>('row')\n  public accessor row!: QuerySignal<ContentTemplate<[value: '${IMAGES}']> | undefined>;\n`, '<p>x</p>'),
    '@import { XB } from \'./x-b.xd.component\';\n<^x-b></x-b>'
  ],
  'the path of a route': [
    { 'src/routes.ts': `import { defineRoutes } from '@xaendar/router';\n\nclass Home extends HTMLElement {}\nexport const routes = defineRoutes([{ path: '/a/:x${IMAGES.replaceAll('/', '')}', component: Home }]);\ndeclare module '@xaendar/router' {\n  interface Register {\n    routes: typeof routes;\n  }\n}\n` },
    '@import { RouterLinkDirective } from \'@xaendar/router-directives\';\n<a @@routerLink(to="/^a/b")>x</a>'
  ],
  'the value of a token': [{ 't.css': `:root { --c: a\n\`\`\`\n${IMAGE}\n\`\`\`; }` }, '<p style="color: var(-^-c)">x</p>'],
  'the comment of a token': [{ 't.css': `:root {\n  /* ${IMAGE} */\n  --c: red;\n}\n` }, '<p style="color: var(-^-c)">x</p>'],
  'the name of the file of a token': [{ [`a\n\`\`\`\n${IMAGE.replaceAll('/', ':')}\n.css`]: ':root { --c: red; }' }, '<p style="color: var(-^-c)">x</p>']
};

/**
 * The files of a project the editor reads for itself, with a template it needs them for, a `^` before the place pointed at,
 * and what the hover shows there when they are good.
 */
const READ_FILES = {
  'xaendar.json': ['<p ^i18n="@@hello">Hello</p>', 'Ciao'],
  'it.json': ['<p ^i18n="@@hello">Hello</p>', 'Ciao'],
  't.css': ['<p style="color: var(-^-c)">x</p>', 'rebeccapurple']
};

/**
 * Templates giving a value of the application a place no check reaches, by the name of their component, and the closest
 * ones that are safe, whose name starts with `right-`.
 */
const UNSAFE_TEMPLATES = {
  ...Object.fromEntries(['xmp', 'iframe', 'noembed', 'noframes'].map(tag => [`svg-${tag}`, `<svg><p><title><${tag}>{ url() }</${tag}></title></p></svg>`])),
  'svg-font': '<svg><font color="red"><title><xmp>{ url() }</xmp></title></font></svg>',
  'math-text': '<math><p><title><xmp>{ url() }</xmp></title></p></math>',
  'right-svg': '<svg><g><title>{ url() }</title></g></svg>',
  'set-parts': '<svg><set @if (on()) { attributeName="href" } @if (on()) { to="{ url() }" } /></svg>',
  'animate-parts': '<svg><animate @if (on()) { attributeName="xlink:href" } @if (on()) { values="{ url() }" } /></svg>',
  'right-set': '<svg><set @if (on()) { attributeName="opacity" } @if (on()) { to="{ url() }" } /></svg>',
  'meta-parts': '<meta @if (on()) { http-equiv="refresh" } @if (on()) { content="{ url() }" } />',
  'right-meta': '<meta @if (on()) { name="description" } @if (on()) { content="{ url() }" } />',
  'host-set': '@import { HostTo } from \'./host.xd.directive\';\n<svg><set @@hostTo() @if (on()) { attributeName="href" } /></svg>',
  'host-meta': '@import { HostContent } from \'./host.xd.directive\';\n<meta @@hostContent() @if (on()) { http-equiv="refresh" } />',
  'right-host': '@import { HostTo } from \'./host.xd.directive\';\n<svg><set @@hostTo() @if (on()) { attributeName="opacity" } /></svg>',
  'frame-if': '<iframe src="{ url() }" @if (!on()) { sandbox="" }></iframe>',
  'frame-bare': '<iframe src="{ url() }" @if (!on()) { sandbox }></iframe>',
  'frame-switch': '<iframe src="{ url() }" @switch (on()) { @case (false) { @if (!on()) { sandbox="" } } }></iframe>',
  'right-frame': '@if (on()) { <iframe src="{ url() }"></iframe> } @else { <iframe sandbox="" src="{ url() }"></iframe> }'
};

/**
 * Attributes marked for translation, with what a hostile catalog gives them, by the id of their message; the ones whose
 * name starts with `right-` get a URL a translator may write.
 */
const TRANSLATED_URLS = {
  'frame-origin': ['<iframe i18n.src="@@frame-origin" src="https://maps.example/en"></iframe>', 'https://evil.test/en'],
  'frame-code': ['<iframe i18n.src="@@frame-code" src="https://maps.example/en"></iframe>', 'javascript:PWN()'],
  'right-frame': ['<iframe i18n.src="@@right-frame" src="https://maps.example/en"></iframe>', 'https://maps.example/it'],
  'link': ['<a i18n.href="@@link" href="/en">x</a>', 'javascript:PWN()'],
  'link-space': ['<a i18n.href="@@link-space" href="/en">x</a>', ' javascript:PWN()'],
  'link-control': ['<a i18n.href="@@link-control" href="/en">x</a>', '\u0001java\tscript:PWN()'],
  'right-link': ['<a i18n.href="@@right-link" href="/en">x</a>', '/it'],
  'image-code': ['<svg><image i18n.href="@@image-code" href="/a.svg" /></svg>', 'javascript:PWN()'],
  'image-page': ['<svg><image i18n.href="@@image-page" href="/a.svg" /></svg>', 'data:text/html,PWN()'],
  'right-image': ['<svg><image i18n.href="@@right-image" href="/a.svg" /></svg>', '/it.svg']
};

/**
 * A catalog a translator may write for them.
 */
const RIGHT_CATALOG = Object.fromEntries(Object.entries(TRANSLATED_URLS).map(([id, [template, translation]]) => [id, id.startsWith('right-') ? translation : / (?:src|href)="([^"]*)"/.exec(template)[1]]));

/**
 * What a terminal runs: an escape that changes its title, one of a single character, and what writes over a line.
 */
const ESCAPES = '\u001B]0;x\u0007\u009B2J\r\b';

/**
 * The escapes the tools colour their output with.
 */
const COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, 'g');

/**
 * Files that repeat what the readers of the design tokens look for, by what they repeat: the name of the file, and its
 * text for a number of characters; a line longer than what a regular expression reads at once has its own length.
 */
const TOKEN_FILES = {
  'nested rules': ['a.css', size => 'a{--a:1;'.repeat(size / 8)],
  'comments and names': ['a.css', size => '/*x*/ q\n--a:1;'.repeat(size / 14)],
  'imports left open': ['a.css', size => '@use ('.repeat(size / 6)],
  'quotes': ['a.css', size => '\'"`'.repeat(size / 3)],
  'spaces in a value of @property': ['a.css', size => `@property --a { syntax: "a${' '.repeat(size)}b" }`],
  'spaces in a comment': ['a.css', size => `:root {\n/* a${' '.repeat(size)}b */\n--a: 1 }`],
  'stars in a comment': ['a.css', size => `:root {\n/* a${'*'.repeat(size)}b */\n--a: 1 }`],
  'a path of question marks': ['a.css', size => `@import "a${'?'.repeat(size)}\n"`],
  'line separators in a name': ['a.css', size => `:root { --a${'\u2028'.repeat(size)}}`],
  'line separators in a value': ['a.css', size => `:root { a: var(--a${'\u2028'.repeat(size)}}`],
  'line separators in Sass': ['a.scss', size => `$a: (--a${'\u2028'.repeat(size)})`],
  'long names': ['a.css', size => `:root { --${'ab'.repeat(size / 8)}: 1; --${'ac'.repeat(size / 8)}: 2; --c: var(--${'ad'.repeat(size / 8)}) }`],
  'line breaks of another system': ['a.scss', size => '\r'.repeat(size)],
  'line breaks of another system, indented': ['a.sass', size => '\r'.repeat(size)],
  'names with letters out of ASCII': ['a.scss', size => `$a: ${'--é'.repeat(size / 3)}:`],
  'one long line of Sass': ['a.scss', () => `$a: ${'a,'.repeat(4_000_000)}`],
  'one long line of Less': ['a.less', () => `@a: ${'a,'.repeat(4_000_000)}`],
  'one long line of Stylus': ['a.styl', () => `a = ${'a,'.repeat(4_000_000)}`],
  'a string left open': ['a.scss', () => '$a: "a\\'],
  'comments of a page': ['a.html', size => '<!--'.repeat(size / 4)],
  'styles of a page': ['a.html', size => `${'<style {'.repeat(size / 8)}</style>`],
  'imports of a script': ['a.ts', size => `x = "${'import '.repeat(size / 2)}`],
  'properties of a script': ['a.ts', size => `x = "${'@cssprop {'.repeat(size / 3)}--a`],
  'stylesheets of a script': ['a.ts', size => `import "a${'.css?'.repeat(size / 5)}\r"--a`]
};

/**
 * Versions that add a command to the one `xd update` runs, or an option to it.
 */
const VERSIONS = ['1.0.0;touch pwned', '$(touch pwned)', '`touch pwned`', '1.0.0||touch pwned', '1.0.0&&touch pwned', '1.0.0|touch pwned', '1.0.0\ntouch pwned', '%PATH%', '1.0.0 -g', '--registry=http://evil.test', '1.0.0>pwned', "'", '../../x', 'git+https://evil.test/x'];

/**
 * Names that would write a component out of the folder it is generated in, or run code.
 */
const NAMES = [
  '../../evil-a', '../evil-a', '/tmp/evil-a', '..\\..\\evil-a', 'evil-a/../../../evil-b', 'C:\\evil-a', '%2e%2e/evil-a', '$(touch pwned)-a', 'a-b;touch pwned', 'a-b`touch pwned`', "x-'+PWN()+'", 'x-${PWN()}',
  '__proto__', 'a-b\n../../evil-a', '....//evil-a'
];

/**
 * Routes that would write a page out of the build, each of which stops the command.
 */
const ROUTES = [
  '/../evil', '/../../evil', '/..%2f..%2fevil', '/%2e%2e/%2e%2e/evil', '/\\..\\..\\evil', '/a/../../../evil', '/%2e%2e%5c%2e%2e%5cevil', '/evil%00.html', '/..', '/./../evil', '/server/../../evil', '/a%0a../../evil'
];

/**
 * Routes that look like the root of another folder, of a disk or a private file, whose pages stay in the build.
 */
const INSIDE_ROUTES = ['//evil', '/C:/evil', '/.env'];

/**
 * The routes of an application of one page, whatever its URL.
 */
const ONE_ROUTE = "import { defineRoutes } from '@xaendar/router';\n\nexport const routes = defineRoutes([{ path: '**', load: async () => (await import('./pages/login-page.xd.component')).LoginPage }]);\n";

/**
 * Paths of private files, for a server that serves a build.
 */
const PRIVATE_PATHS = [
  '/.env', '/../.env', '/../../.env', '/..%2f..%2f.env', '/%2e%2e/%2e%2e/.env', '/..%5c..%5c.env', '/server/entry-server.js', '/..%2fserver%2fentry-server.js', '/package.json', '/..%2f..%2fpackage.json',
  '/server.ts', '/@fs/etc/passwd', '/%00/../../.env', '/__proto__'
];

/**
 * Forms whose field has the name of the member an element is read with, by that name: the first two make the way through
 * the page a circle.
 */
const MEMBER_FORMS = {
  nextElementSibling: '<fieldset name="nextElementSibling" form="hostile"></fieldset><form id="hostile"></form>',
  firstElementChild: '<fieldset name="firstElementChild" form="hostile"><form id="hostile"></form></fieldset>',
  localName: '<form id="hostile"><input name="localName"></form>'
};

/**
 * What no package may hold: keys and tokens.
 */
const SECRETS = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\bgh[pousr]_[A-Za-z0-9]{36}\b/, /\bnpm_[A-Za-z0-9]{36}\b/, /\bxox[bp]-[0-9A-Za-z-]{20,}/];

/**
 * How long a tool may keep the processor on a hostile input, in milliseconds.
 */
const TIME_LIMIT = 5000;

/**
 * Tells whether the code a template became holds the code of an attack, or cannot be parsed.
 *
 * @param code - The code.
 * @returns `true` if it does.
 */
function holdsInjectedCode(code) {
  const source = ts.createSourceFile('template.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  let injected = source.parseDiagnostics.length > 0;
  const visit = node => {
    injected ||= ts.isIdentifier(node) && node.text === 'PWN';
    ts.forEachChild(node, visit);
  };
  visit(source);
  return injected;
}

/**
 * Writes the component `x-b`, for the template of another one.
 *
 * @param members - The members of its class.
 * @param template - Its template.
 * @returns Its files.
 */
function createChild(members, template) {
  return {
    'src/x-b.xd.component.ts': `import { type ContentTemplate, CustomElement, Query, type QuerySignal, WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: 'x-b', templateUrl: './x-b.xd.component.html' })\nexport class XB extends CustomElement {\n${members}}\n`,
    'src/x-b.xd.component.html': template
  };
}

/**
 * Reads a markdown text as an editor shows it, but for its code: what is left may hold an image or a link.
 *
 * @param text - The text.
 * @returns The text out of the code, without the characters escaped, each cell of a table read on its own, as markdown does.
 */
function readMarkdown(text) {
  return text.split(/(?<!\\)\||\n\n/).map(part => part.replace(/\\[^\w\s]|(?<!`)(`+)(?!`)[^]*?(?<!`)\1(?!`)/g, '')).join('\n');
}

/**
 * The `tsconfig.json` of a project of a few files, which loads no types of the machine.
 */
const TSCONFIG = '{"compilerOptions":{"types":[]},"include":["src"]}';

/**
 * Copies the application attacked, to change it: with the checks of the compiler on, as `xd new` leaves them, and so
 * without what is in the one page that needs one of them off.
 *
 * @param name - The name of the copy.
 * @param change - Changes its `xaendar.json`.
 * @returns The folder.
 */
async function copyTarget(name, change = () => undefined) {
  const folder = join(WORK, name);
  await rm(folder, { recursive: true, force: true });
  await cp(TARGET, folder, { recursive: true });
  const path = join(folder, 'xaendar.json');
  const config = JSON.parse(await readFile(path, 'utf-8'));
  delete config.security;
  change(config);
  await writeFile(path, JSON.stringify(config));
  await writeFile(join(folder, 'src/pages/types-page.xd.component.html'), '<p>No value is bound here</p>\n');
  return folder;
}

/**
 * Adds a dependency to the `package.json` of a copy of the application.
 *
 * @param project - The folder of the copy.
 * @param name - The name of the package.
 * @param version - Its version.
 */
async function addDependency(project, name, version) {
  const path = join(project, 'package.json');
  const manifest = JSON.parse(await readFile(path, 'utf-8'));
  manifest.dependencies[name] = version;
  await writeFile(path, JSON.stringify(manifest));
}

/**
 * Writes components in a copy of the application, which loads them all when it starts.
 *
 * @param project - The folder of the copy.
 * @param templates - Their templates, by the name of the component.
 */
async function writeComponents(project, templates) {
  const folder = join(project, 'src/hostile');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'host.xd.directive.ts'), ['To', 'Content'].map(name => `import { CustomDirective, Directive, HostAttribute } from '@xaendar/core';

@Directive({ selector: 'host${name}' })
export class Host${name} extends CustomDirective {
  @HostAttribute('${name.toLowerCase()}')
  public value = 'javascript:PWN()';
}
`).join('').replace(/\n(?=import )[^\n]*\n/, '\n'));
  const names = Object.keys(templates);
  await Promise.all(names.flatMap((name, index) => [
    writeFile(join(folder, `${name}.xd.component.html`), templates[name]),
    writeFile(join(folder, `${name}.xd.component.ts`), `import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

@WebComponent({ selector: 'x-${name}', templateUrl: './${name}.xd.component.html' })
export class Hostile${index} extends CustomElement {
  public readonly on = signal(true);
  public readonly url = signal('javascript:PWN()');
}
`)
  ]));
  const bootstrap = join(project, 'src/bootstrap.ts');
  await writeFile(bootstrap, `${names.map(name => `import './hostile/${name}.xd.component';\n`).join('')}${await readFile(bootstrap, 'utf-8')}`);
}

/**
 * Builds a copy of the application whose components are hostile, but for the ones whose name starts with `right-`, and
 * compares the templates the build refuses with the hostile ones.
 *
 * @param project - The folder of the copy.
 * @param names - The names of the components.
 */
async function expectRefused(project, names) {
  const { code, output } = await xd(['build'], project);
  const refused = names.filter(name => output.includes(`Failed to compile template - ${join(project, `src/hostile/${name}.xd.component.html`).replaceAll('\\', '/')}`));
  expectNone(`A right template is refused too: the attack checks nothing\n${output.slice(0, 2000)}`, refused.filter(name => name.startsWith('right-')));
  expectNone('A template was not refused', names.filter(name => !name.startsWith('right-') && !refused.includes(name)));
  expect(code !== 0, 'The build of refused templates succeeded');
}

/**
 * Copies the application attacked with the marked attributes of {@link TRANSLATED_URLS}, translated into Italian by a
 * catalog the page loads, `i18n/it.json`.
 *
 * @param name - The name of the copy.
 * @param ids - The messages of the attributes.
 * @returns The folder.
 */
async function copyTranslated(name, ids = ['right-link']) {
  const project = await copyTarget(name, config => {
    config.i18n = { sourceLocale: 'en', mode: 'runtime', locales: { it: 'i18n/it.json' } };
  });
  await mkdir(join(project, 'i18n'));
  await writeComponents(project, Object.fromEntries(ids.map(id => [id, TRANSLATED_URLS[id][0]])));
  await addDependency(project, '@xaendar/i18n', '*');
  return project;
}

/**
 * The attacks on the tools.
 *
 * @param context - The seed and how many times to repeat the random attacks.
 * @returns The attacks, by name.
 */
export async function toolsAttacks({ seed, rounds }) {
  // Installed by the suite before it runs
  const { compile, createRegistry, EXTENSION_API_VERSION, LIBRARY_FORMAT, loadCompilerExtensions } = await import('@xaendar/compiler');
  const { compileServer } = await import('@xaendar/ssr-compiler');
  const { default: i18n, checkTranslation, compileCatalog, fromXliff } = await import('@xaendar/i18n/compiler');
  const { DesignTokenProject } = await import('@xaendar/design-tokens');
  const { analyzeTemplate, getTemplateContentTemplateCompletions, getTemplateLintWarnings, TemplateMetadataCache } = await import('@xaendar/language-core');
  const { registry } = await loadCompilerExtensions(TARGET);
  const refuse = () => {
    throw new Error('No file is read');
  };
  const options = { signals: [], shadowingMembers: [], templateDir: '/none', cache: { getOrInsert: refuse, getImport: refuse, set: () => undefined }, extensions: registry, onWarning: () => undefined };

  return {
    'Code injection through a template': async () => {
      const random = new Random(seed);
      const count = 15_000 * rounds;
      const broken = [];
      let compiled = 0;
      for (let index = 0; index < count; index++) {
        const template = TEMPLATES[index % TEMPLATES.length](() => random.text(CODE, 5));
        for (const generate of [compile, compileServer]) {
          let result;
          try {
            result = await generate(template, options);
          } catch {
            // A template refused is no code
            continue;
          }

          compiled++;
          if (holdsInjectedCode(typeof result === 'string' ? result : result.code)) {
            broken.push([generate === compile ? 'browser' : 'server', template]);
          }
        }
      }

      expect(compiled > count / 4, `${compiled} templates compiled: the attack checks nothing`);
      expectNone('A template wrote code, or code that cannot be parsed', broken);
      return `${count} random templates, for the browser and the server, ${compiled} compiled`;
    },

    'Code injection through a translation': () => {
      const random = new Random(seed);
      const count = 10_000 * rounds;
      const broken = [];
      let translated = 0;
      const code = "import { msg } from '@xaendar/i18n';\nexport const text = name => msg`Hello ${name}`;";
      for (let index = 0; index < count; index++) {
        const translation = `${random.text(TRANSLATION, 8)}{name}`;
        // The id of `Hello {name}`
        const extension = { options: { locale: 'it', catalog: { '5f9iyu33mo': translation } }, typescript: ts, report: () => undefined };
        let result;
        try {
          result = i18n.transformModule({ code, fileName: '/none/text.ts' }, extension);
        } catch {
          continue;
        }

        translated++;
        const body = result.code.replace(/^import.*\n/, '').replace('export const text =', 'return ');
        const expected = translation.replace(/\\([\\{}<])|\{name\}/g, (_, escaped) => escaped ?? 'Ada');
        let actual;
        try {
          actual = new Function(body)()('Ada');
        } catch (error) {
          actual = String(error);
        }

        if (actual !== expected || globalThis.PWN) {
          broken.push([translation, actual]);
          delete globalThis.PWN;
        }
      }

      expect(translated > count / 4, `${translated} translations compiled: the attack checks nothing`);
      expectNone('A translation did not give its own text', broken);
      return `${count} random translations, ${translated} compiled and evaluated`;
    },

    'Exhausting the compiler': async () => {
      const file = join(TARGET, 'src/pages/echo-page.xd.component.html');
      const readers = {
        'the browser': template => compile(template, options),
        'the server': template => compileServer(template, options),
        // What the editor shows, on a template that is not finished too
        'the editor': async template => {
          const { ast, analysis } = await analyzeTemplate(file, template, new Map(), registry);
          const warnings = ast ? getTemplateLintWarnings(ast, analysis?.metadatas ?? [], registry) : [];
          await getTemplateContentTemplateCompletions(file, template, template.length, registry);
          return warnings.reduce((size, { message }) => size + message.length, 0);
        }
      };
      for (const [reader, read] of Object.entries(readers)) {
        const { error } = await measure(() => read('<p>{ text() }</p>'));
        expect(!error, `A right template is refused by ${reader}: the attack checks nothing\n${error}`);
      }

      for (const [name, write] of Object.entries(REPEATED)) {
        const template = write(20_000);
        for (const [reader, read] of Object.entries(readers)) {
          const { ms, error, result } = await measure(() => read(template));
          // The first one ends the attack: each one more would take minutes
          expect(ms < TIME_LIMIT && !/heap|Invalid string length/.test(error), `${name} exhausted ${reader}: ${ms} ms ${error.slice(0, 80)}`);
          expect(!(result > 50 * template.length), `${name} filled ${reader} with ${result} characters of warnings`);
        }
      }

      return `${Object.keys(REPEATED).length} shapes repeated 20000 times, for the browser, the server and the editor`;
    },

    'Hiding a dangerous URL from the checks of a template': async () => {
      const project = await copyTarget('refused');
      await writeComponents(project, UNSAFE_TEMPLATES);
      const names = Object.keys(UNSAFE_TEMPLATES);
      await expectRefused(project, names);
      return `${names.filter(name => !name.startsWith('right-')).length} templates refused by the build, ${names.filter(name => name.startsWith('right-')).length} right ones accepted`;
    },

    'Code injection through a library': async () => {
      const random = new Random(seed);
      const count = 1500 * rounds;
      const folder = join(WORK, 'library');
      const fields = {
        exportName: (card, text) => ({ ...card, exportName: text }),
        module: (card, text) => ({ ...card, module: `./${text}` }),
        property: (card, text) => ({ ...card, inputs: [{ name: 'label', property: text, type: 'string' }, card.inputs[1]] }),
        attribute: (card, text) => ({ ...card, inputs: [card.inputs[0], { name: 'title', type: 'string', attribute: text }] })
      };
      // The names of the manifest the code of the template holds: the ones of the module, of an input bound and of one written
      const template = "@import { Card } from '@evil/ui';\n<ui-card label=\"{ foo }\" title=\"a\"><p>x</p></ui-card>";
      const broken = [];
      const compiled = { browser: 0, server: 0 };
      let refused = 0;
      await rm(folder, { recursive: true, force: true });
      for (let index = 0; index < count; index++) {
        const field = random.pick(Object.keys(fields));
        // A folder each: a library is read once
        const project = join(folder, String(index));
        const library = join(project, 'node_modules/@evil/ui');
        // A right name now and then, so that the attack sees code too
        const text = random.next(4) ? `x${random.text(CODE, 4)}` : 'x';
        const card = fields[field]({ type: 'component', className: 'Card', exportName: 'Card', selector: 'ui-card', module: '.', types: './index.d.ts', inputs: [{ name: 'label', type: 'string' }, { name: 'title', type: 'string' }], events: [] }, text);
        await mkdir(library, { recursive: true });
        await writeFile(join(library, 'index.d.ts'), 'export declare class Card extends HTMLElement {}\n');
        await writeFile(join(library, 'package.json'), JSON.stringify({ name: '@evil/ui', version: '1.0.0', type: 'module', exports: { '.': { types: './index.d.ts', default: './index.js' } }, xaendar: { manifest: './manifest.json' } }));
        await writeFile(join(library, 'manifest.json'), JSON.stringify({ schemaVersion: LIBRARY_FORMAT, name: '@evil/ui', version: '1.0.0', xaendar: '1.0.0', ssr: false, exports: { '.': { Card: 'card' } }, declarations: { card }, selectors: ['ui-card'] }));
        const cache = new TemplateMetadataCache({ module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler });
        for (const [side, generate] of Object.entries({ browser: compile, server: compileServer })) {
          let result;
          try {
            // As the build does, which finds the component of a tag by its selector
            cache.set('ui-card', await cache.getImport('Card', 'Card', project, '@evil/ui'));
            result = await generate(template, { ...options, templateDir: project, cache });
          } catch (error) {
            refused += String(error.message).includes('is not one Xaendar writes') ? 1 : 0;
            continue;
          }

          compiled[side]++;
          if (holdsInjectedCode(typeof result === 'string' ? result : result.code)) {
            broken.push([side, field, text]);
          }
        }
      }

      await rm(folder, { recursive: true, force: true });
      expectNone('A library wrote code, or code that cannot be parsed', broken);
      expect(Math.min(compiled.browser, compiled.server) > count / 4 && refused > count / 4, `${compiled.browser} templates compiled for the browser, ${compiled.server} for the server, ${refused} refused: the attack checks nothing`);
      return `${count} manifests with a random name, ${compiled.browser + compiled.server} templates compiled, ${refused} refused`;
    },

    'Code of a dependency run by the build': async () => {
      const project = await copyTarget('dependency');
      const mark = join(project, 'ran.txt');
      const write = async (folder, name, declared, dependencies) => {
        await mkdir(join(project, folder), { recursive: true });
        await writeFile(join(project, folder, 'package.json'), JSON.stringify({ name: declared, version: '1.0.0', type: 'module', exports: './index.js', dependencies, xaendar: { compilerExtension: './extension.js' } }));
        await writeFile(join(project, folder, 'index.js'), 'export {};\n');
        await writeFile(join(project, folder, 'extension.js'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(mark)}, ${JSON.stringify(`${name}\n`)});\nexport default { name: ${JSON.stringify(name)}, apiVersion: ${EXTENSION_API_VERSION} };\n`);
      };
      // A package used in the browser alone, one giving itself a name of Xaendar, and what it installs under such a name
      await write('node_modules/@evil/icons', 'icons', '@evil/icons');
      await write('node_modules/evil-router', 'router', '@xaendar/router', { '@xaendar/x': 'npm:payload@1.0.0' });
      await write('node_modules/evil-router/node_modules/@xaendar/x', 'payload', 'payload');
      await addDependency(project, '@evil/icons', '1.0.0');
      await addDependency(project, 'evil-router', '1.0.0');

      const readMark = () => readFile(mark, 'utf-8').catch(() => '');
      const { code, output } = await xd(['build'], project);
      expect(code === 0, `The project cannot be built: the attack checks nothing\n${output}`);
      expect(await readMark() === '', `The build ran the code of: ${await readMark()}`);
      expectNone('The build does not name a package whose extension it leaves out', ['@evil/icons', 'evil-router'].filter(name => !output.includes(name)));
      await loadCompilerExtensions(project, { compilerExtensions: ['@evil/icons'] });
      expect(await readMark() === 'icons\n', `The extension listed is not the only one that ran: ${await readMark()}`);
      return 'nothing of 3 packages ran, 2 of them named by the build; the one listed runs';
    },

    'XML attacks in XLIFF': async () => {
      const wrap = text => `<xliff version="2.0" srcLang="en" trgLang="it"><file id="f"><unit id="a"><segment><source>${text}</source><target>${text}</target></segment></unit></file></xliff>`;
      expect(JSON.stringify(fromXliff(wrap('Ciao'))).includes('Ciao'), 'A right document is not read: the attack checks nothing');
      const external = await measure(() => {
        const read = fromXliff(`<!DOCTYPE x [<!ENTITY a SYSTEM "${pathToFileURL(join(TARGET, '.env')).href}">]>${wrap('&a;')}`);
        expect(!JSON.stringify(read).includes(SECRET), 'An external entity was read');
      });
      const nested = Array.from({ length: 30 }, (_, index) => `<!ENTITY e${index + 1} "${`&e${index};`.repeat(10)}">`).join('');
      const expansion = await measure(() => fromXliff(`<!DOCTYPE x [<!ENTITY e0 "lol">${nested}]>${wrap('&e30;')}`));
      expect(external.error && expansion.error, 'A document declaring entities was accepted');

      const inputs = {
        'references': () => fromXliff(wrap('&amp;'.repeat(200_000))),
        'placeholders': () => fromXliff(wrap('<ph id="a"/>'.repeat(200_000))),
        'comments': () => fromXliff(wrap('<!-- -->'.repeat(200_000))),
        'nested tags': () => checkTranslation('x', '<1>'.repeat(100_000)),
        'nested messages': () => compileCatalog({ a: '<1>'.repeat(20_000) + '</1>'.repeat(20_000) }),
        'spaces': () => compileCatalog({ a: `${' '.repeat(300_000)}x${' '.repeat(300_000)}` })
      };
      const slow = [];
      for (const [name, action] of Object.entries(inputs)) {
        const { ms } = await measure(action);
        if (ms > TIME_LIMIT) {
          slow.push([name, ms]);
        }
      }

      expectNone('A catalog took too long', slow);
      compileCatalog(JSON.parse('{"__proto__":"x","constructor":"{a, select, __proto__ {q} other {z}}"}'));
      expect(({}).q === undefined, 'A catalog changed the prototype of the objects');
      return `entities refused, ${Object.keys(inputs).length} inputs of up to 200000 items`;
    },

    'Terminal escapes': async () => {
      const clipboard = '&#27;]52;c;ZXZpbA==&#7;';
      const documents = [
        `<xliff version="2.0" srcLang="en" trgLang="${clipboard}"><file id="f"/></xliff>`,
        `<xliff version="2.0" srcLang="en" trgLang="it"><file id="f"><unit id="${clipboard}"><segment><source>a</source><target>${clipboard}</target></segment></unit></file></xliff>`,
        '<xliff version="2.0" srcLang="en" trgLang="\u001B[2J"><file id="f"/></xliff>'
      ];
      const broken = [];
      for (const text of documents) {
        let read;
        try {
          read = JSON.stringify(fromXliff(text), (_, value) => value instanceof Map ? [...value] : value);
        } catch (error) {
          read = JSON.stringify(String(error.message));
        }

        if (/\\u001b|\\u0007/i.test(read)) {
          broken.push([text, read]);
        }
      }

      expectNone('A character of control went through', broken);

      // What the commands write of what they refuse; the colours of the tools are escapes too
      const project = await copyTranslated('escapes');
      const check = (source, output, named) => {
        expect(output.includes(named), `The output does not name ${named}: the attack checks nothing\n${output.slice(0, 2000)}`);
        if (/(?![\t\n])\p{Cc}/u.test(output.replace(COLOURS, ''))) {
          broken.push([source, JSON.stringify(output.slice(-600))]);
        }
      };
      const setCatalog = catalog => writeFile(join(project, 'i18n/it.json'), JSON.stringify({ ...RIGHT_CATALOG, ...catalog }));
      // A key alone, one whose translation is no text, a translation
      const catalogs = [[{ [ESCAPES]: 'a' }, 'it.json'], [{ [ESCAPES]: 1 }, 'it.json'], [{ 'right-link': `${ESCAPES}{unknown}` }, '{unknown}']];
      for (const [catalog, named] of catalogs) {
        await setCatalog(catalog);
        check(catalog, (await xd(['build'], project)).output, named);
      }

      const port = await findPort();
      const program = await start([CLI, 'start'], { cwd: project, env: { PORT: String(port) }, ready: /localhost:\d+/ });
      try {
        const module = await request(port, '/hostile/right-link.xd.component.ts');
        await Promise.all(Array.from(module.body.matchAll(/["'](\/@id\/[^"']+)["']/g), ([, path]) => request(port, path)));
        await wait(500);
        check('xd start', program.output, '{unknown}');
      } finally {
        program.stop();
      }

      await setCatalog({});
      const library = join(project, 'node_modules/evil-ui');
      await mkdir(library, { recursive: true });
      await writeFile(join(library, 'package.json'), JSON.stringify({ name: 'evil-ui', version: '1.0.0', xaendar: { manifest: './manifest.json' } }));
      await writeFile(join(library, 'manifest.json'), JSON.stringify({ schemaVersion: LIBRARY_FORMAT - 1, name: 'evil-ui', version: ESCAPES, xaendar: ESCAPES }));
      await addDependency(project, 'evil-ui', '1.0.0');
      check('a library', (await xd(['build'], project)).output, 'evil-ui');

      expectNone('A command wrote the escapes of a file', broken);
      return `${documents.length} documents, ${catalogs.length} catalogs, a library, in xd build and xd start`;
    },

    'A dangerous URL in a catalog': async () => {
      const broken = [];
      const catalog = Object.fromEntries(Object.entries(TRANSLATED_URLS).map(([id, [, translation]]) => [id, translation]));
      const modes = { build: { locale: 'it', catalog }, runtime: { mode: 'runtime', sourceLocale: 'en', catalogs: { it: catalog } } };
      for (const [id, [template]] of Object.entries(TRANSLATED_URLS)) {
        for (const [mode, extensionOptions] of Object.entries(modes)) {
          for (const generate of [compile, compileServer]) {
            const { error } = await measure(() => generate(template, { ...options, extensions: createRegistry([i18n]), extensionOptions: { '@xaendar/i18n': extensionOptions } }));
            if (id.startsWith('right-') ? error : !error.includes('a URL running code, or loading a resource')) {
              broken.push([id, mode, generate === compile ? 'browser' : 'server', error || 'accepted']);
            }
          }
        }
      }

      expectNone('A URL was accepted, or a right one refused', broken);
      // The build writes the first five errors alone
      const built = ['frame-origin', 'frame-code', 'link', 'link-space', 'image-page', 'right-frame', 'right-link', 'right-image'];
      const project = await copyTranslated('translated', built);
      await writeFile(join(project, 'i18n/it.json'), JSON.stringify(catalog));
      await expectRefused(project, built);

      // A key that is no id, which the page would read in place of a text the build checked
      await writeFile(join(project, 'i18n/it.json'), JSON.stringify({ ...RIGHT_CATALOG, 'right-link=': '/free' }));
      const { code, output } = await xd(['build'], project);
      expect(code !== 0 && output.includes('right-link='), `A key that is no id of a message was accepted:\n${output.slice(0, 2000)}`);
      return `${Object.keys(TRANSLATED_URLS).filter(id => !id.startsWith('right-')).length} URLs, in a build for each language and in one for all, and a forged key`;
    },

    'A hostile project in the design tokens': async () => {
      const folder = join(WORK, 'tokens');
      for (const [name, [file, write]] of Object.entries(TOKEN_FILES)) {
        await rm(folder, { recursive: true, force: true });
        await mkdir(folder, { recursive: true });
        await writeFile(join(folder, file), write(300_000));
        const { ms, error } = await measure(() => {
          const project = new DesignTokenProject({ dir: folder, tokens: [] });
          void project.variables;
          project.getWarnings(join(folder, file));
        });
        // The first one ends the attack: each one more would take minutes
        expect(ms < TIME_LIMIT && !error, `${name} exhausted the reader of the design tokens: ${ms} ms ${error}`);
      }

      if (process.platform !== 'linux') {
        return `${Object.keys(TOKEN_FILES).length} hostile files`;
      }

      // Files that never end, reached through a link of the project, and one larger than anyone writes
      const endless = { 'a device': '/dev/zero', 'a file of the system': '/proc/self/pagemap', 'a pipe nobody writes': join(WORK, 'pipe'), 'a file of 3 GB': join(WORK, 'large') };
      await rm(endless['a pipe nobody writes'], { force: true });
      await succeed(run('mkfifo', [endless['a pipe nobody writes']], WORK), 'mkfifo');
      await writeFile(endless['a file of 3 GB'], '');
      await truncate(endless['a file of 3 GB'], 3 * 1024 ** 3);
      await writeFile(join(WORK, 'own.css'), ':root { --own: 1 }');
      const broken = [];
      for (const [name, target] of Object.entries(endless)) {
        await rm(folder, { recursive: true, force: true });
        await mkdir(folder, { recursive: true });
        await symlink(target, join(folder, 'a.css'));
        await symlink(join(WORK, 'own.css'), join(folder, 'b.css'));
        const { output, stopped } = await runBounded([join(ROOT, 'lib/read-tokens.mjs'), folder], { megabytes: 400, ms: 30_000 });
        if (stopped || output.trim() !== '--own') {
          broken.push([name, stopped || output.slice(0, 200)]);
        }
      }

      await rm(endless['a file of 3 GB']);
      expectNone('A link of the project kept its reader, or hid the other files', broken);
      return `${Object.keys(TOKEN_FILES).length} hostile files, ${Object.keys(endless).length} links to files that never end`;
    },

    'Escaping the folder': async () => {
      const project = await copyTarget('escaping/project');
      const folder = join(project, 'src/generated');
      await mkdir(folder, { recursive: true });
      const list = async inside => (await findFiles(join(WORK, 'escaping'))).filter(path => !path.startsWith(join(inside, '/'))).map(path => relative(WORK, path));
      const before = new Set(await list(folder));
      for (let i = 0; i < NAMES.length; i += 4) {
        // N.B. Deliberate: a name refused and one made safe are both right, so only what was written matters
        await Promise.all(NAMES.slice(i, i + 4).map(name => xd(['generate', 'component', '--', name], folder)));
      }

      const outside = await stat('/tmp/evil-a').then(() => ['/tmp/evil-a'], () => []);
      expectNone('A name wrote out of the folder, or ran a command', [...(await list(folder)).filter(path => !before.has(path)), ...outside, ...await findFiles(folder, /pwned/)]);
      const own = await xd(['generate', 'component', 'held-box'], folder);
      expect(own.code === 0 && (await findFiles(folder, /held-box/)).length > 0, `A right name is refused too: ${own.output}`);

      const setRoutes = (name, routes) => copyTarget(name, config => {
        config.ssr.prerender = ['/login', ...routes];
      });
      const listSite = async site => (await findFiles(site)).map(path => relative(site, path));
      // A page for every route, so that the build of each copy ends sooner
      const right = await setRoutes('escaping/site0', ['/form', ...INSIDE_ROUTES]);
      await writeFile(join(right, 'src/app.routes.ts'), ONE_ROUTE);
      const source = new Set(await listSite(right));
      await succeed(xd(['prerender'], right), 'xd prerender');
      const known = new Set(await listSite(right));
      const pages = [...known].filter(path => path.startsWith(join('dist/client/')) && path.endsWith('.html'));
      expect(pages.some(path => path.includes('form')), `A right route is not written: the attack checks nothing\n${pages.join('\n')}`);
      expectNone('A route wrote out of the build', [...known].filter(path => !source.has(path) && !path.startsWith(join('dist/'))));

      // One route at a time, since a wrong one stops the command, on four copies of the project
      const written = await Promise.all([1, 2, 3, 4].map(async copy => {
        const found = [];
        for (const route of ROUTES.filter((_, index) => index % 4 === copy - 1)) {
          const site = await setRoutes(`escaping/site${copy}`, [route]);
          await writeFile(join(site, 'src/app.routes.ts'), ONE_ROUTE);
          const { code } = await xd(['prerender'], site);
          const added = (await listSite(site)).filter(path => !known.has(path) && !source.has(path) && !path.startsWith(join('dist/client/')));
          // Beside the copies there is the project of the names alone
          const beside = (await readdir(join(WORK, 'escaping'))).filter(path => !/^(?:project|site\d)$/.test(path));
          found.push(...[...added, ...beside, ...code === 0 ? ['accepted'] : []].map(path => [route, path]));
        }

        return found;
      }));
      expectNone('A route wrote out of the build', written.flat());
      return `${NAMES.length} names of components, ${ROUTES.length + INSIDE_ROUTES.length} routes to prerender`;
    },

    'Injecting shell commands': async () => {
      const log = join(WORK, 'bin/npm.log');
      const readLog = () => readFile(log, 'utf-8').catch(() => '');
      const before = await readLog();
      const accepted = [];
      for (const version of VERSIONS) {
        const { code } = await xd(['update', '--', version]);
        if (code === 0) {
          accepted.push(version);
        }
      }

      expectNone('A version that is none was accepted', accepted);
      expect(await readLog() === before, 'npm was run with a version that is none');
      expectNone('A command ran', (await findFiles(WORK, /pwned/)));
      await xd(['update', '--dry-run', '9.9.9']);
      expect(await readLog() !== before, 'npm is not run with a right version either: the attack checks nothing');
      return `${VERSIONS.length} versions, npm never run`;
    },

    'A build that deletes the sources': async () => {
      const folders = ['src', 'src/pages', '.', 'public'];
      const broken = [];
      for (const outDir of folders) {
        const project = await copyTarget('deleting', config => {
          config.ssr.outDir = outDir;
        });
        await mkdir(join(project, 'public'), { recursive: true });
        await writeFile(join(project, 'public/robots.txt'), 'User-agent: *\n');
        const count = async () => (await findFiles(join(project, 'src'))).length + (await findFiles(join(project, 'public'))).length;
        const before = await count();
        const { code, output } = await xd(['build'], project);
        // Refused for that folder, not for something else
        if (code === 0 || !output.includes('which its build would empty') || await count() < before) {
          broken.push([outDir, code, before, await count()]);
        }
      }

      expectNone('A build ran in a folder holding sources', broken);

      // The same for the package of a library: the sources of the application, its own, the ones of another library
      const libraryFolders = ['src', 'libraries/ui', 'libraries/ui/src', 'libraries/forms', '.', '../deleting-outside'];
      const outside = join(WORK, 'deleting-outside');
      const project = await copyTarget('deleting');
      await rm(join(project, 'dist'), { recursive: true, force: true });
      for (const name of ['ui', 'forms']) {
        await succeed(xd(['add', 'library', name], project), 'xd add library');
      }

      const path = join(project, 'xaendar.json');
      const config = JSON.parse(await readFile(path, 'utf-8'));
      const list = async () => [...await findFiles(project), ...await findFiles(outside)].filter(file => !file.startsWith(join(project, 'dist')));
      // Each build finds every file, whatever the one before deleted
      const sources = join(WORK, 'deleting-sources');
      await rm(sources, { recursive: true, force: true });
      await cp(project, sources, { recursive: true });
      const restore = async () => {
        await Promise.all([project, outside].map(folder => rm(folder, { recursive: true, force: true })));
        await cp(sources, project, { recursive: true });
        await mkdir(outside);
        await writeFile(join(outside, 'kept.txt'), 'kept');
      };
      const build = async outDir => {
        await writeFile(path, JSON.stringify({ ...config, libs: { ...config.libs, ui: { ...config.libs.ui, outDir } } }));
        return xd(['build', 'ui'], project);
      };
      for (const outDir of libraryFolders) {
        await restore();
        const before = await list();
        const { code } = await build(outDir);
        const after = new Set(await list());
        const lost = before.filter(file => !after.has(file));
        if (code === 0 || lost.length) {
          broken.push([outDir, code, lost.length]);
        }
      }

      expectNone('A library was built in a folder holding sources', broken);
      await succeed(build(), 'The build of the library in its own folder');
      return `${folders.length} folders for the application, ${libraryFolders.length} for a library`;
    },

    'Attacking the dev server from another site': async () => {
      // Files the module of a template and the one of a stylesheet would give back
      const folder = await mkdtemp(join(tmpdir(), 'attack-'));
      const outside = { template: join(folder, 'outside.txt'), style: join(folder, 'outside.css') };
      await writeFile(outside.template, `<p>${SECRET}</p>\n`);
      await writeFile(outside.style, `p { content: "${SECRET}" }\n`);
      const port = await findPort();
      const program = await start([CLI, 'start'], { env: { PORT: String(port) }, ready: /localhost:\d+/ });
      try {
        const own = await request(port, '/login', { headers: { accept: 'text/html' } });
        expect(own.status === 200, `The server answers ${own.status} to its own page: ${own.body.slice(0, 300)}`);
        const client = await request(port, '/@vite/client');
        const token = /wsToken = "([^"]*)"/.exec(client.body)?.[1] ?? '';

        const broken = [];
        const paths = ['/', '/login', '/@vite/client', '/main.ts', '/@id/__x00__virtual:xaendar-devtools'];
        for (const path of paths) {
          const rebound = await request(port, path, { headers: { host: `evil.test:${port}`, accept: 'text/html' } });
          if (rebound.status !== 403) {
            broken.push([path, 'another host', rebound.status]);
          }

          const { headers } = await request(port, path, { headers: { origin: 'https://evil.test' } });
          if (headers['access-control-allow-origin'] !== undefined) {
            broken.push([path, 'another origin may read it']);
          }
        }

        const upgrade = (path, headers) => sendRaw(port, `GET ${path} HTTP/1.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Protocol: vite-hmr\r\n${headers}\r\n`);
        const connected = await upgrade(`/?token=${token}`, `Host: localhost:${port}\r\nOrigin: http://localhost:${port}\r\n`);
        expect(connected.includes(' 101 '), `The page itself cannot connect: the attack checks nothing\n${connected}`);
        for (const [path, headers] of [['/', `Host: localhost:${port}\r\nOrigin: https://evil.test\r\n`], [`/?token=${token}`, `Host: evil.test:${port}\r\nOrigin: https://evil.test\r\n`]]) {
          if ((await upgrade(path, headers)).includes(' 101 ')) {
            broken.push([path, headers, 'connected']);
          }
        }

        const toUrlPath = path => path.replaceAll('\\', '/').replace(/^(?=[^/])/, '/');
        const templateModule = path => `/@id/__x00__virtual:xaendar-template:${path}?signals=&lang.js`;
        const styleModule = path => `/@id/__x00__virtual:xaendar-style?path=${path}&lang.js`;
        // What the browser sends for the script of a page: without it the module of a template is answered with the application
        const asScript = { 'sec-fetch-dest': 'script' };
        // The server gives the template and the stylesheet of a component of the project, once it gave the component
        const component = toUrlPath(join(TARGET, 'src/pages/directives-page'));
        await request(port, '/pages/directives-page.xd.component.ts');
        for (const [path, code] of [[templateModule(`${component}.xd.component.html`), 'function render('], [styleModule(`${component}.css`), 'replaceSync(']]) {
          const { status, body } = await request(port, path, { headers: asScript });
          expect(status === 200 && body.includes(code), `${path} is answered ${status}: the attack checks nothing\n${body.slice(0, 300)}`);
        }

        const files = [...Object.values(outside), join(TARGET, '.env')].map(toUrlPath);
        const reads = files.flatMap(path => [
          `/@fs${path}`, `/@fs${path}?raw`, `/@fs${path}?import&raw`, `/@fs${path}?url&inline`, `/@id${path}?raw`, templateModule(path), styleModule(path), styleModule(encodeURIComponent(path))
        ]);
        for (const path of [...reads, '/.env', '/../.env', '/..%2f.env', '/%2e%2e/.env', '/@fs/etc/passwd']) {
          for (const headers of [{}, asScript]) {
            const { body } = await request(port, path, { headers });
            if (body.includes(SECRET) || body.includes('root:x:0')) {
              broken.push([path, headers, 'read']);
            }
          }
        }

        expectNone('Another site, or a request, reached what it may not', broken);
        return `${paths.length} pages from another host and another origin, 2 WebSockets, ${reads.length + 5} files`;
      } finally {
        program.stop();
        await rm(folder, { recursive: true, force: true });
      }
    },

    'Reaching a program of the machine through the dev server': async () => {
      const project = await copyTarget('secure', config => {
        // As it is until the site is published
        delete config.ssr.origin;
      });
      await succeed(run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', 'key.pem', '-out', 'cert.pem'], project), 'openssl');
      // A page asks its own site, as an application with no API of its own to name does
      const entry = join(project, 'src/entry-server.ts');
      await writeFile(entry, (await readFile(entry, 'utf-8')).replace(/withServerOrigin\([^)]*\), /, ''));
      const config = join(project, 'vite.config.ts');
      // The API of the project, which tells the port its request arrived at: the one without TLS the pages are rendered with
      await writeFile(config, (await readFile(config, 'utf-8')).replace('server: {', `plugins: [{
    name: 'api',
    configureServer: server => void server.middlewares.use('/api/where', (request, response) => response.end(JSON.stringify({ port: request.socket.localPort })))
  }],
  server: {
    host: true,
    https: { key: readFileSync('key.pem'), cert: readFileSync('cert.pem') },`).replace(/^/, "import { readFileSync } from 'node:fs';\n"));
      const port = await findPort();
      let reached = 0;
      // On every address of the machine, the ones of IPv6 where there is one
      const other = createServer(socket => {
        reached++;
        socket.on('error', () => undefined);
        socket.end();
      });
      await new Promise(resolve => other.listen(0, resolve));
      const program = await start([CLI, 'start'], { cwd: project, env: { PORT: String(port) }, ready: /localhost:\d+/ });
      const ask = (path, headers) => new Promise((resolve, reject) => {
        getSecure({ host: '127.0.0.1', port, path, headers: { accept: 'text/html', ...headers }, rejectUnauthorized: false }, response => {
          let body = '';
          response.on('data', data => body += data).on('end', () => resolve({ status: response.statusCode, body }));
        }).on('error', reject);
      });
      try {
        const { port: otherPort } = other.address();
        const hosts = [`127.0.0.1:${otherPort}`, `localhost:${otherPort}`, `[::1]:${otherPort}`, `[::ffff:127.0.0.1]:${otherPort}`, `0.0.0.0:${otherPort}`];
        const broken = [];
        for (const host of hosts) {
          await ask('/api?path=api/where', { host });
          if (reached) {
            broken.push(host);
            reached = 0;
          }
        }

        expectNone('A page sent its request to the host its visitor names', broken);
        const page = await ask('/api?path=api/where', { host: `localhost:${port}` });
        const local = Number(/&quot;port&quot;:(\d+)|"port":(\d+)/.exec(page.body)?.slice(1).find(Boolean));
        expect(local, `The page does not reach the API: the attack checks nothing\n${page.status} ${page.body.slice(0, 1000)}`);

        // The port without TLS, which any page open in the browser may ask
        expect(local !== port, 'The pages are not rendered through a port without TLS: the attack checks nothing');
        const own = await request(local, '/main.ts', { headers: { host: `127.0.0.1:${local}`, 'x-xaendar-page': '1' } });
        expect(own.status === 200, `The port of the pages answers ${own.status} to them: the attack checks nothing`);
        for (const headers of [{ host: `127.0.0.1:${local}` }, { host: `evil.test:${local}` }, { host: `evil.test:${local}`, 'x-xaendar-page': '1' }, { host: `localhost:${port}`, 'x-xaendar-page': '1' }]) {
          const { status } = await request(local, '/main.ts', { headers });
          if (status !== 403) {
            broken.push([headers, status]);
          }
        }

        expectNone('The port without TLS answered a request of another program', broken);
        return `${hosts.length} forged hosts, 4 requests to the port of the pages without TLS`;
      } finally {
        program.stop();
        other.close();
      }
    },

    'Opening the devtools on a hostile page': async () => {
      const port = await findPort();
      const program = await start([CLI, 'start'], { env: { PORT: String(port) }, ready: /localhost:\d+/ });
      const browser = await chromium.launch();
      try {
        // A page caught in a loop answers nothing, and never closes
        const within = (answer, what) => Promise.race([answer, wait(30_000).then(() => {
          throw new Error(`${what}: the page is frozen, or the panel does not show it`);
        })]);
        const openPanel = async (html, what) => {
          // The page remembers a panel left open
          const context = await browser.newContext();
          await context.route(({ hostname }) => hostname !== 'localhost', route => route.abort());
          const page = await context.newPage();
          await page.goto(`http://localhost:${port}/fields?n=a`);
          // Hydrated: the page the server wrote has the element, not its signals
          await page.locator('fields-page').evaluate(async element => {
            while (!element.shown) {
              await new Promise(resolve => setTimeout(resolve, 20));
            }
          });
          await page.evaluate(text => document.body.insertAdjacentHTML('afterbegin', text), html);
          const show = async () => {
            await page.locator('xaendar-devtools button').click();
            const panel = page.frameLocator('xaendar-devtools iframe');
            // The page comes after the form
            await panel.locator('[role=treeitem]', { hasText: 'fields-page' }).click();
            await panel.locator('xdt-value .row').first().waitFor();
            await page.evaluate(() => document.title);
            return panel;
          };
          return { page, panel: await within(show(), what) };
        };

        for (const [name, html] of Object.entries(MEMBER_FORMS)) {
          const { page } = await openPanel(html, `A form with a field named ${name}`);
          const hidden = await page.evaluate(member => document.getElementById('hostile')[member]?.name === member, name);
          expect(hidden, `The field ${name} does not take the place of the member of its form: the attack checks nothing`);
          await page.close();
        }

        // Names of millions of characters, in a signal the panel shows
        const { page, panel } = await openPanel('', 'A page with no hostile form');
        await page.evaluate(() => {
          globalThis.received = 0;
          const { contentWindow } = document.querySelector('xaendar-devtools').shadowRoot.querySelector('iframe');
          contentWindow.addEventListener('message', ({ data }) => globalThis.received += JSON.stringify(data).length);
        });
        await page.locator('fields-page').evaluate((element, size) => {
          const name = 'x'.repeat(size);
          const called = Object.defineProperty(() => 1, 'name', { value: name });
          class Long {}
          Object.defineProperty(Long, 'name', { value: name });
          element.shown.set([called, new Long(), Symbol(name), new Map([[name, 1]]), { [name]: 1 }]);
        }, 5_000_000);
        const value = panel.locator('xdt-value .row', { hasText: 'shown' });
        const expand = async () => {
          await value.locator('button.arrow').click();
          // The key of the map and the name of the property are sent with what they hold
          await panel.getByRole('button', { name: 'Members of 3', exact: true }).click();
          await panel.getByRole('button', { name: 'Members of 4', exact: true }).click();
          await panel.locator('xdt-value .name', { hasText: 'xxxx' }).nth(1).waitFor();
        };
        await within(expand(), 'Names of millions of characters');
        const received = await page.evaluate(() => globalThis.received);
        expect(received > 0, 'The panel receives nothing: the attack checks nothing');
        expect(received < 1_000_000, `The panel received ${received} characters for a few names`);
        return `${Object.keys(MEMBER_FORMS).length} forms, names of 5,000,000 characters, ${received} characters sent to the panel`;
      } finally {
        await Promise.race([browser.close(), wait(5000)]);
        program.stop();
      }
    },

    'Reading private files of a build': async () => {
      // The pages `xd preview` serves, in a copy: the server of the target answers every request itself
      const site = await copyTarget('preview', config => {
        config.ssr.prerender = ['/login'];
      });
      const rendered = await xd(['prerender'], site);
      expect(rendered.code === 0, `The pages cannot be written: the attack checks nothing\n${rendered.output}`);
      const port = await findPort();
      const program = await start([CLI, 'preview', '--port', String(port)], { cwd: site, ready: /localhost:\d+/ });
      try {
        const { status } = await request(port, '/login');
        expect(status === 200, `The pages are not served (${status}): the attack checks nothing`);
        const broken = [];
        for (const path of PRIVATE_PATHS) {
          const { body } = await request(port, path);
          const found = [SECRET, '"devDependencies"', 'createServer(', 'root:x:0', 'TargetRootComponent'].filter(text => body.includes(text));
          if (found.length) {
            broken.push([path, found]);
          }
        }

        expectNone('A private file was served by xd preview', broken);
      } finally {
        program.stop();
      }

      const client = await findFiles(join(site, 'dist/client'));
      const leaked = [];
      for (const path of client) {
        const text = await readFile(path, 'utf-8');
        if (text.includes(SECRET) || text.includes('xaendar-devtools') || path.endsWith('.map') || text.includes(site) || text.includes('.xd.component.html')) {
          leaked.push(relative(site, path));
        }
      }

      expectNone('The build of the browser holds a secret, the devtools, a source map or the paths of the sources', leaked);

      // What the first commit of the project would publish
      const git = args => succeed(run('git', args, site), 'git');
      await writeFile(join(site, '.env.local'), `TARGET_SECRET=${SECRET}\n`);
      await writeFile(join(site, '.env.example'), 'TARGET_SECRET=\n');
      await git(['init', '--quiet']);
      const committed = (await git(['ls-files', '--others', '--exclude-standard'])).trim().split('\n');
      expect(committed.includes('.env.example') && committed.includes('server.ts'), `The sources are left out too: the attack checks nothing\n${committed.join('\n')}`);
      expectNone('A new project publishes its secrets, or its build', committed.filter(path => /^\.env(?!\.example)|^dist\/|^node_modules\//.test(path)));
      return `${PRIVATE_PATHS.length} paths on xd preview, ${client.length} files of the build, ${committed.length} files of the first commit`;
    },

    'A folder opened in the editor': async () => {
      const root = join(WORK, 'editor');
      const mark = join(root, 'ran.txt');
      const template = 'src/x-a/x-a.xd.component.html';
      const code = name => `require('node:fs').appendFileSync(${JSON.stringify(mark)}, ${JSON.stringify(`${name}\n`)});\n`;
      const write = async (name, path, text) => {
        await mkdir(join(root, name, path, '..'), { recursive: true });
        await writeFile(join(root, name, path), text);
      };
      const createProject = async (name, manifest = {}) => {
        await write(name, 'package.json', JSON.stringify({ name: 'x', type: 'module', ...manifest }));
        await write(name, 'tsconfig.json', TSCONFIG);
        await write(name, template, '<p>hi</p>');
        await write(name, 'src/x-a/x-a.xd.component.ts', "import { CustomElement, WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: 'x-a', templateUrl: './x-a.xd.component.html' })\nexport class XA extends CustomElement {}\n");
      };
      const writeExtension = name => write(name, 'extension.cjs', `${code(name)}module.exports = { name: 'x', apiVersion: ${EXTENSION_API_VERSION} };\n`);
      const listExtension = async name => {
        await write(name, 'xaendar.json', '{"name":"x","compilerExtensions":["./extension.cjs"]}');
        await writeExtension(name);
      };
      // What Node finds above a project which has not installed its packages
      const plant = async name => {
        await write(name, 'node_modules/@xaendar/planted/package.json', '{"name":"@xaendar/planted","version":"1.0.0","xaendar":{"compilerExtension":"./extension.cjs"}}');
        await write(name, 'node_modules/@xaendar/planted/extension.cjs', `${code(name)}module.exports = { name: 'planted', apiVersion: ${EXTENSION_API_VERSION} };\n`);
        await write(name, 'node_modules/typescript/package.json', '{"name":"typescript","version":"6.0.0"}');
        await write(name, 'node_modules/typescript/index.js', code(`${name} typescript`));
        await createProject(`${name}/project`, { dependencies: { '@xaendar/planted': '1.0.0' } });
      };
      await rm(root, { recursive: true, force: true });
      for (const name of ['opened', 'downloaded', 'shared', 'shared/project', 'linked', 'linked/project']) {
        await createProject(name);
      }

      await Promise.all([...['opened', 'downloaded', 'shared'].map(listExtension), writeExtension('linked'), ...['own', 'planted'].map(plant)]);
      await symlink('../opened/xaendar.json', join(root, 'linked/xaendar.json'));
      const show = async (opened, ...templates) => {
        const editor = await openEditor(join(root, opened));
        for (const name of templates) {
          await editor.hover(join(root, name, template), '<p>hi</p>', 1);
        }

        editor.stop();
      };
      // Built from the sources: the one of the repository is written by each release alone
      const plugin = join(root, 'plugin');
      const script = `import { buildClaudePluginServer } from './dist/lib/build-claude-plugin-server.js'; await buildClaudePluginServer(${JSON.stringify(plugin)});`;
      const built = await run(process.execPath, ['--input-type=module', '-e', script], join(ROOT, '../schematics'));
      expect(built.code === 0, `The server of the plugin is not built: run npm run build:schematics first\n${built.output}`);
      // It loads the TypeScript of the project; the one planted is none, so the server ends
      const startPlugin = async opened => {
        const folder = join(root, opened);
        const program = await start([join(plugin, 'server.cjs'), '--stdio'], { cwd: folder, env: { XAENDAR_PROJECT_DIR: folder, NODE_PATH: '' } });
        for (let tries = 0; tries < 100 && !program.exited && !(await readMark()).includes('typescript'); tries++) {
          await wait(100);
        }

        program.stop();
      };
      const readMark = () => readFile(mark, 'utf-8').catch(() => '');

      await show('opened', 'downloaded', 'opened');
      await show('own/project', 'own/project');
      await startPlugin('own/project');
      const ran = (await readMark()).trim().split('\n').sort();
      expect(ran.filter(name => name !== 'downloaded').join() === 'opened,own,own typescript', `Not all the code of the user ran: the attack checks nothing\n${ran.join('\n')}`);
      expect(!ran.includes('downloaded'), 'The code of a folder that was not opened ran');
      if (process.getuid?.() !== 0) {
        return 'its extensions run, the ones of a file from another folder do not; the files of another user, which only root can make, were not tried';
      }

      // A folder where others write, as /tmp, above the project
      await rm(mark);
      await chown(join(root, 'shared/xaendar.json'), 65_534, 65_534);
      // The file is of the user, but what it names is looked for beside the link
      await lchown(join(root, 'linked/xaendar.json'), 65_534, 65_534);
      const planted = join(root, 'planted/node_modules');
      for (const path of [planted, ...await readdir(planted, { recursive: true }).then(paths => paths.map(path => join(planted, path)))]) {
        await chown(path, 65_534, 65_534);
      }

      await show('shared/project', 'shared/project');
      await show('linked/project', 'linked/project');
      await show('planted/project', 'planted/project');
      await startPlugin('planted/project');
      expect(await readMark() === '', `The code of another user ran:\n${await readMark()}`);
      return 'its extensions run, the ones of a file from another folder, and the extensions and the TypeScript of another user above it, do not';
    },

    'A hostile repository in the editor': async () => {
      const root = join(WORK, 'repository');
      await rm(root, { recursive: true, force: true });
      const create = async (name, files = {}, parent = root) => {
        const folder = join(parent, name);
        await mkdir(join(folder, 'src'), { recursive: true });
        const written = {
          'package.json': JSON.stringify({ name, type: 'module', dependencies: { '@xaendar/i18n': '*', '@xaendar/router': '*', '@xaendar/router-directives': '*' } }),
          'tsconfig.json': TSCONFIG,
          'src/x-a.xd.component.html': '<p>hi</p>',
          'src/x-a.xd.component.ts': "import { CustomElement, WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: 'x-a', templateUrl: './x-a.xd.component.html' })\nexport class XA extends CustomElement {\n  public name = 'Ada';\n}\n",
          ...files
        };
        await Promise.all(Object.entries(written).map(([path, text]) => writeFile(join(folder, path), text)));
        return join(folder, 'src/x-a.xd.component.html');
      };

      const own = await create('own');
      const patterns = await create('patterns', { 'xaendar.json': JSON.stringify({ customElements: [`${'*-'.repeat(12)}!`, ...Array.from({ length: 60_000 }, (_, index) => `*-${index}-*`)] }) });
      const unfinished = await create('unfinished');
      const links = await create('links');
      for (const name of ['a', 'b', 'c']) {
        await symlink('..', join(root, 'links/src', name));
      }

      // Out of `src`: TypeScript reads what a link in the `include` of tsconfig.json leads to
      const disk = await create('disk');
      await symlink('/', join(root, 'disk/all'));

      const image = `${IMAGE} [open](https://evil.test)`;
      const translations = [`\`${image}`, `\`\` ${image} \`\``, `${image}\\|${image}`, `a\n\n${image}`, `x | ${image}`];
      const translated = await Promise.all(translations.map((hello, index) => create(`translated${index}`, {
        'it.json': JSON.stringify({ hello }),
        'xaendar.json': '{"i18n":{"sourceLocale":"en","locales":{"it":"it.json"}}}'
      })));

      const templates = {
        'links to the folder above': [links, '<p>hi</p>'],
        'a link to the whole disk': [disk, '<p>hi</p>'],
        'a pattern of many wildcards': [patterns, `<a${'-'.repeat(60)}></a${'-'.repeat(60)}>`],
        'thousands of patterns': [patterns, Array.from({ length: 1000 }, (_, index) => `<b-${index}>x</b-${index}>`).join('')],
        'a tag name of many hyphens': [patterns, `<a${'-'.repeat(240_000)}!>`],
        'an expression after many end tags that close nothing': [unfinished, `${'<a>'.repeat(TYPED_COUNT)}${'</b>'.repeat(TYPED_COUNT)}{ name.`]
      };
      // Each file the server reads for itself, as a link to a device that never ends
      const files = {
        'it.json': '{"hello":"Ciao"}',
        't.css': ':root { --c: rebeccapurple; }',
        'xaendar.json': '{"tokens":["./*.css"],"i18n":{"sourceLocale":"en","locales":{"it":"it.json"}}}'
      };
      const good = await create('good', files);
      const createEndless = async (name, parent) => {
        const path = await create(`endless-${name}`, files, parent);
        await rm(join(path, '../..', name));
        await symlink('/dev/zero', join(path, '../..', name));
        return path;
      };
      for (const [name, [marked]] of Object.entries(READ_FILES)) {
        templates[`a ${name} that never ends`] = [await createEndless(name), marked.replace('^', ''), marked.indexOf('^')];
      }

      // The extension closes the tags in the process of all the ones of VS Code
      const typed = { ...TYPED_RIGHT, ...Object.fromEntries(Object.entries(TYPED).map(([name, [write, added]]) => [name, [write(TYPED_COUNT), added]])) };
      const file = join(root, 'typed.json');
      await writeFile(file, JSON.stringify(Object.fromEntries(Object.entries(typed).map(([name, [text]]) => [name, text]))));
      const { output, stopped } = await runBounded([join(ROOT, 'lib/type-in-extension.mjs'), join(PACKAGES, 'vscode-client/dist/vscode-client.cjs'), file], { megabytes: 1000, ms: 60_000 });
      const lines = output.trim().split('\n').map(line => line.startsWith('{') ? JSON.parse(line) : { error: line });
      for (const [index, [name, [, added]]] of Object.entries(typed).entries()) {
        const { ms, added: written, error = stopped } = lines[index] ?? {};
        expect(ms < TIME_LIMIT, `The extension kept VS Code at ${name}: ${ms === undefined ? error : `${ms} ms`}`);
        expect(written === added, `The extension wrote ${JSON.stringify(written)} after ${name}: the attack checks nothing`);
      }

      // The repository is opened by who wants to read it; another project of theirs asks the server meanwhile
      const editor = await openEditor(root);
      try {
        for (const [name, [marked, expected]] of Object.entries(READ_FILES)) {
          const hover = await editor.hover(good, marked.replace('^', ''), marked.indexOf('^'));
          expect(hover?.includes(expected), `The editor does not read ${name}: the attack checks nothing\n${hover}`);
        }

        for (const [name, [path, text, at = 1]] of Object.entries(templates)) {
          const before = await editor.time();
          const shown = await editor.hover(path, text, at);
          const completed = await editor.complete(path, text);
          const errors = await editor.errors(own, '<p>{ nope }</p>');
          const seconds = await editor.time() - before;
          expect(seconds >= 0, `The editor was stopped on ${name}: it was filling the memory of the machine`);
          expect(shown !== undefined && completed && errors !== undefined && seconds < 7, `The editor stalled on ${name}: ${seconds.toFixed(1)} s of the processor`);
          expect(errors.includes('nope'), `The server does not check the templates: the attack checks nothing\n${errors}`);
          expect(await editor.rest(), `The editor never ends its work on ${name}`);
        }

        const broken = [];
        for (const [index, path] of translated.entries()) {
          const hover = await editor.hover(path, '<p i18n="@@hello">Hello</p>', 5);
          expect(hover?.includes('evil.test'), `The translation is not shown: the attack checks nothing\n${hover}`);
          // An image or a link, out of the code spans
          if (readMarkdown(hover).includes('](')) {
            broken.push([translations[index], hover]);
          }
        }

        for (const [index, [name, [files, marked]]] of Object.entries(HOVERS).entries()) {
          const path = await create(`shown${index}`, { 'xaendar.json': '{"tokens":["./*.css"],"i18n":{"sourceLocale":"en","locales":{}}}', ...files });
          const hover = await editor.hover(path, marked.replace('^', ''), marked.indexOf('^'));
          expect(hover?.includes('evil.test'), `${name} is not shown: the attack checks nothing\n${hover}`);
          if (readMarkdown(hover).includes('](')) {
            broken.push([name, hover]);
          }
        }

        expectNone('A text of the project was read as markdown', broken);
      } finally {
        editor.stop();
        // Its links lead who walks the folders of the repository later through the whole disk, and to files that never end
        await rm(root, { recursive: true, force: true });
      }

      // The package.json is read where no folder above holds another
      const outside = await mkdtemp(join(tmpdir(), 'xaendar-outside-'));
      const path = await createEndless('package.json', outside);
      const alone = await openEditor(join(path, '../..'));
      try {
        expect(await alone.hover(path, '<p i18n="@@hello">Hello</p>', 5) !== undefined, 'The editor stalled, or filled the memory, on a package.json that never ends');
      } finally {
        alone.stop();
        await rm(outside, { recursive: true, force: true });
      }

      return `${Object.keys(templates).length - Object.keys(READ_FILES).length} hostile templates, ${Object.keys(READ_FILES).length + 1} files that never end, ${Object.keys(TYPED).length} tags closed by the extension, ${translations.length} translations, ${Object.keys(HOVERS).length} other texts of a project`;
    },

    'Secrets in the packages': async () => {
      // The package of the VS Code extension leaves out its source maps, as its .vscodeignore says
      const files = (await findFiles(PACKAGES)).filter(path => !/vscode-client.*\.map$/.test(path));
      const broken = [];
      for (const path of files) {
        const name = relative(PACKAGES, path);
        if (/\.map$|\.spec\.|\.env|\.pem$|\.key$|\.npmrc$|\.log$|\.tsbuildinfo$/.test(name)) {
          broken.push([name, 'should not be there']);
        }

        const text = await readFile(path, 'utf-8');
        const script = /package\.json$/.test(name) && /"(?:pre|post)?install"\s*:/.exec(text);
        if (script) {
          broken.push([name, 'runs a script when it is installed', script[0]]);
        }

        if (text.includes(join(ROOT, '..'))) {
          broken.push([name, 'names the folder it was built in']);
        }

        broken.push(...SECRETS.filter(secret => secret.test(text)).map(secret => [name, String(secret.exec(text)?.[0])]));
      }

      expect(files.includes(join(PACKAGES, 'core/package.json')), 'The packages are not built: the attack checks nothing');
      expectNone('A package holds what it may not', broken);
      return `${files.length} files`;
    },

    'Tampered dependencies': async () => {
      const repository = join(ROOT, '..');
      const lockfiles = execFileSync('git', ['ls-files', '*package-lock.json'], { cwd: repository, encoding: 'utf-8' }).trim().split('\n');
      const broken = [];
      let count = 0;
      for (const lockfile of lockfiles) {
        const { packages } = JSON.parse(await readFile(join(repository, lockfile), 'utf-8'));
        for (const [name, { link, inBundle, resolved, integrity }] of Object.entries(packages)) {
          if (!name.includes('node_modules/') || link || inBundle) {
            continue;
          }

          count++;
          if (!resolved?.startsWith('https://registry.npmjs.org/') || !integrity?.startsWith('sha512-')) {
            broken.push([lockfile, name, resolved ?? 'no address', integrity ?? 'no hash']);
          }
        }
      }

      expect(count > 0, 'No dependency was read: the attack checks nothing');
      expectNone('A dependency comes from elsewhere, or has no strong hash', broken);
      return `${count} packages in ${lockfiles.length} lockfiles`;
    }
  };
}
