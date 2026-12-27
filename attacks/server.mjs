import { readFile, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { join } from 'node:path';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { request, sendRaw, startServer } from './lib/network.mjs';
import { ORIGIN, SECRET, TARGET } from './lib/project.mjs';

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
 * Reads the text of a page, without the comments its hydration needs.
 *
 * @param html - The page.
 * @returns The text.
 */
function readText(html) {
  return html.replace(/<!--.*?-->/gs, '');
}

/**
 * Asks the server the memory it keeps (see `lib/memory.mjs`).
 *
 * @param server - Its process.
 * @returns The megabytes.
 */
function readMemory(server) {
  return new Promise(resolve => {
    server.once('message', resolve);
    server.send('memory');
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
      return `${GUARDED.length} shapes of its URL`;
    },

    'Reading files': async () => {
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
      return '600 requests, 60 at a time';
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
      return `${Object.keys(requests).length} raw requests`;
    },

    'Exhausting the server': async () => {
      // The first pages load the modules and fill the caches of Node
      await askMany(2000, 40, index => request(port, `/api?q=first${index}`));
      const before = await readMemory(program.child);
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
        growth = await readMemory(program.child) - before;
      }

      expect(growth < 20, `The server keeps ${growth} MB more`);

      const waiting = Array.from({ length: 1000 }, () => request(port, '/waiting'));
      await wait(1500);
      const meanwhile = await request(port, '/login');
      expect(meanwhile.status === 200 && meanwhile.ms < 3000, `A page took ${meanwhile.ms} ms while others waited`);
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
      return `${Object.keys(long).length} requests, of 256 KB of HTML the longest`;
    },

    'Errors on purpose': async () => {
      const places = ['init', 'template', 'effect', 'watch'].map(at => `/failing?at=${at}`);
      for (const path of [...places, '/nested', '/stream?q=fail', '/rows?keys={']) {
        const { status } = await request(port, path);
        expect(status === 200 || status === 500, `${path} answered ${status}`);
        await checkAlive(path);
      }

      return `${places.length + 3} pages, a nesting without end included`;
    },

    'A request nobody awaits': async () => {
      await askMany(20, 5, () => request(port, '/floating'));
      await wait(300);
      await checkAlive('the requests nobody awaits');
      return '20 pages';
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
      await askMany(200, 50, () => leave(150));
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
      return 'no-store when guarded, private otherwise';
    },

    'Visitors who never read': async () => {
      const read = await holdConnections(api);
      expectNone('A connection nobody read stayed open', read.filter(complete => complete));
      return `${read.length} connections closed`;
    }
  };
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
