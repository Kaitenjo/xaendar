import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { ScriptTarget, transpileModule } from 'typescript';
import { describe, expect, it } from 'vitest';
import { serverTs } from './server-ts';

/**
 * The folder of the build of the browser the server reads.
 */
const CLIENT_DIR = resolve('/app/dist/client');

/**
 * Runs the function of the generated server reading the files of the build, as the server runs it.
 *
 * @param files - The files the build holds, relative to its folder: reading one gives its path.
 * @returns A function reading the file the path of a URL names.
 */
function createReadBuildFile(files: string[]): (url: string) => Promise<string | undefined> {
  const source = /async function readBuildFile[\s\S]+?\n}\n/.exec(serverTs('my-app-root'))![0];
  const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
  const paths = new Set(files.map(file => join(CLIENT_DIR, file)));
  const readFile = async (path: string): Promise<string> => {
    if (!paths.has(path)) {
      throw new Error(`ENOENT: ${path}`);
    }

    return path;
  };
  const readBuildFile = new Function('CLIENT_DIR', 'INDEX', 'join', 'normalize', 'relative', 'isAbsolute', 'sep', 'readFile', `${outputText}\nreturn readBuildFile;`)(
    CLIENT_DIR, join(CLIENT_DIR, 'index.html'), join, normalize, relative, isAbsolute, sep, readFile
  ) as (pathname: string) => Promise<string | undefined>;
  return url => readBuildFile(new URL(url, 'http://localhost').pathname);
}

describe('serverTs()', () => {
  it('renders the pages with the entry built for the server, in place of the outlet of the index.html of the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const template = await readFile(join(CLIENT_DIR, \'index.html\'), \'utf-8\');');
    expect(content).toContain('(await import(SERVER_ENTRY)).render;');
    expect(content).toContain('response.end(template.replace(\'<!--xd-ssr-->\', () => html));');
  });

  it('imports the entry built for the server by its URL next to the server, which TypeScript does not resolve before the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const SERVER_ENTRY = new URL(\'./dist/server/entry-server.js\', import.meta.url).href;');
    expect(content).not.toContain('import(\'./dist/server/entry-server.js\')');
  });

  it('inserts the page through a function, so that the sequences with a dollar of its text stay as they are', () => {
    const replacement = /template\.replace\('<!--xd-ssr-->', (.+)\)\);/.exec(serverTs('my-app-root'))![1];
    const insertPage = new Function('html', `return ${replacement};`) as (html: string) => () => string;
    const page = '<p>$& $\' $` $$</p>';

    expect('<body><!--xd-ssr--><footer></footer></body>'.replace('<!--xd-ssr-->', insertPage(page))).toBe(`<body>${page}<footer></footer></body>`);
  });

  it('does not start when the entry built for the server does not export render, naming the file to fix', () => {
    expect(serverTs('my-app-root')).toContain([
      'if (!render) {',
      '  throw new Error(\'dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts\');',
      '}',
      '',
      'const port = Number(process.env.PORT ?? 3000);'
    ].join('\n'));
  });

  it('renders the path of the request with its query string, on the origin of any base it is resolved against', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('import { toSameOriginPath } from \'@xaendar/common\';');
    expect(content).toContain([
      '  const url = toSameOriginPath(request.url ?? \'/\');',
      '  const { pathname } = new URL(url, \'http://localhost\');'
    ].join('\n'));
    expect(content).toContain('html = await render(url);');
  });

  it('falls back to the root component without content, which the browser renders', () => {
    expect(serverTs('my-app-root')).toContain('const FALLBACK = \'<my-app-root></my-app-root>\';');
  });

  it('serves the files of the build, a 404 for a missing one, and renders a page for any other path', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const content = await readBuildFile(pathname);');
    expect(content).toContain('if (extension !== \'.html\' && Object.hasOwn(CONTENT_TYPES, extension)) {\n    response.writeHead(404).end();');
    expect(content).toContain('\'.html\': \'text/html; charset=utf-8\'');
    expect(content).toContain('}).listen(port, () => console.log(`Listening on http://localhost:${port}`));');
  });

  it('reads the files of the build, a dot in their path or not, never index.html, a folder or a path that cannot be decoded', async () => {
    const read = createReadBuildFile(['assets/index.js', 'legal/terms.html', 'index.html', 'LICENSE']);

    expect(await read('/assets/index.js')).toBe(join(CLIENT_DIR, 'assets', 'index.js'));
    expect(await read('/legal/terms.html')).toBe(join(CLIENT_DIR, 'legal', 'terms.html'));
    expect(await read('/LICENSE')).toBe(join(CLIENT_DIR, 'LICENSE'));
    expect(await read('/users/john.doe')).toBeUndefined();
    expect(await read('/index.html')).toBeUndefined();
    expect(await read('/%E0%A4%A')).toBeUndefined();
  });

  it('refuses a path going up out of the build, also encoded so that the URL keeps it, and serves the others', async () => {
    const read = createReadBuildFile(['client-old/secret.js', '../client-old/secret.js', '../../etc/passwd.txt', '../client.js']);

    expect(await read('/%2e%2e/client-old/secret.js')).toBe(join(CLIENT_DIR, 'client-old', 'secret.js'));
    expect(await read('/..%2Fclient-old%2Fsecret.js')).toBeUndefined();
    expect(await read('/..%2F..%2Fetc%2Fpasswd.txt')).toBeUndefined();
    expect(await read('/..%2Fclient.js')).toBeUndefined();
  });
});
