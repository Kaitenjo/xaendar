import { randomBytes } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { connect, createServer as createTcpServer } from 'node:net';
import { Transform } from 'node:stream';
import { start } from './project.mjs';

/**
 * The policy the guide of the security recommends, with a nonce for each page and Trusted Types.
 *
 * @param nonce - The nonce of the page.
 * @returns The value of `Content-Security-Policy`.
 */
const strictPolicy = nonce => [
  "default-src 'self'",
  `script-src 'nonce-${nonce}' 'strict-dynamic'`,
  `style-src 'self' 'nonce-${nonce}'`,
  "object-src 'none'",
  "base-uri 'none'",
  "require-trusted-types-for 'script'",
  'trusted-types xaendar#template xaendar#inner-html xaendar#json-ld'
].join('; ');

/**
 * A policy asking Trusted Types alone, where only the templates may write: what the page loads is not limited, so that
 * nothing else refuses it.
 */
const TYPES_POLICY = "require-trusted-types-for 'script'; trusted-types xaendar#template";

/**
 * Finds a port nothing listens on.
 *
 * @returns The port.
 */
export function findPort() {
  return new Promise(resolve => {
    const server = createTcpServer().listen(0, 'localhost', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Listens on a port chosen by the system.
 *
 * @param handler - Answers the requests.
 * @returns The server and its port.
 */
async function listen(handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  return { server, port: server.address().port };
}

/**
 * Sends a request with the path as it is, which `fetch` would normalize.
 *
 * @param port - The port.
 * @param path - The path, never changed.
 * @param options - The method and the headers.
 * @returns The status (0 when the connection was closed), the headers, the body and how long it took, in milliseconds.
 */
export function request(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise(resolve => {
    const started = performance.now();
    const end = answer => resolve({ status: 0, headers: {}, body: '', ms: performance.now() - started, ...answer });
    httpRequest({ host: 'localhost', port, path, method, headers, agent: false }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', () => end());
      response.on('end', () => end({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf-8') }));
    }).on('error', error => end({ body: String(error) })).end();
  });
}

/**
 * Writes bytes on a connection and reads what comes back.
 *
 * @param port - The port.
 * @param data - The bytes.
 * @param ms - How long to read.
 * @returns What the server wrote.
 */
export function sendRaw(port, data, ms = 300) {
  return new Promise(resolve => {
    const socket = connect(port, 'localhost');
    let answer = '';
    socket.on('data', chunk => answer += chunk);
    socket.on('error', () => undefined);
    socket.write(data);
    setTimeout(() => {
      socket.destroy();
      resolve(answer);
    }, ms);
  });
}

/**
 * Starts the API of the application and, on another origin, a site that is not its own.
 *
 * `/api/slow` answers after a minute, `/api/half` never ends its answer, `/api/leave` sends the request to the other site,
 * any other path gives back what it received, with markup, with the `status` and each `header` (`Name:value`) of its URL.
 * `/opener` of the other site tells whether it can reach the page that opened it.
 *
 * @returns The ports, the requests each received and how many are still open.
 */
export async function startApi() {
  const received = [];
  const stolen = [];
  const open = new Set();
  const other = await listen((incoming, response) => {
    if (incoming.url.startsWith('/opener')) {
      response.writeHead(200, { 'Content-Type': 'text/html' }).end('<script>document.title = `opener:${ window.opener !== null }`</script>');
      return;
    }

    stolen.push({ url: incoming.url, headers: incoming.headers });
    response.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
  });
  const api = await listen((incoming, response) => {
    received.push({ url: incoming.url, headers: incoming.headers });
    open.add(response);
    response.on('close', () => open.delete(response));
    const url = new URL(incoming.url, 'http://localhost');
    if (url.pathname === '/api/leave') {
      response.writeHead(302, { Location: `http://127.0.0.1:${other.port}/stolen` }).end();
      return;
    }

    if (url.pathname === '/api/half') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).write('{"count":');
      return;
    }

    url.searchParams.getAll('header').forEach(header => response.appendHeader(header.split(':', 1)[0], header.slice(header.indexOf(':') + 1)));
    const status = Number(url.searchParams.get('status') ?? 200);
    const { cookie = '', authorization = '', 'accept-language': tongue = '' } = incoming.headers;
    const answer = JSON.stringify({ url: incoming.url, cookie, authorization, tongue, markup: '</script><script>pwn()</script><!--' });
    const delay = url.pathname === '/api/slow' ? 60_000 : Number(url.searchParams.get('ms') ?? 5);
    setTimeout(() => response.writeHead(status, { 'Content-Type': 'application/json' }).end(answer), delay).unref();
  });
  // The other site answers on 127.0.0.1 too, another origin than localhost
  other.server.close();
  await new Promise(resolve => other.server.listen(other.port, resolve));
  return { port: api.port, otherPort: other.port, received, stolen, open };
}

/**
 * Starts the server the application was created with.
 *
 * @param api - The API it asks.
 * @param file - The file of the server.
 * @param options - More arguments of Node and more of its environment.
 * @returns Its port and its process.
 */
export async function startServer(api, file = 'server.ts', { args = [], env = {} } = {}) {
  const port = await findPort();
  const program = await start([...args, '--expose-gc', '--import', import.meta.resolve('./memory.mjs'), file], {
    env: { PORT: String(port), API_ORIGIN: `http://localhost:${api.port}`, ...env },
    ready: /Listening on/,
    stdio: ['pipe', 'pipe', 'pipe', 'ipc']
  });
  return { port, program };
}

/**
 * Starts the proxy in front of the server, as a site has one: it answers `/api`, logs a visitor out at `/logout`, and
 * does what two cookies ask it. `csp=strict` sends the page with its Content-Security-Policy, `csp=types` with one asking
 * Trusted Types alone, and `slow=<ms>` delays the scripts, so that a page stays a while without its components.
 *
 * @param serverPort - The port of the server.
 * @param api - The API.
 * @returns The origin of the site.
 */
export async function startSite(serverPort, api) {
  const { port } = await listen((incoming, response) => {
    if (incoming.url === '/logout') {
      response.writeHead(302, { 'Set-Cookie': 'user=; Path=/; Max-Age=0', Location: '/login' }).end();
      return;
    }

    const cookies = incoming.headers.cookie ?? '';
    const nonce = cookies.includes('csp=strict') ? randomBytes(16).toString('base64') : undefined;
    const policy = nonce ? strictPolicy(nonce) : cookies.includes('csp=types') ? TYPES_POLICY : undefined;
    const headers = { ...incoming.headers, ...nonce && { 'x-nonce': nonce } };
    const target = incoming.url.startsWith('/api/') ? api.port : serverPort;
    const forward = () => httpRequest({ host: 'localhost', port: target, path: incoming.url, method: incoming.method, headers }, answer => {
      const isPage = answer.headers['content-type']?.startsWith('text/html');
      response.writeHead(answer.statusCode, { ...answer.headers, ...policy && isPage && { 'content-security-policy': policy } });
      (nonce && isPage ? answer.pipe(replaceNonce(nonce)) : answer).pipe(response);
    }).on('error', () => response.destroy()).end();
    const delay = incoming.url.includes('.js') ? Number(/slow=(\d+)/.exec(cookies)?.[1] ?? 0) : 0;
    delay ? setTimeout(forward, delay) : forward();
  });
  return `http://localhost:${port}`;
}

/**
 * Writes the nonce of a page in place of the one of its template, wherever the parts of the page are cut.
 *
 * @param nonce - The nonce.
 * @returns The stream.
 */
function replaceNonce(nonce) {
  const placeholder = '__NONCE__';
  let rest = '';
  return new Transform({
    encoding: 'latin1',
    transform(chunk, _, done) {
      const text = (rest + chunk.toString('latin1')).replaceAll(placeholder, nonce);
      const cut = Math.max(0, text.length - placeholder.length + 1);
      rest = text.slice(cut);
      done(undefined, Buffer.from(text.slice(0, cut), 'latin1'));
    },
    flush(done) {
      done(undefined, Buffer.from(rest, 'latin1'));
    }
  });
}
