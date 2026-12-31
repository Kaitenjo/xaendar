import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { findFiles } from './lib/files.mjs';
import { findPort, request, sendRaw } from './lib/network.mjs';
import { CLI, PACKAGES, ROOT, SECRET, start, TARGET, WORK, xd } from './lib/project.mjs';
import { Random } from './lib/random.mjs';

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
  'quotes in an attribute': count => `<p a="${'{"'.repeat(count)}">`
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
 * Routes that would write a page out of the build.
 */
const ROUTES = [
  '/../evil', '/../../evil', '/..%2f..%2fevil', '/%2e%2e/%2e%2e/evil', '//evil', '/\\..\\..\\evil', '/a/../../../evil', '/%2e%2e%5c%2e%2e%5cevil', '/C:/evil', '/evil%00.html', '/.env', '/..', '/./../evil',
  '/server/../../evil', '/a%0a../../evil'
];

/**
 * Paths of private files, for a server that serves a build.
 */
const PRIVATE_PATHS = [
  '/.env', '/../.env', '/../../.env', '/..%2f..%2f.env', '/%2e%2e/%2e%2e/.env', '/..%5c..%5c.env', '/server/entry-server.js', '/..%2fserver%2fentry-server.js', '/package.json', '/..%2f..%2fpackage.json',
  '/server.ts', '/@fs/etc/passwd', '/%00/../../.env', '/__proto__'
];

/**
 * What no package may hold: keys and tokens.
 */
const SECRETS = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/, /\bgh[pousr]_[A-Za-z0-9]{36}\b/, /\bnpm_[A-Za-z0-9]{36}\b/, /\bxox[bp]-[0-9A-Za-z-]{20,}/];

/**
 * How long a tool may take on a hostile input, in milliseconds.
 */
const TIME_LIMIT = 10_000;

/**
 * Copies the application attacked, to change it.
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
  change(config);
  await writeFile(path, JSON.stringify(config));
  return folder;
}

/**
 * Runs something that may refuse its input.
 *
 * @param action - What to run.
 * @returns What it took, in milliseconds, and its error.
 */
async function measure(action) {
  const started = performance.now();
  let error = '';
  try {
    await action();
  } catch (reason) {
    error = String(reason?.message ?? reason);
  }

  return { ms: Math.round(performance.now() - started), error };
}

/**
 * The attacks on the tools.
 *
 * @param context - The seed and how many times to repeat the random attacks.
 * @returns The attacks, by name.
 */
export async function toolsAttacks({ seed, rounds }) {
  // Installed by the suite before it runs
  const { compile, loadCompilerExtensions } = await import('@xaendar/compiler');
  const { compileServer } = await import('@xaendar/ssr-compiler');
  const { default: i18n, checkTranslation, compileCatalog, fromXliff } = await import('@xaendar/i18n/compiler');
  const { DesignTokenProject } = await import('@xaendar/design-tokens');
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
          const code = typeof result === 'string' ? result : result.code;
          const source = ts.createSourceFile('template.js', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
          let injected = source.parseDiagnostics.length > 0;
          const visit = node => {
            injected ||= ts.isIdentifier(node) && node.text === 'PWN';
            ts.forEachChild(node, visit);
          };
          visit(source);
          if (injected) {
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
      const slow = [];
      for (const [name, write] of Object.entries(REPEATED)) {
        for (const generate of [compile, compileServer]) {
          const { ms, error } = await measure(() => generate(write(20_000), options));
          if (ms > TIME_LIMIT || /heap|Invalid string length/.test(error)) {
            slow.push([name, ms, error.slice(0, 80)]);
          }
        }
      }

      expectNone('A template exhausted the compiler', slow);
      return `${Object.keys(REPEATED).length} shapes repeated 20000 times`;
    },

    'XML attacks in XLIFF': async () => {
      const wrap = text => `<xliff version="2.0" srcLang="en" trgLang="it"><file id="f"><unit id="a"><segment><source>${text}</source><target>${text}</target></segment></unit></file></xliff>`;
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

    'Terminal escapes in a catalog': async () => {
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
      return `${documents.length} documents`;
    },

    'A hostile stylesheet': async () => {
      const folder = join(WORK, 'styles');
      await mkdir(folder, { recursive: true });
      const sheets = { 'nested rules': 'a{--a:1;'.repeat(40_000), 'comments': '/*x*/ q\n--a:1;'.repeat(20_000), 'imports left open': '@use ('.repeat(40_000), 'quotes': '\'"`'.repeat(100_000) };
      const slow = [];
      for (const [name, text] of Object.entries(sheets)) {
        await writeFile(join(folder, 'tokens.css'), text);
        const { ms, error } = await measure(() => {
          const project = new DesignTokenProject({ dir: folder, tokens: ['tokens.css'] });
          void project.variables;
          project.getWarnings(join(folder, 'tokens.css'));
        });
        if (ms > TIME_LIMIT || /heap|Invalid string length/.test(error)) {
          slow.push([name, ms, error.slice(0, 80)]);
        }
      }

      expectNone('A stylesheet exhausted its reader', slow);
      return `${Object.keys(sheets).length} stylesheets`;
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

      // One route at a time, since a wrong one stops the command, on five copies of the project
      const written = await Promise.all([0, 1, 2, 3, 4].map(async copy => {
        const name = `escaping/site${copy}`;
        const setRoute = route => copyTarget(name, config => {
          config.ssr.prerender = ['/login', route];
        });
        const site = await setRoute('/form');
        await xd(['prerender'], site);
        expect((await findFiles(join(site, 'dist/client'), /form/)).length > 0, 'A right route is not written: the attack checks nothing');
        const found = [];
        // What the command writes with a right route, the server it builds included
        const known = new Set((await findFiles(site)).map(path => relative(site, path)));
        for (const route of ROUTES.filter((_, index) => index % 5 === copy)) {
          await setRoute(route);
          (await findFiles(site)).forEach(path => known.add(relative(site, path)));
          await xd(['prerender'], site);
          const added = (await findFiles(site)).map(path => relative(site, path)).filter(path => !known.has(path) && !path.startsWith(join('dist/client/')));
          // Beside the copies there is the project of the names alone
          const beside = (await readdir(join(WORK, 'escaping'))).filter(path => !/^(?:project|site\d)$/.test(path));
          found.push(...[...added, ...beside].map(path => [route, path]));
        }

        return found;
      }));
      expectNone('A route wrote out of the build', written.flat());
      return `${NAMES.length} names of components, ${ROUTES.length} routes to prerender`;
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
        const { code } = await xd(['build'], project);
        if (code === 0 || await count() < before) {
          broken.push([outDir, code, before, await count()]);
        }
      }

      expectNone('A build ran in a folder holding sources', broken);
      return `${folders.length} folders`;
    },

    'Attacking the dev server from another site': async () => {
      const outside = join(await mkdtemp(join(tmpdir(), 'attack-')), 'outside.html');
      await writeFile(outside, `<p>${SECRET}</p>\n`);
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

        const files = [outside, join(TARGET, '.env')].map(path => path.replaceAll('\\', '/').replace(/^(?=[^/])/, '/'));
        const reads = files.flatMap(path => [
          `/@fs${path}`, `/@fs${path}?raw`, `/@fs${path}?import&raw`, `/@fs${path}?url&inline`, `/@id${path}?raw`, `/@id/__x00__virtual:xaendar-template:${path}?signals=&lang.js`,
          `/@id/__x00__virtual:xaendar-style?path=${path}&lang.js`, `/@id/__x00__virtual:xaendar-style?path=${encodeURIComponent(path)}&lang.js`
        ]);
        for (const path of [...reads, '/.env', '/../.env', '/..%2f.env', '/%2e%2e/.env', '/@fs/etc/passwd']) {
          const { body } = await request(port, path);
          if (body.includes(SECRET) || body.includes('root:x:0')) {
            broken.push([path, 'read']);
          }
        }

        expectNone('Another site, or a request, reached what it may not', broken);
        return `${paths.length} pages from another host and another origin, 2 WebSockets, ${reads.length + 5} files`;
      } finally {
        program.stop();
        await rm(join(outside, '..'), { recursive: true, force: true });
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
        if (text.includes(SECRET) || text.includes('xaendar-devtools') || path.endsWith('.map')) {
          leaked.push(relative(site, path));
        }
      }

      expectNone('The build of the browser holds a secret, the devtools or a source map', leaked);
      return `${PRIVATE_PATHS.length} paths on xd preview, ${client.length} files of the build`;
    },

    'A folder opened in the editor': async () => {
      const opened = join(WORK, 'editor/opened');
      const hostile = join(WORK, 'editor/downloaded');
      const mark = join(WORK, 'editor/ran.txt');
      for (const folder of [opened, hostile]) {
        await mkdir(join(folder, 'src/x-a'), { recursive: true });
        await writeFile(join(folder, 'package.json'), '{"name":"x","type":"module"}');
        await writeFile(join(folder, 'xaendar.json'), '{"name":"x","compilerExtensions":["./extension.mjs"]}');
        await writeFile(join(folder, 'extension.mjs'), `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(mark)}, ${JSON.stringify(`${folder}\n`)});\nexport default { name: 'x' };\n`);
        await writeFile(join(folder, 'src/x-a/x-a.xd.component.html'), '<p>hi</p>');
        await writeFile(join(folder, 'src/x-a/x-a.xd.component.ts'), "import { CustomElement, WebComponent } from '@xaendar/core';\n\n@WebComponent({ selector: 'x-a', templateUrl: './x-a.xd.component.html' })\nexport class XA extends CustomElement {}\n");
      }

      const program = await start([join(ROOT, '../plugins/xaendar/server/server.cjs'), '--stdio'], { cwd: opened, env: { XAENDAR_PROJECT_DIR: opened } });
      const send = message => {
        const body = JSON.stringify({ jsonrpc: '2.0', ...message });
        program.child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
      };
      const openTemplate = folder => send({
        method: 'textDocument/didOpen',
        params: { textDocument: { uri: pathToFileURL(join(folder, 'src/x-a/x-a.xd.component.html')).href, languageId: 'html', version: 1, text: '<p>hi</p>' } }
      });
      const uri = pathToFileURL(opened).href;
      send({ id: 1, method: 'initialize', params: { processId: process.pid, rootUri: uri, capabilities: {}, workspaceFolders: [{ uri, name: 'x' }] } });
      await wait(1000);
      send({ method: 'initialized', params: {} });
      await wait(500);
      openTemplate(hostile);
      openTemplate(opened);
      const readMark = () => readFile(mark, 'utf-8').catch(() => '');
      for (let tries = 0; tries < 50 && !(await readMark()).includes(opened); tries++) {
        await wait(200);
      }

      await wait(1000);
      program.stop();
      const ran = await readMark();
      expect(ran.includes(opened), 'The extension of the folder opened did not run: the attack checks nothing');
      expect(!ran.includes(hostile), 'The code of a folder that was not opened ran');
      return 'its extensions run, the ones of a file from another folder do not';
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
        if (text.includes(join(ROOT, '..'))) {
          broken.push([name, 'names the folder it was built in']);
        }

        broken.push(...SECRETS.filter(secret => secret.test(text)).map(secret => [name, String(secret.exec(text)?.[0])]));
      }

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

      expectNone('A dependency comes from elsewhere, or has no strong hash', broken);
      return `${count} packages in ${lockfiles.length} lockfiles`;
    }
  };
}
