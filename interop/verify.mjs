import { Browser } from 'happy-dom';
import { spawn } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

/*
  Builds a library of components with its wrappers for Angular and Vue, installs it in an application of each framework
  as npm would, then checks that the application type-checks (and that what it must refuse is refused), that its server
  renders the tags without the components, that its bundle holds none of the code of Xaendar it does not need, and that each
  binding works in a DOM.

  It uses the packages of dist/@xaendar, which `npm run build:projects` writes first.

  Usage: node interop/verify.mjs [angular] [vue]   (both when no name is given)
*/

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PACKAGES = join(ROOT, '../dist/@xaendar');
const LIBRARY = join(ROOT, 'library/dist/ui');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
// How long a page has to reach the state expected, in milliseconds
const TIMEOUT = 15000;

/**
 * Runs a command in a folder.
 *
 * @param command - The command line.
 * @param cwd - The folder.
 * @returns The exit code and what it wrote.
 */
function run(command, cwd) {
  return new Promise(resolve => {
    const child = spawn(command, { cwd, shell: true, env: { ...process.env, NG_CLI_ANALYTICS: 'false' } });
    let output = '';
    child.stdout.on('data', data => output += data);
    child.stderr.on('data', data => output += data);
    child.on('close', code => resolve({ code, output }));
  });
}

/**
 * Runs a command that has to succeed.
 *
 * @param command - The command line.
 * @param cwd - The folder.
 */
async function runOrFail(command, cwd) {
  const { code, output } = await run(command, cwd);
  if (code !== 0) {
    throw new Error(`${command} failed in ${cwd}:\n${output}`);
  }
}

/**
 * Fails unless two values are the same.
 *
 * @param what - What the values are.
 * @param actual - The value found.
 * @param expected - The one expected.
 */
function assertEqual(what, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: expected ${JSON.stringify(expected)}, found ${JSON.stringify(actual)}`);
  }
}

/**
 * Copies the packages of Xaendar where the library and the applications find them, and builds the library with the CLI
 * of those packages.
 */
async function buildLibrary() {
  const target = join(ROOT, 'node_modules/@xaendar');
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const packages = await readdir(PACKAGES).catch(() => {
    throw new Error('dist/@xaendar is missing: run npm run build:projects first');
  });
  await Promise.all(packages.map(name => cp(join(PACKAGES, name), join(target, name), { recursive: true })));
  await runOrFail(`"${process.execPath}" ../node_modules/@xaendar/cli/dist/cli.js build --libs`, join(ROOT, 'library'));
}

/**
 * Installs the dependencies of an application, from its lockfile, and the library built.
 *
 * @param app - The folder of the application.
 */
async function install(app) {
  await runOrFail(`${NPM} ci --ignore-scripts --no-audit --no-fund`, app);
  await cp(LIBRARY, join(app, 'node_modules/@acme/ui'), { recursive: true });
}

/**
 * Serves a folder on a port chosen by the system.
 *
 * @param root - The folder.
 * @returns The server.
 */
async function serve(root) {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(request.url.split('?')[0]);
    const file = join(root, normalize(path.endsWith('/') ? `${path}index.html` : path));
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

/**
 * Checks the HTML an application renders on the server: the tags with their children, never the content of the
 * components, whose classes no server can load.
 *
 * @param html - The HTML.
 */
function checkServerHtml(html) {
  for (const text of ['<ui-card', '<p>Hello Ada</p>', 'slot="footer"', 'id="model"', '<ui-switch', '<ui-list', '<ui-user']) {
    if (!html.includes(text)) {
      throw new Error(`The HTML of the server does not contain ${text}:\n${html}`);
    }
  }
}

/**
 * Checks that the application built holds nothing of what Xaendar needs only in development or to hydrate the pages of
 * its own server, as the configuration of the application asks.
 *
 * @param root - The folder of the application built.
 */
async function checkLeftOut(root) {
  const files = (await readdir(root, { recursive: true })).filter(file => file.endsWith('.js'));
  const code = (await Promise.all(files.map(file => readFile(join(root, file), 'utf-8')))).join('\n');
  assertEqual('The code of Xaendar the application does not need', ['data-xd-hydrate', 'a clone would hold a copy'].filter(text => code.includes(text)), []);
}

/**
 * Drives a built application in a DOM: the values it gives to the elements, the ones it reads back from them, and its
 * own changes given again.
 *
 * @param root - The folder of the application built, whose page holds the HTML of the server.
 * @param field - The id of the field bound to the email.
 * @param checkMore - The checks of one framework.
 */
async function drive(root, field, checkMore) {
  const server = await serve(root);
  const browser = new Browser({ settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  try {
    const page = browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const { document } = page.mainFrame.window;
    const find = selector => document.querySelector(selector);
    const waitFor = async (what, read, expected) => {
      const start = Date.now();
      while (true) {
        let actual;
        try {
          actual = read();
        } catch (error) {
          actual = String(error);
        }

        if (JSON.stringify(actual) === JSON.stringify(expected)) {
          return;
        }

        if (Date.now() - start > TIMEOUT) {
          assertEqual(what, actual, expected);
        }

        await new Promise(resolve => setTimeout(resolve, 20));
      }
    };
    const waitForState = (what, expected) => waitFor(what, () => JSON.parse(find('pre').textContent), expected);
    const readInputs = () => [find('ui-card').heading(), find('ui-card').tone(), find('ui-card').closable(), find('#model').value(), find(`#${field}`).value(), find('ui-switch').checked(), find('ui-list').items()];

    const state = { name: 'Ada', email: 'ada@acme.com', on: true, changes: 0, closed: '', picked: '', options: [true, false] };
    await waitForState('The first state', state);
    await waitFor('The inputs at the start', readInputs, ['Hi Ada', 'danger', true, 'Ada', 'ada@acme.com', true, ['a', 'b']]);
    assertEqual('The class made from an input', find('ui-card').shadowRoot.querySelector('h2').className, 'tone-danger');
    await waitFor('The inputs in onInit and in the first render', () => [find('ui-user').startedWith, find('ui-user').shadowRoot.textContent.trim()], ['Ada of blue', 'Ada: admin']);

    find('#model').value.set('Bob');
    find(`#${field}`).value.set('bob@acme.com');
    find('ui-switch').toggle();
    find('ui-list').itemPicked.dispatch('b');
    find('ui-option:last-child').selected.set(true);
    Object.assign(state, { options: [false, true], name: 'Bob', email: 'bob@acme.com', on: false, changes: 1, picked: 'b' });
    await waitForState('The state after the changes of the elements', state);
    await waitFor('The heading following the state', () => find('ui-card').heading(), 'Hi Bob');

    find('#close').click();
    Object.assign(state, { closed: 'method' });
    await waitForState('The state after the method of the element', state);

    find('#set').click();
    Object.assign(state, { name: 'Zoe', email: 'zoe@acme.com' });
    await waitForState('The state after a change of the application', state);
    await waitFor('The inputs after a change of the application', readInputs, ['Hi Zoe', 'danger', true, 'Zoe', 'zoe@acme.com', false, ['a', 'b']]);
    const user = find('ui-user');
    find('#remove').click();
    await waitFor('The element removed for good, destroyed', () => [user.isConnected, user.destroyed], [false, true]);
    await checkMore?.(find, waitFor);
  } finally {
    await browser.close();
    server.close();
  }
}

/**
 * Checks the Angular application.
 */
async function verifyAngular() {
  const app = join(ROOT, 'angular');
  await install(app);
  await runOrFail('npx ng build', app);

  // Each line of the template with an error names its code
  const source = (await readFile(join(app, 'src/errors.component.ts'), 'utf-8')).split('\n');
  const expected = source.flatMap((line, index) => line.match(/<!-- ((?:NG|TS)\d+) -->/)?.slice(1).map(code => `${index + 1} ${code}`) ?? []);
  const { output } = await run('npx ngc -p tsconfig.errors.json --noEmit', app);
  const found = Array.from(stripVTControlCharacters(output).matchAll(/errors\.component\.ts:(\d+):\d+ - error ((?:NG|TS)\d+)/g), ([, line, code]) => `${line} ${code}`);
  assertEqual('The errors of the compiler of Angular', found.sort(), expected.sort());

  const root = join(app, 'dist/browser');
  checkServerHtml(await readFile(join(root, 'index.html'), 'utf-8'));
  await checkLeftOut(root);
  await drive(root, 'form', async (find, waitFor) => {
    assertEqual('The attribute of a field not disabled', find('#saving').getAttribute('disabled'), null);
    assertEqual('The values of the form controls', [find('#control').value(), find('#rating').value()], ['control', 3]);
    find('#reset').click();
    await waitFor('The form control reset and disabled', () => [find('#control').value(), find('#control').disabled()], ['', true]);
    await waitFor('The fields disabled by their attribute, the one reset with its initial value', () => [find('#rating').value(), find('#rating').getAttribute('disabled'), find('#saving').getAttribute('disabled')], [0, '', '']);
    assertEqual('The field not touched yet', find('#form').classList.contains('ng-touched'), false);
    find('#form').dispatchEvent(new (find('#form').ownerDocument.defaultView.FocusEvent)('focusout'));
    await waitFor('The field touched', () => find('#form').classList.contains('ng-touched'), true);
    find('#step').dispatchEvent(new (find('#step').ownerDocument.defaultView.FocusEvent)('focusout'));
    await waitFor('Only the control the field has now touched', () => ['#step', '#previous'].map(field => [find(field).value(), find(field).classList.contains('ng-touched')]), [['next', true], ['previous', false]]);
  });
}

/**
 * Checks the Vue application.
 */
async function verifyVue() {
  const app = join(ROOT, 'vue');
  await install(app);
  await runOrFail(`${NPM} run build`, app);

  const { render } = await import(pathToFileURL(join(app, 'dist/server/server.js')).href);
  const html = await render();
  checkServerHtml(html);
  await checkLeftOut(join(app, 'dist/assets'));
  const page = join(app, 'dist/index.html');
  await writeFile(page, (await readFile(page, 'utf-8')).replace('<!--app-->', () => html), 'utf-8');
  await drive(join(app, 'dist'), 'named', async (find, waitFor) => {
    assertEqual('The class of the tag', find('ui-card').className, 'card');
    const items = find('ui-list').items();
    find('#add').click();
    await waitFor('The array changed in place', () => find('ui-list').items(), ['a', 'b', 'c']);
    find('#sort').click();
    await waitFor('The array reversed in place', () => find('ui-list').items(), ['c', 'b', 'a']);
    assertEqual('The array given before, left as it was', items, ['a', 'b']);
    for (const disabled of [null, '', null]) {
      await waitFor('The attribute disabling the field', () => find('#saving').getAttribute('disabled'), disabled);
      find('#save').click();
    }
  });
}

const VERIFY = { angular: verifyAngular, vue: verifyVue };
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(VERIFY);
await buildLibrary();
console.log('✔  library');
const results = await Promise.allSettled(names.map(async name => {
  await VERIFY[name]();
  console.log(`✔  ${name}`);
}));
for (const { reason } of results.filter(({ status }) => status === 'rejected')) {
  console.error(`✖  ${reason?.stack ?? reason}`);
  process.exitCode = 1;
}
