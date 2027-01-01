import { cp, readdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { connect, createServer as createTcpServer } from 'node:net';
import { join } from 'node:path';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { request, sendRaw, startServer } from './lib/network.mjs';
import { ORIGIN, run, SECRET, succeed, TARGET } from './lib/project.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

/*
  The attacks on the server of the application, the `server.ts` `xd new --ssr` writes, reached without the proxy.
*/

/**
 * Targets that leave a site, or write a header, where the check on them is wrong.
 */
const TARGETS = [
  '//evil.test', '///evil.test', '/\\evil.test', '\\\\evil.test', '\\/evil.test', '/\t/evil.test', '/\n/evil.test', '/.//evil.test', './/evil.test', '..//evil.test',
  'http://evil.test', 'http:evil.test', 'http:/evil.test', 'HTTP://evil.test', ' //evil.test', '\u0000//evil.test', '%2F%2Fevil.test', '/%2F/evil.test', '/%5Cevil.test',
  'javascript:alert(1)', 'data:text/html,x', '//evil.test\r\nX-Injected: 1', '/login\r\nX-Injected: 1', '/login\nX-Injected: 1', '/login\rX-Injected: 1', '/login%0d%0aX-Injected: 1',
  '/login\u560d\u560aX-Injected: 1', '//user@evil.test', '//evil.test:80', '//evil.test?', '//evil.test#', '//[::1]', '//0x7f.1', '/login\r\n\r\n<script>pwn()</script>', '//evil.test/..'
];

/**
 * Shapes of the URL of a page a guard protects.
 */
const GUARDED = [
  '/admin', '/admin/', '//admin', '/./admin', '/x/../admin', '/%61dmin', '/ADMIN', '/admin;a=1', '/admin%2f', '/admin%00', '/%2e/admin', '/admin/section',
  '/admin//section/', '/admin?x', '/x/%2e%2e/admin/section', '/admin/%2e%2e/admin/section', '/\\admin', '/admin.html', 'http://localhost/admin', 'http://user@evil.test/admin'
];

/**
 * Paths of files that are not in the build of the browser.
 */
const FILES = [
  '/../../.env', '/..%2f..%2f.env', '/%2e%2e/%2e%2e/.env', '/%2e%2e%2f%2e%2e%2f.env', '/..%5c..%5c.env', '/assets/..%2f..%2f..%2f.env', '/....//....//.env', '/.env', '/..%2fserver%2fentry-server.js',
  '/..%2f..%2fpackage.json', '/..%2f..%2fserver.ts', '/..%2f..%2f..%2foutside.html', '/%00/../../.env', '/.env%00.js', '/%', '/%c0%ae%c0%ae/.env', '/__proto__', '/constructor',
  '//..%2f..%2f.env', '/index.html', '/Index.html', '/%2fetc%2fpasswd', '/..%2f..%2f..%2f..%2f..%2f..%2f..%2f..%2fetc%2fpasswd', 'file:///etc/passwd'
];

/**
 * What the files the server never gives contain.
 */
const PRIVATE = [SECRET, '"devDependencies"', 'createServer(', 'RENDER_TIMEOUT', 'root:x:0', '<!--xd-ssr-->'];

/**
 * Pieces of HTML that a careless parser reads again and again.
 */
const REPEATED = ['<', '<div>', '&', '&amp;', '<!--', '<a a=1 ', "<a b='", '</p>', '<table><tr><td>', '<b><i>', '</', '<![CDATA[', '<a href=x>', '<select><option>', '<svg><p>', '<a href=&#x3a;'];

/**
 * HTML of a user that the parser of a page takes out of the element holding it.
 */
const ESCAPING = [
  '<tr><td>USER', '<td>USER', '<li>USER', '<dd>USER', '<div>USER', '<p>USER', '<b>USER</b>', '<table><table>USER', '<a><table><a>USER', '<h1><h2>USER', '<a href=/x>USER', '<tbody><tr><td>USER',
  '</td></tr></table>USER', '</li></ul>USER', '</p>USER', '</svg>USER', '</text></g></svg><p>USER', '<caption>USER', '<button><button>USER', '<table>USER', '<ul><li><li>USER', '<svg><p>USER', '<b><p></b>USER'
];

/**
 * The pages a shared cache may keep, or could before a guard learnt something of the visitor, and what each asks the API.
 */
const SHARED = {
  'a component': '/shared/page?path=api/me',
  'a header for a CDN': '/shared/cdn?path=api/me',
  'a header for a surrogate': '/shared/surrogate?path=api/me',
  'a header for nginx': '/shared/nginx?path=api/me',
  'a part sent later': '/shared/late',
  'a layout': '/shared/layout/page',
  'a preload': '/shared/preload',
  'an API opening a session': `/shared/page?path=${encodeURIComponent('api/me?header=Set-Cookie:session=opened')}`,
  'an answer kept by the server': `/shared/page?path=${encodeURIComponent('api/me?kept=1')}`,
  'a guard asking who the visitor is': '/shared/guard',
  'a guard renewing the session': `/shared/guard?guest=1&path=${encodeURIComponent('api/me?header=Set-Cookie:session=opened')}`,
  'a guard renewing the session of the visitor': `/shared/guard?path=${encodeURIComponent('api/me?header=Set-Cookie:session=opened')}`,
  'a guard asking in the language of the visitor': `/shared/guard?guest=1&path=${encodeURIComponent('api/me?header=Vary:Accept-Language')}`,
  'a guard on the session': '/shared/section/page',
  'a cookie a guard writes': '/shared/cookie/guard',
  'a cookie a preload writes': '/shared/cookie/preload'
};

/**
 * Reads the text of a page, without the comments its hydration needs.
 *
 * @param html - The page.
 * @returns The text.
 */
function readText(html) {
  return html.replace(/<!--.*?-->/gs, '');
}

/**
 * Reads the data a page carries for the browser to start from.
 *
 * @param html - The page.
 * @returns The data, as text.
 */
function readState(html) {
  return Array.from(html.matchAll(/<script type="application\/json"[^>]*>(.*?)<\/script>/gs), ([, text]) => text).join('\n');
}

/**
 * Tells whether a cache shared by many visitors may keep a response.
 *
 * @param headers - Its headers.
 * @returns `true` when one of the headers a cache reads allows it.
 */
function mayBeShared(headers) {
  return Object.entries(headers).some(([name, value]) => /^(?:(?:cdn-)?cache-control|surrogate-control|x-accel-expires)$/.test(name) && !/private|no-store|^0$/.test(value));
}

/**
 * Counts the files and the connections a process holds, on Linux.
 *
 * @param pid - The process.
 * @returns How many, 0 on another system.
 */
async function countDescriptors(pid) {
  return (await readdir(`/proc/${pid}/fd`).catch(() => [])).length;
}

/**
 * Asks the server what it uses (see `lib/memory.mjs`).
 *
 * @param server - Its process.
 * @param asked - `memory`, or `processor` for its time.
 * @returns The megabytes it keeps, or the milliseconds of processor it has used.
 */
function readUsage(server, asked = 'memory') {
  return new Promise(resolve => {
    server.once('message', resolve);
    server.send(asked);
  });
}

/**
 * Asks many pages, some at a time.
 *
 * @param count - How many.
 * @param together - How many at a time.
 * @param ask - Asks the page of an index.
 */
async function askMany(count, together, ask) {
  let next = 0;
  await Promise.all(Array.from({ length: together }, async () => {
    while (next < count) {
      await ask(next++);
    }
  }));
}

/**
 * The attacks on the server.
 *
 * @param context - The API, the port of the server and its process, and how many times to repeat the random attacks.
 * @returns The attacks, by name.
 */
export function serverAttacks({ api, port, program, rounds }) {
  /**
   * Checks that the server still answers.
   *
   * @param after - What was done to it.
   */
  const checkAlive = async after => {
    expect(!program.exited, `The server ended after ${after}:\n${program.output.slice(-1500)}`);
    const { status } = await request(port, '/login');
    expect(status === 200, `The server answers ${status} after ${after}`);
  };

  return {
    'Open redirects and header injection': async () => {
      const broken = [];
      const paths = ['/guard/', '/old/', '/go/', '/step/'].flatMap(route => TARGETS.map(target => route + encodeURIComponent(target)));
      for (const path of [...paths, '//step/evil.test', '/..//step/evil.test', '/x//step/evil.test', '/\\step/evil.test']) {
        const { status, headers, body } = await request(port, path);
        const left = headers.location !== undefined && new URL(headers.location, ORIGIN).origin !== ORIGIN;
        if (left || headers['x-injected'] || status === 0 || body.includes('<script>pwn')) {
          broken.push([path, status, headers.location ?? '']);
        }
      }

      expectNone('A redirect left the site or wrote a header', broken);
      for (const route of ['/guard/', '/old/', '/go/', '/step/']) {
        const { headers } = await request(port, `${route}login`);
        expect(headers.location !== undefined, `${route} redirects nobody: the attack checks nothing`);
      }

      return `${paths.length + 4} requests with ${TARGETS.length} targets`;
    },

    'Bypassing a guard': async () => {
      const allowed = await request(port, '/admin', { headers: { cookie: 'user=ada' } });
      expect(readText(allowed.body).includes('the secret of ada'), 'The page is not shown to who may see it: the attack checks nothing');
      const broken = [];
      for (const path of GUARDED) {
        const { body, status } = await request(port, path);
        if (readText(body).includes('the secret of')) {
          broken.push([path, status]);
        }
      }

      expectNone('The page was rendered without its guard', broken);

      // A guard reads the parameter of its own route, never the one of the same name of the route nested in it
      const headers = { cookie: 'user=ada' };
      const own = await request(port, '/accounts/ada/invoices/7', { headers });
      const other = await request(port, '/accounts/bob/invoices/ada', { headers });
      expect(!readText(other.body).includes('tongue:'), 'The guard read the parameter of the nested route: the page of another account was shown');
      expect(readText(own.body).includes('tongue:'), 'The page of the account is not shown to its user: the attack checks nothing');

      // The guard of a child fails before the one of its parent refuses
      api.received.length = 0;
      await request(port, '/closed/child', { headers });
      expect(!api.received.some(({ url }) => url === '/api/closed'), 'The data of a page its guard refuses was loaded, since the guard of its child failed');
      return `${GUARDED.length} shapes of its URL, a parameter named twice, a child that fails`;
    },

    'Reading files': async () => {
      const [asset] = await readdir(join(TARGET, 'dist/client/assets'));
      expect((await request(port, `/assets/${asset}`)).body === await readFile(join(TARGET, 'dist/client/assets', asset), 'utf-8'), 'The files of the build are not served: the attack checks nothing');
      const broken = [];
      for (const path of FILES) {
        const { body } = await request(port, path);
        const found = PRIVATE.filter(text => body.includes(text));
        if (found.length) {
          broken.push([path, found]);
        }
      }

      expectNone('A private file was served', broken);
      await checkAlive('the paths of the files');
      return `${FILES.length} paths`;
    },

    'Mixing two users': async () => {
      const broken = [];
      await askMany(600, 60, async index => {
        const user = `user${index}x`;
        const path = index % 3 ? `/api?q=text${index}x` : '/admin';
        const { body } = await request(port, path, { headers: { cookie: `user=${user}` } });
        const others = Array.from(body.matchAll(/(?:user|text)(\d+)x/g), ([, id]) => Number(id)).filter(id => id !== index);
        if (others.length || !body.includes(user)) {
          broken.push([path, user, others]);
        }
      });
      expectNone('A page held the data of another user, or not its own', broken);

      const tongues = ['it', 'de', 'fr', 'ja'];
      await askMany(200, 40, async index => {
        const tongue = tongues[index % tongues.length];
        const { body } = await request(port, '/tongue', { headers: { 'x-tongue': tongue } });
        const read = Array.from(readText(body).matchAll(/tongue:(\w*)/g), ([, name]) => name);
        if (read.length !== 3 || read.some(name => name !== tongue)) {
          broken.push([tongue, read]);
        }
      });
      expectNone('A page was written in the language of another visitor', broken);
      return '600 requests, 60 at a time, and 200 in four languages';
    },

    'Stealing cookies through an API': async () => {
      api.stolen.length = 0;
      await request(port, '/leaving', { headers: { cookie: 'user=ada' } });
      expect(api.stolen.length > 0, 'The other site was never asked: the attack checks nothing');
      expectNone('The other site received a cookie or a token', api.stolen.filter(({ headers }) => headers.cookie || headers.authorization));
      return `${api.stolen.length} requests sent to another site`;
    },

    'Forged Host header': async () => {
      const broken = [];
      const forged = [{ host: 'evil.test' }, { host: 'evil.test:80' }, { host: 'a/../../b?c#d@evil.test' }, { 'x-forwarded-host': 'evil.test' }, { forwarded: 'host=evil.test' }];
      for (const headers of forged) {
        api.received.length = 0;
        const head = await request(port, '/head?t=x', { headers });
        const page = await request(port, '/api?q=x', { headers });
        const asked = api.received.length > 0 && api.received.every(({ headers: { host } }) => host === `localhost:${api.port}`);
        if (head.status && (head.body.includes('evil.test') || !head.body.includes(ORIGIN)) || page.status && !asked) {
          broken.push(headers);
        }
      }

      expectNone('The host of the request reached the page or the API', broken);
      return `${forged.length} headers`;
    },

    'Request smuggling and malformed requests': async () => {
      const host = 'Host: a\r\n';
      const smuggled = `GET /admin HTTP/1.1\r\n${host}\r\n`;
      const requests = {
        'two ways of telling the length': `POST /login HTTP/1.1\r\n${host}Content-Length: 4\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n${smuggled}`,
        'two lengths': `POST /login HTTP/1.1\r\n${host}Content-Length: 4\r\nContent-Length: 6\r\n\r\nabcdef`,
        'a wrong encoding': `POST /login HTTP/1.1\r\n${host}Transfer-Encoding: xchunked\r\n\r\n0\r\n\r\n`,
        'a space in the encoding': `POST /login HTTP/1.1\r\n${host}Transfer-Encoding : chunked\r\n\r\n0\r\n\r\n`,
        'line feeds alone': 'GET /login HTTP/1.1\nHost: a\n\n',
        'no host': 'GET /login HTTP/1.1\r\n\r\n',
        'two hosts': `GET /login HTTP/1.1\r\n${host}Host: b\r\n\r\n`,
        'an absolute URL': `GET http://evil.test/admin HTTP/1.1\r\n${host}\r\n`,
        'a wrong absolute URL': `GET http://[ HTTP/1.1\r\n${host}\r\n`,
        'CONNECT': 'CONNECT evil.test:443 HTTP/1.1\r\nHost: evil.test\r\n\r\n',
        'OPTIONS *': `OPTIONS * HTTP/1.1\r\n${host}\r\n`,
        'TRACE': `TRACE /login HTTP/1.1\r\n${host}Cookie: secret=1\r\n\r\n`,
        'an upgrade': `GET /login HTTP/1.1\r\n${host}Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n`,
        'Expect': `POST /login HTTP/1.1\r\n${host}Expect: zzz\r\n\r\n`,
        'a wrong host': 'GET /login HTTP/1.1\r\nHost: a/../../b?c#d@e\r\n\r\n',
        'a null byte': `GET /login HTTP/1.1\r\n${host}X: a\0b\r\n\r\n`,
        'bytes that are no text': Buffer.from(`GET /login HTTP/1.1\r\n${host}X: \xff\xfe\r\nCookie: a=\xe9\r\n\r\n`, 'latin1'),
        'two requests at once': `GET /login HTTP/1.1\r\n${host}\r\n${smuggled}`,
        'HEAD of a page sent in parts': `HEAD /stream?q=x HTTP/1.1\r\n${host}\r\n`
      };
      const broken = [];
      for (const [name, data] of Object.entries(requests)) {
        const answer = await sendRaw(port, data);
        if (readText(answer).includes('the secret of') || answer.includes('secret=1')) {
          broken.push(name);
        }

        await checkAlive(name);
      }

      expectNone('A malformed request reached the guarded page or was echoed', broken);
      const allowed = await sendRaw(port, `GET /admin HTTP/1.1\r\n${host}Cookie: user=ada\r\nConnection: close\r\n\r\n`, 2000);
      expect(readText(allowed).includes('the secret of ada'), 'A right request does not reach the page: the attack checks nothing');
      return `${Object.keys(requests).length} raw requests`;
    },

    'Exhausting the server': async () => {
      for (const [path, text] of [['/api?q=shown', 'q=shown'], ['/doc/mine', 'document mine'], ['/stream?q=shown', 'shown']]) {
        const { status, body } = await request(port, path);
        expect(status === 200 && readText(body).includes(text), `${path} answered ${status} without its text: the attack checks nothing`);
      }

      // The first pages load the modules and fill the caches of Node
      await askMany(2000, 40, index => request(port, `/api?q=first${index}`));
      const before = await readUsage(program.child);
      const count = 6000 * rounds;
      await askMany(count, 40, index => request(port, `/doc/${index}?q=${index}`));

      const cut = 600;
      await askMany(cut, 30, index => new Promise(resolve => {
        const socket = connect(port, 'localhost', () => socket.write(`GET /stream?q=${index % 5 ? 'x' : 'big'}&ms=${index % 60} HTTP/1.1\r\nHost: a\r\n\r\n`));
        socket.on('error', () => undefined);
        socket.on('close', resolve);
        setTimeout(() => socket.resetAndDestroy(), index % 90);
      }));
      await checkAlive('the streams cut');
      // What the last pages left goes with their timers, within seconds
      let growth = Infinity;
      for (let second = 0; second < 30 && growth >= 20; second++) {
        await wait(second && 1000);
        growth = await readUsage(program.child) - before;
      }

      expect(growth < 20, `The server keeps ${growth} MB more`);

      // A page that waits for nothing is answered before the ones waiting end, however slow the machine is
      let ended = 0;
      const waiting = Array.from({ length: 1000 }, () => request(port, '/waiting').finally(() => ended++));
      await wait(1500);
      const meanwhile = await request(port, '/login');
      expect(meanwhile.status === 200 && ended < 500, `A page answered ${meanwhile.status} once ${ended} of the ones waiting had ended`);
      const longest = Math.max(...(await Promise.all(waiting)).map(({ ms }) => ms));
      expect(longest < 25_000, `A page waited ${longest} ms`);
      return `${count} different URLs, ${cut} streams cut (${growth} MB kept), 1000 pages waiting at once`;
    },

    'Slow patterns': async () => {
      const slow = [];
      const long = {
        'segments': [`/${'q/'.repeat(3000)}`],
        'slashes': ['/'.repeat(15_000)],
        'dots': [`/${'a/../'.repeat(3000)}`],
        'encoded slashes': [`/doc/${'%2F'.repeat(5000)}`],
        'keys': [`/login?${Array.from({ length: 2000 }, (_, index) => `k${index}=`).join('&')}`],
        'one key': [`/login?${'a&'.repeat(7000)}`],
        'ampersands': [`/login?${'&'.repeat(15_000)}`],
        'languages': ['/login', { headers: { 'accept-language': Array.from({ length: 2000 }, (_, index) => `aa-${index}`).join(',') } }],
        'cookies': ['/login', { headers: { cookie: 'a=b;'.repeat(3500) } }]
      };
      for (const text of REPEATED) {
        long[text] = [`/html?n=${Math.floor(256_000 / text.length)}&h=${encodeURIComponent(text)}`];
      }

      for (const [name, parameters] of Object.entries(long)) {
        const { ms, status } = await request(port, ...parameters);
        if (ms > 5000 || status === 0) {
          slow.push([name, Math.round(ms), status]);
        }
      }

      expectNone('A request took more than 5 s, or had no answer', slow);
      const { status, body } = await request(port, `/html?n=1000&h=${encodeURIComponent('<b>shown</b>')}`);
      expect(status === 200 && body.split('<b>shown</b>').length > 1000, `The page answered ${status} without the HTML it was given: the attack checks nothing`);

      // Links that keep the parameters of the page: eight times as many cost about eight times as much, never the square
      const measure = async count => {
        const path = `/tabs?${Array.from({ length: count }, (_, index) => `${index.toString(36)}=`).join('&')}`;
        const before = await readUsage(program.child, 'processor');
        for (let i = 0; i < 10; i++) {
          const { status, body } = await request(port, path);
          expect(status === 200 && body.includes(`${(count - 1).toString(36)}=`), `The links do not keep ${count} parameters: the attack checks nothing`);
        }

        return await readUsage(program.child, 'processor') - before;
      };
      await measure(400);
      const few = await measure(400);
      const many = await measure(3200);
      expect(many < few * 16, `The links of a page took ${Math.round(many)} ms of processor for 3200 parameters, ${Math.round(few)} ms for 400`);
      return `${Object.keys(long).length} requests, of 256 KB of HTML the longest, and links keeping 3200 parameters`;
    },

    'Errors on purpose': async () => {
      const places = ['init', 'template', 'effect', 'watch', 'timer'].map(at => `/failing?at=${at}`);
      for (const path of [...places, '/nested', '/stream?q=fail', '/rows?keys={']) {
        const { status } = await request(port, path);
        expect(status === 200 || status === 500, `${path} answered ${status}`);
        await checkAlive(path);
      }

      expect((await request(port, '/failing?at=init')).status === 500, 'The page throws no error: the attack checks nothing');
      const { status } = await request(port, '/deep');
      expect(status === 200, `A page given data 20,000 levels deep answered ${status}`);

      const small = await startServer(api, 'server.ts', { args: ['--max-old-space-size=1024'] });
      const chain = await request(small.port, '/chain?depth=1500');
      expect(!small.program.exited, `1500 components waiting one in another ended the server:\n${small.program.output.slice(-800)}`);
      expect(chain.status === 200 && readText(chain.body).includes('left 0'), `The page of 1500 components waiting one in another answered ${chain.status}`);
      small.program.stop();
      return `${places.length + 3} pages, a nesting without end, data 20,000 levels deep, 1500 components waiting one in another`;
    },

    'A request nobody awaits': async () => {
      const at = program.output.length;
      await askMany(20, 5, () => request(port, '/floating'));
      await wait(300);
      await checkAlive('the requests nobody awaits');
      expect(program.output.includes('A promise nobody handles', at), 'No promise was left to itself: the attack checks nothing');

      // Node ends the process at the first rejection nothing handles
      const bare = await startBareServer(api);
      api.received.length = 0;
      await askMany(20, 5, () => request(bare.port, '/forgetful'));
      await wait(500);
      expect(!bare.program.exited, `An answer nobody reads to its end stopped the server:\n${bare.program.output.slice(-800)}`);
      bare.program.stop();
      // The page may end before its request leaves
      expect(api.received.some(({ url }) => url === '/api/half'), 'The API was not asked: the attack checks nothing');
      return '20 pages, and 20 reading an answer that never ends';
    },

    'Visitors who leave': async () => {
      const before = api.open.size;
      const asked = api.received.length;
      const leave = delay => new Promise(resolve => {
        const socket = connect(port, 'localhost', () => {
          socket.write('GET /waiting HTTP/1.1\r\nHost: a\r\n\r\n', () => setTimeout(() => socket.resetAndDestroy(), delay));
        });
        socket.on('error', () => undefined);
        socket.on('close', resolve);
      });
      // On a busy machine the server may take longer than that to ask the API
      for (let delay = 150; delay < 3000 && api.received.length <= asked + 100; delay *= 2) {
        await askMany(200, 50, () => leave(delay));
      }

      // One at a time and at once, while the server still looks for the page among its files
      for (let i = 0; i < 400; i++) {
        await leave(i % 4);
      }

      expect(api.received.length > asked + 100, 'The server did not ask the API for the visitors: the attack checks nothing');
      // A page gives up on its own after ten seconds, and the API answers after a minute
      const left = performance.now();
      while (api.open.size > before && performance.now() - left < 6000) {
        await wait(100);
      }

      expect(api.open.size <= before, `${api.open.size - before} requests to the API are open six seconds after their visitors left`);
      return '600 visitors, no request to the API left open';
    },

    'Personal pages kept by a cache': async () => {
      const guarded = await request(port, '/admin', { headers: { cookie: 'user=ada' } });
      const open = await request(port, '/login');
      expect(guarded.headers['cache-control'] === 'no-store', `The guarded page was sent with Cache-Control ${guarded.headers['cache-control']}`);
      expect(open.headers['cache-control'] === 'private, no-cache', `A page was sent with Cache-Control ${open.headers['cache-control']}`);
      expect(open.headers['x-content-type-options'] === 'nosniff', 'A page was sent without nosniff');

      const broken = [];
      let kept = 0;
      for (const [name, path] of Object.entries(SHARED)) {
        api.received.length = 0;
        const { headers, body, status } = await request(port, path, { headers: { cookie: 'user=ada', ...name.includes('language') && { 'accept-language': 'xx-ada' } } });
        const personal = path.includes('cookie') ? headers['set-cookie'] : path.includes('section') || api.received.length > 0;
        expect(status === 200 && personal, `${name}: ${status}, and nothing of the visitor was read or written: the attack checks nothing`);
        const shared = mayBeShared(headers);
        kept += shared;
        if (shared && (body.includes('ada') || headers['set-cookie'])) {
          broken.push([name, headers]);
        }
      }

      expectNone('A cache may keep a page holding what one visitor alone may see', broken);
      expect(kept >= 7, `Only ${kept} pages may be kept by a cache: the attack checks nothing`);
      const anyone = await request(port, `/shared/guard?guest=1&tongue=en&path=${encodeURIComponent('api/me?header=Vary:Accept-Language')}`, { headers: { cookie: 'user=ada' } });
      expect(mayBeShared(anyone.headers), 'A page of nobody is kept by no cache: the attack checks nothing');

      const traced = await startServer(api, 'server.ts', { env: { TRACE: '1' } });
      const { headers } = await request(traced.port, '/admin', { headers: { cookie: 'user=ada' } });
      const learnt = await request(traced.port, '/shared/preload', { headers: { cookie: 'user=ada' } });
      traced.program.stop();
      expect(headers['cache-control'] === 'no-store', `The guarded page was sent with Cache-Control ${headers['cache-control']} while its guards are traced`);
      expect(learnt.body.includes('user=ada'), 'No initializer learns who the visitor is: the attack checks nothing');
      expect(!mayBeShared(learnt.headers), 'A cache may keep a page showing what an initializer learnt of its visitor');

      // The server that chooses the language by the headers of the request, whose manifest `xd build` writes for the mode `runtime` of `i18n`
      const dist = 'dist-tongues';
      await cp(join(TARGET, 'dist'), join(TARGET, dist), { recursive: true });
      await writeFile(join(TARGET, dist, 'i18n.json'), JSON.stringify({ mode: 'runtime', url: 'none', base: '/', locales: ['en', 'it'], sourceLocale: 'en' }));
      const spoken = await startBareServer(api, dist);
      const varied = await request(spoken.port, '/shared/varied', { headers: { authorization: 'Basic of-ada' } });
      spoken.program.stop();
      const { vary = '' } = varied.headers;
      expect(varied.body.includes('of-ada') && /accept-language/i.test(vary), `The page varies on ${vary}, and shows its visitor or not: the attack checks nothing`);
      expect(/authorization/i.test(vary), `A cache may give the page of a visitor to who asks without their Authorization: it varies on ${vary}`);
      return `no-store when guarded, private otherwise, and ${Object.keys(SHARED).length} pages of routes a cache may keep`;
    },

    'Headers an interceptor passes on': async () => {
      const headers = { cookie: 'user=ada', authorization: 'Basic of-ada' };
      const passing = {
        'the cookies': ['passed=cookie', /user=ada/],
        'the Authorization': ['passed=authorization', /of-ada/],
        'both': ['passed=cookie&passed=authorization', /user=ada.*of-ada/s]
      };
      const broken = [];
      for (const [name, [query, personal]] of Object.entries(passing)) {
        const path = encodeURIComponent(`api/me?${query}`);
        // The route has given its headers already: the page is for everyone
        api.received.length = 0;
        const shared = await request(port, `/shared/page?path=${path}`, { headers });
        expect(shared.status === 200 && mayBeShared(shared.headers) && api.received.length > 0, `${name}: no page a cache may keep asked the API: the attack checks nothing`);
        if (/ada/.test(shared.body)) {
          broken.push([name, 'the page a cache may keep', readText(shared.body).match(/.{0,80}ada.{0,40}/)?.[0]]);
        }

        // The guard asks before they are given, without credentials: what it learns is what the interceptor passed on
        const guarded = await request(port, `/shared/guard?guest=1&path=${path}`, { headers });
        expect(personal.test(guarded.body), `${name}: the guard learns nothing of the visitor: the attack checks nothing`);
        if (guarded.headers['cache-control'] !== 'no-store' || mayBeShared(guarded.headers)) {
          broken.push([name, 'the page whose guard asked', guarded.headers['cache-control']]);
        }
      }

      expectNone('A cache may keep what an interceptor passed on of a visitor', broken);
      const anyone = await request(port, '/shared/guard?guest=1', { headers });
      expect(mayBeShared(anyone.headers), 'No cache keeps the page whose guard passes on nothing: the attack checks nothing');
      return `${Object.keys(passing).length * 2} pages of routes a cache may keep`;
    },

    'Data written for the browser': async () => {
      const me = parameters => `/api?path=${encodeURIComponent(`api/me?${parameters}`)}`;
      const headers = { cookie: 'user=ada' };
      const crossed = { ...headers, 'sec-fetch-site': 'cross-site' };
      expect(readState((await request(port, me('x=1'), { headers })).body).includes('user=ada'), 'A page carries no data: the attack checks nothing');
      const cases = {
        'a page a link of another site opens, whose answer depends on the cookies': [me('header=Vary:Cookie'), crossed],
        'a page a link of another site opens, whose answer is private': [me('header=Cache-Control:private'), crossed],
        'an answer to a token of the server': [me('signed=twice'), headers],
        'an answer the server gives itself to a page a cache may keep': [`/shared/page?path=${encodeURIComponent('api/me?alone=1')}`, headers]
      };
      const broken = [];
      for (const [name, [path, sent]] of Object.entries(cases)) {
        const { body } = await request(port, path, { headers: sent });
        expect(/api\/me|answered alone/.test(readText(body).replace(readState(body), '')), `${name}: the page does not show the answer: the attack checks nothing`);
        if (/api\/me|answered alone/.test(readState(body).replace(/"[^"]*":/g, ''))) {
          broken.push([name, readState(body)]);
        }
      }

      // As xd prerender renders it: for nobody
      await writeFile(join(TARGET, 'written.mjs'), `const [, , origin, ...urls] = process.argv;
process.env.API_ORIGIN = origin;
const { render } = await import('./dist/server/entry-server.js');
const pages = [];
for (const url of urls) {
  pages.push((await render(url)).html);
}

process.stdout.write(\`PAGES\${JSON.stringify(pages)}\`, () => process.exit());
`);
      const paths = [me('x=1'), me('header=Vary:Cookie'), me('header=Cache-Control:private'), me('header=Set-Cookie:session=opened')];
      const output = await succeed(run(process.execPath, ['written.mjs', `http://localhost:${api.port}`, ...paths], TARGET), 'The rendering of the pages for nobody');
      const [open, ...written] = JSON.parse(output.slice(output.indexOf('PAGES') + 5)).map(readState);
      expect(open.includes('api/me'), 'A page written for nobody carries no data: the attack checks nothing');
      written.forEach((state, index) => state.includes('markup') && broken.push(['a page written for nobody', paths[index + 1]]));
      expectNone('A page carries data the browser would not have received', broken);

      const { headers: { 'set-cookie': given } } = await request(port, me('signed=once&header=Set-Cookie:session=of-the-server'), { headers });
      expect(!given, `The visitor received the session of the server: ${given}`);
      const { body: first } = await request(port, me('kept=1'), { headers: { cookie: 'user=ada' } });
      expect(first.includes('user=ada'), 'The first visitor does not see their data: the attack checks nothing');
      for (const cookie of ['user=bob', '']) {
        const { body } = await request(port, me('kept=1'), { headers: { cookie } });
        expect(!body.includes('user=ada'), `The server kept the data of a visitor for ${cookie || 'a guest'}`);
      }

      return `${Object.keys(cases).length + written.length} pages, the session of the server and an answer it keeps`;
    },

    'Failing pages and the cookies of others': async () => {
      const broken = [];
      const seen = { throw: 0, slow: 0, guest: 0, page: 0 };
      await Promise.all(Array.from({ length: 48 }, async (_, index) => {
        const how = ['throw', 'slow', 'guest', 'page'][index % 4];
        const path = `api/me?ms=${index % 7 * 5}${how === 'guest' ? '' : `&header=Set-Cookie:session=s${index}x`}`;
        const { status, headers } = await request(port, `/renew/${how}?path=${encodeURIComponent(path)}`, { headers: { cookie: `user=u${index}x` } });
        const given = String(headers['set-cookie'] ?? '');
        const right = how === 'guest' ? given === '' : given.includes(`session=s${index}x`) && given.split('session=').length === 2;
        seen[how] += status === (how === 'page' ? 200 : 500);
        if (!right || given && headers['cache-control'] !== 'no-store') {
          broken.push([how, index, status, given, headers['cache-control'] ?? '']);
        }
      }));
      expect(Object.values(seen).every(count => count === 12), `The pages did not end as they should: ${JSON.stringify(seen)}`);
      expectNone('A page failed with the cookies of another visitor, without its own, or for a cache to keep', broken);
      return '48 visitors at once, 36 pages failing, 24 with the same error';
    },

    'Requests a page makes the server send': async () => {
      // An address of the network of the server, reached by TLS or not
      const reached = [];
      const internal = createTcpServer(socket => {
        reached.push(socket.remotePort);
        socket.on('error', () => undefined);
        socket.destroy();
      });
      await new Promise(resolve => internal.listen(0, '127.0.0.1', resolve));
      const address = `127.0.0.1:${internal.address().port}/private`;
      await request(port, `/api?path=${encodeURIComponent(`http://${address}`)}`);
      expect(reached.length > 0, 'The address is not reached when the page asks it: the attack checks nothing');
      reached.length = 0;
      const targets = [`https:${address}`, `https:/${address}`, `HTTPS:${address}`, `https:\\${address}`, `\thttps:${address}`];
      // The page itself reads these as addresses of its own site, and lets them through
      const passing = targets.filter(target => new URL(target, ORIGIN).origin === ORIGIN);
      expect(passing.length >= 4, 'The check of the page refuses every address: the attack checks nothing');
      for (const target of passing) {
        await request(port, `/api?path=${encodeURIComponent(target)}`);
      }

      internal.close();
      expect(!reached.length, `${reached.length} requests reached an address of the network of the server`);

      // A segment of a path the visitor writes
      const headers = { cookie: 'user=ada' };
      api.received.length = 0;
      await request(port, '/member?id=7', { headers });
      expect(api.received.some(({ url }) => url === '/api/users/7/profile'), 'The profile is not asked: the attack checks nothing');
      api.received.length = 0;
      for (const id of ['..', '.', '', '../admin', '..%2f..', 'a/../..', '..?x=', '..#', '..\\..']) {
        await request(port, `/member?id=${encodeURIComponent(id)}`, { headers });
      }

      expectNone('A segment led to another address of the API', api.received.map(({ url }) => url).filter(url => !/^\/api\/users\/[^/?#]+\/profile$/.test(url)));

      // What the page tells of a request that failed
      const failures = [
        'api/x?status=503&token=TOKEN',
        `api/x?status=302&header=${encodeURIComponent('Location:/api/y?status=404&token=TOKEN')}`
      ];
      for (const path of failures) {
        const { body } = await request(port, `/api?path=${encodeURIComponent(path)}`);
        const text = readText(body);
        expect(/HttpError|503|404/.test(text), 'The page does not show its error: the attack checks nothing');
        expect(!body.includes(`localhost:${api.port}`), `The page tells the address of the API inside the network: ${text.match(/.{0,80}localhost.{0,40}/)?.[0]}`);
        expect(!body.includes('TOKEN'), `The page tells the query of a request that failed: ${text.match(/.{0,80}TOKEN.{0,40}/)?.[0]}`);
      }

      // An API whose requests come back to the server of the pages
      let round = 0;
      const back = createServer((incoming, response) => {
        round++;
        request(looping.port, incoming.url, { headers: incoming.headers }).then(({ status, body }) => response.writeHead(status || 502).end(body));
      });
      await new Promise(resolve => back.listen(0, 'localhost', resolve));
      const looping = await startServer({ port: back.address().port });
      const answer = await request(looping.port, '/api/me');
      looping.program.stop();
      back.close();
      back.closeAllConnections();
      expect(round > 0, 'The page asked nothing: the attack checks nothing');
      expect(round < 5 && answer.status === 200, `A page had the server ask itself ${round} times, and answered ${answer.status}`);
      return `${passing.length} addresses, 9 segments, ${failures.length} failures, a request that comes back`;
    },

    'Forging the console of the server': async () => {
      const at = program.output.length;
      const forged = 'FORGED: all is well';
      const paths = [
        `api/log?status=500&x=%0A${forged}`, `api/log?status=500&x=\n${forged}`, `api/log?status=500&x=\r${forged}`, `api/log?status=500&x=\u001b[2K${forged}`, 'api/log?status=500&x=%c%c%s%o'
      ];
      for (const path of paths) {
        await request(port, `/api?path=${encodeURIComponent(path)}`);
      }

      // The path of a page that fails is no format, which would take its error away
      await request(port, '/failing/%c3%a9%c%s?at=init');
      for (let tenth = 0; tenth < 50 && !program.output.includes('Failing in init', at); tenth++) {
        await wait(100);
      }

      const written = program.output.slice(at);
      const lines = written.split(/[\n\r]/);
      expect(lines.filter(line => line.includes('/api/log')).length === paths.length, `The requests that failed are not all on the console: the attack checks nothing\n${written}`);
      expectNone('A visitor wrote a line on the console of the server', lines.filter(line => line.trim().startsWith(forged) || line.includes('\u001b')));
      expect(written.includes('%c3%a9') && written.includes('Failing in init'), `The error of a page is not on the console:\n${written.slice(-600)}`);
      return `${paths.length} requests and the path of a page`;
    },

    'HTML written by the server': async () => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        // What the parser of a browser makes of the page, no script run: the elements out of the ones given the HTML of a user
        const outline = html => page.evaluate(text => {
          const read = root => Array.from(root.childNodes, node => {
            if (node instanceof Element) {
              return `<${node.localName}>${node.shadowRoot ? read(node.shadowRoot) : ''}${node.hasAttribute('data-host') ? '' : read(node)}`;
            }

            return node instanceof Text ? node.data.trim() : '';
          }).join('');
          return read(Document.parseHTMLUnsafe(text).querySelector('target-root').shadowRoot);
        }, html);
        const empty = await outline((await request(port, '/hosts?h=')).body);
        expect(empty.includes('<svg><text>'), 'The page has no element to fill: the attack checks nothing');
        const broken = [];
        for (const html of ESCAPING) {
          const { body } = await request(port, `/hosts?h=${encodeURIComponent(html)}`);
          expect(body.includes('USER'), `${html} is not in the page: the attack checks nothing`);
          const found = await outline(body);
          if (found !== empty) {
            broken.push([html, found.slice(0, 300)]);
          }
        }

        expectNone('The HTML of a user left the element it was given to', broken);

        const image = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" onload="pwn()"><script>pwn()</script></svg>';
        const texts = ['x"><script>pwn()</script>', "x' onclick='pwn()", 'x" onclick="pwn()" y="', '"><img src=x onerror=pwn()>', image];
        for (const text of texts) {
          const { body } = await request(port, `/values?q=${encodeURIComponent(text)}`);
          const [found, kept, followed] = await page.evaluate(html => {
            const { shadowRoot } = Document.parseHTMLUnsafe(html).querySelector('target-root').shadowRoot.querySelector('values-page');
            const all = Array.from(shadowRoot.querySelectorAll('*'));
            const read = selector => Array.from(shadowRoot.querySelectorAll(selector), element => ['href', 'src', 'data', 'poster'].map(name => element.getAttribute(name)).find(value => value !== null) ?? '');
            return [
              all.filter(({ localName, attributes }) => localName === 'script' || Array.from(attributes).some(({ name }) => name.startsWith('on'))).map(({ outerHTML }) => outerHTML),
              read('.shows'),
              read('.follows')
            ];
          }, body);
          expect(body.includes('id="toggled"') && kept.length === 2, 'The page has no element to fill: the attack checks nothing');
          found.length && broken.push([text, found]);
          if (text === image) {
            expect(kept.every(value => value === image), 'An image in a data: URL is not shown: the attack checks nothing');
            followed.some(value => value) && broken.push([text, followed]);
          }
        }

        expectNone('A text of a user became markup, or a page to open', broken);
        return `${ESCAPING.length} documents in 12 elements, ${texts.length} texts in 9 attributes`;
      } finally {
        await browser.close();
      }
    },

    'Pages that leave something behind': async () => {
      expect(readText((await request(port, '/kept?how=timer')).body).includes('5000'), 'The page is not rendered: the attack checks nothing');
      await askMany(300, 20, () => request(port, '/kept'));
      const grown = [];
      const cookie = `user=ada; filler=${'x'.repeat(8000)}`;
      for (const how of ['defined', 'defined-later', 'effect', 'timer']) {
        const ask = count => askMany(count, 20, () => request(port, `/kept?how=${how}`, { headers: { cookie, 'x-tongue': 'it' } }));
        await ask(100);
        const before = await readUsage(program.child);
        await ask(1500);
        let growth = Infinity;
        for (let second = 0; second < 10 && growth >= 12; second++) {
          await wait(second && 1000);
          growth = await readUsage(program.child) - before;
        }

        grown.push([how, growth]);
      }

      expectNone('The server keeps the pages it has sent, in MB', grown.filter(([, growth]) => growth >= 12));
      return `6000 pages (${grown.map(([, growth]) => growth).join(', ')} MB kept)`;
    },

    'Flooding a connection': async () => await floodConnections(api),

    'Visitors who never read': async () => {
      const read = await holdConnections(api);
      expectNone('A connection nobody read stayed open', read.filter(complete => complete));
      return `${read.length} connections closed`;
    }
  };
}

/**
 * Starts the server of another framework, which has the pages of the application but not the errors nobody handles.
 *
 * @param api - The API of the server.
 * @param dist - The folder of the build it answers with.
 * @returns Its port and its process.
 */
async function startBareServer(api, dist = 'dist') {
  const file = `server-${dist}.ts`;
  await writeFile(join(TARGET, file), `import { createRequestHandler } from '@xaendar/common/node';
import { createServer } from 'node:http';
const handler = await createRequestHandler({ dist: import.meta.dirname + '/${dist}', fallback: '' });
createServer(handler).listen(Number(process.env.PORT), () => console.log('Listening on it'));
`);
  return await startServer(api, file);
}

/**
 * Opens connections that ask a big page and read it only once the server should have closed them, on a server of their
 * own. Its limit, a minute, is a second here: a connection with a page left to send is closed by the second one.
 *
 * @param api - The API of the server.
 * @returns Whether each one still received the whole page.
 */
async function holdConnections(api) {
  const source = await readFile(join(TARGET, 'server.ts'), 'utf-8');
  const shorter = source.replace('.setTimeout(60_000)', '.setTimeout(1_000)');
  expect(shorter !== source, 'server.ts closes no idle connection');
  await writeFile(join(TARGET, 'server-idle.ts'), shorter);
  const { port, program } = await startServer(api, 'server-idle.ts');
  const { body } = await request(port, '/big');
  expect(body.includes('</html>'), 'The big page was not read whole: the attack checks nothing');
  const complete = await Promise.all(Array.from({ length: 5 }, async () => {
    const socket = connect(port, 'localhost');
    socket.on('error', () => undefined);
    socket.pause();
    socket.write('GET /big HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n');
    await wait(9000);
    let end = '';
    socket.on('data', chunk => end = (end + chunk.toString('latin1')).slice(-200));
    socket.resume();
    await new Promise(resolve => {
      socket.on('close', resolve);
      setTimeout(resolve, 10_000);
    });
    socket.destroy();
    return end.includes('</html>');
  }));
  program.stop();
  return complete;
}

/**
 * Asks much on connections whose answers nobody reads, on a server of their own, and measures what it holds for them.
 *
 * @param api - The API of the server.
 * @returns What was asked.
 */
async function floodConnections(api) {
  const files = { small: join(TARGET, 'dist/client/flood-small.bin'), large: join(TARGET, 'dist/client/flood-large.bin') };
  await Promise.all(Object.entries(files).map(async ([name, path]) => {
    await writeFile(path, '');
    await truncate(path, name === 'small' ? 1_500_000 : 100_000_000);
  }));
  const { port, program } = await startServer(api);
  const sockets = new Set();
  const open = (path, count) => {
    const socket = connect(port, 'localhost');
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => sockets.delete(socket));
    socket.pause();
    socket.write(`GET ${path} HTTP/1.1\r\nHost: a\r\n\r\n`.repeat(count));
    return socket;
  };
  const closeAll = async () => {
    sockets.forEach(socket => socket.destroy());
    await wait(500);
  };
  try {
    const whole = await request(port, '/flood-small.bin');
    expect(whole.body.length === 1_500_000, 'The file is not served: the attack checks nothing');
    const big = await request(port, '/big');
    expect(big.status === 200 && big.body.length > 1_000_000, `The large page answered ${big.status}: the attack checks nothing`);
    const before = await readUsage(program.child);
    const descriptors = await countDescriptors(program.child.pid);
    const held = [];
    const asked = { '20 connections with 90 requests for a file': ['/flood-small.bin', 90, 20], '2 connections with 40 requests for a page': ['/big', 40, 2], '20 slow readers of a file of 100 MB': ['/flood-large.bin', 1, 20] };
    for (const [name, [path, count, connections]] of Object.entries(asked)) {
      Array.from({ length: connections }, () => open(path, count));
      await wait(3000);
      expect(!program.exited, `The server ended with ${name}:\n${program.output.slice(-800)}`);
      const { status, ms } = await request(port, '/login');
      expect(status === 200 && ms < 10_000, `With ${name} another visitor got ${status} after ${Math.round(ms)} ms`);
      const growth = await readUsage(program.child) - before;
      expect(growth < 90, `${name} hold ${growth} MB`);
      held.push(growth);
      await closeAll();
    }

    const flooding = open('/flood-small.bin', 1000);
    await wait(1000);
    // Its end is seen only once what came is read, and every answer read would close it too
    let read = 0;
    flooding.on('data', chunk => read += chunk.length);
    flooding.resume();
    for (let tenth = 0; tenth < 100 && !flooding.destroyed && read < 200_000_000; tenth++) {
      await wait(100);
    }

    expect(flooding.destroyed && read < 200_000_000, 'A connection with 1000 requests waiting stays open');

    for (let round = 0; round < 10; round++) {
      Array.from({ length: 40 }, () => open('/flood-small.bin', 90));
      await wait(30);
      sockets.forEach(socket => socket.destroy());
    }

    let left = Infinity;
    for (let second = 0; second < 10 && left > 10; second++) {
      await wait(1000);
      left = await countDescriptors(program.child.pid) - descriptors;
    }

    expect(left <= 10, `The server holds ${left} files or connections of visitors who left`);
    expect(!program.output.includes('FileHandle'), `A file was closed by the garbage collector:\n${program.output.slice(-800)}`);
    return `${Object.keys(asked).join(', ')} (${held.join(', ')} MB held), 1000 requests at once, 400 connections cut`;
  } finally {
    await closeAll();
    program.stop();
    await Promise.all(Object.values(files).map(path => rm(path)));
  }
}
