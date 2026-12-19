import { isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { ScriptTarget, transpileModule } from 'typescript';
import { fillPageTemplate, isRedirectPage, type RenderedPage } from '@xaendar/common';
import { describe, expect, it, vi } from 'vitest';
import { serverTs } from './server-ts';

/**
 * The folder of the build of the browser the server reads.
 */
const CLIENT_DIR = resolve('/app/dist/client');

/**
 * The template of the pages, the `index.html` of the build.
 */
const TEMPLATE = '<body><!--xd-ssr--></body>';

/**
 * Runs the function of the generated server reading the files of the build, as the server runs it.
 *
 * @param files - The files the build holds, relative to its folder: reading one gives its path, or the content it is
 * given with. `index.html` holds the template of the pages.
 * @param folders - The folders the build holds, relative to its folder, which cannot be read as a file.
 * @returns A function reading the file the path of a URL names.
 */
function createReadBuildFile(files: (string | [name: string, content: string])[], folders: string[] = []): (url: string) => Promise<string | undefined> {
  const source = /async function readBuildFile[\s\S]+?\n}\n/.exec(serverTs('my-app-root'))![0];
  const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
  const contents = new Map(files.map(file => {
    const [name, content] = typeof file === 'string' ? [file, undefined] : file;
    const path = join(CLIENT_DIR, name);
    return [path, content ?? (name === 'index.html' ? TEMPLATE : path)];
  }));
  const folderPaths = new Set(folders.map(folder => join(CLIENT_DIR, folder)));
  const readFile = async (path: string): Promise<Buffer> => {
    if (folderPaths.has(path)) {
      throw new Error(`EISDIR: ${path}`);
    }

    const content = contents.get(path);
    if (content === undefined) {
      throw new Error(`ENOENT: ${path}`);
    }

    return Buffer.from(content);
  };
  const readBuildFile = new Function('CLIENT_DIR', 'INDEX', 'templateFile', 'join', 'normalize', 'relative', 'isAbsolute', 'sep', 'readFile', `${outputText}\nreturn readBuildFile;`)(
    CLIENT_DIR, join(CLIENT_DIR, 'index.html'), Buffer.from(TEMPLATE), join, normalize, relative, isAbsolute, sep, readFile
  ) as (pathname: string) => Promise<Buffer | undefined>;
  return async url => (await readBuildFile(new URL(url, 'http://localhost').pathname))?.toString();
}

describe('serverTs()', () => {
  it('renders the pages with the entry built for the server, in place of the outlet of the index.html of the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const INDEX = join(CLIENT_DIR, \'index.html\');');
    expect(content).toContain('const templateFile = await readFile(INDEX);\nconst template = templateFile.toString(\'utf-8\');');
    expect(content).toContain('(await import(SERVER_ENTRY)).render;');
    expect(content).toContain('response.end(fillPageTemplate(template, \'<!--xd-ssr-->\', page));');
  });

  it('imports the entry built for the server by its URL next to the server, which TypeScript does not resolve before the build', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const SERVER_ENTRY = new URL(\'./dist/server/entry-server.js\', import.meta.url).href;');
    expect(content).not.toContain('import(\'./dist/server/entry-server.js\')');
  });

  it('answers a page with its status, its HTML and its title, a redirect with its location and no body', () => {
    const content = serverTs('my-app-root');
    const source = /function sendPage[\s\S]+?\n}\n/.exec(content)![0] + /function headersBut[\s\S]+?\n}\n/.exec(content)![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const sendPage = new Function('template', 'fillPageTemplate', 'isRedirectPage', `${outputText}\nreturn sendPage;`)(
      '<head><title>App</title></head><body><!--xd-ssr--></body>', fillPageTemplate, isRedirectPage
    ) as (response: unknown, page: RenderedPage) => void;
    const answer = (page: RenderedPage) => {
      const response = { writeHead: vi.fn(() => response), end: vi.fn() };
      sendPage(response, page);
      return response;
    };
    const text = '<p>$& $\' $` $$</p>';

    const page = answer({ html: text });
    expect(page.writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'text/html; charset=utf-8' });
    expect(page.end).toHaveBeenCalledWith(`<head><title>App</title></head><body>${text}</body>`);
    const missing = answer({ html: '<missing-page></missing-page>', status: 404, title: 'Not found' });
    expect(missing.writeHead).toHaveBeenCalledWith(404, { 'Content-Type': 'text/html; charset=utf-8' });
    expect(missing.end).toHaveBeenCalledWith('<head><title>Not found</title></head><body><missing-page></missing-page></body>');
    const redirect = answer({ html: '', status: 301, location: '/new' });
    expect(redirect.writeHead).toHaveBeenCalledWith(301, { Location: '/new' });
    expect(redirect.end).toHaveBeenCalledWith();
    const cached = answer({ html: '', headers: { 'Cache-Control': 'max-age=60', 'Content-Type': 'text/plain' } });
    expect(cached.writeHead).toHaveBeenCalledWith(200, { 'Cache-Control': 'max-age=60', 'Content-Type': 'text/html; charset=utf-8' });
    const moved = answer({ html: '', status: 308, location: '/new', headers: { Vary: 'Cookie' } });
    expect(moved.writeHead).toHaveBeenCalledWith(308, { Vary: 'Cookie', Location: '/new' });
    // the names a guard writes are in lower case: the ones the server writes itself are sent once
    const typed = answer({ html: '', headers: { 'content-type': 'text/plain', 'set-cookie': ['a=1', 'b=2'], 'location': '/x' } });
    expect(typed.writeHead).toHaveBeenCalledWith(200, { 'set-cookie': ['a=1', 'b=2'], 'location': '/x', 'Content-Type': 'text/html; charset=utf-8' });
    const sent = answer({ html: '', status: 302, location: '/new', headers: { location: '/other', 'content-type': 'text/plain' } });
    expect(sent.writeHead).toHaveBeenCalledWith(302, { 'content-type': 'text/plain', 'Location': '/new' });
  });

  it('answers the root component with a 500 when Node refuses the status or a header of a page, never throwing', () => {
    const source = /function answerPage[\s\S]+?\n}\n/.exec(serverTs('my-app-root'))![0];
    const { outputText } = transpileModule(source, { compilerOptions: { target: ScriptTarget.ES2022 } });
    const refused = new TypeError('Invalid character in header content ["Location"]');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = (headersSent: boolean) => {
      const sendPage = vi.fn().mockImplementationOnce(() => {
        throw refused;
      });
      const response = { headersSent, statusMessage: 'Found', destroy: vi.fn() };
      const answerPage = new Function('sendPage', 'FALLBACK', `${outputText}\nreturn answerPage;`)(sendPage, '<my-app-root></my-app-root>') as (response: unknown, page: RenderedPage) => void;
      answerPage(response, { html: '', status: 302, location: '/a\r\nb' });
      return { sendPage, response };
    };

    const fallback = answer(false);
    expect(fallback.sendPage).toHaveBeenLastCalledWith(fallback.response, { html: '<my-app-root></my-app-root>', status: 500 });
    expect(fallback.response.destroy).not.toHaveBeenCalled();
    expect(fallback.response).toHaveProperty('statusMessage', '');
    const sent = answer(true);
    expect(sent.sendPage).toHaveBeenCalledTimes(1);
    expect(sent.response.destroy).toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(refused);
    expect(serverTs('my-app-root')).toContain('\n  answerPage(response, page);\n}).listen(');
    error.mockRestore();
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

    expect(content).toContain('import { fillPageTemplate, isRedirectPage, type RenderedPage, toPageRequest, toRenderedPage, toSameOriginPath } from \'@xaendar/common\';');
    expect(content).toContain([
      '  const url = toSameOriginPath(request.url ?? \'/\');',
      '  const { pathname } = new URL(url, \'http://localhost\');'
    ].join('\n'));
    expect(content).toContain('page = toRenderedPage(await render(url, toPageRequest(url, request.headers)));');
  });

  it('falls back to the root component without content, which the browser renders, with a 500', () => {
    expect(serverTs('my-app-root')).toContain('const FALLBACK = \'<my-app-root></my-app-root>\';');
    expect(serverTs('my-app-root')).toContain('page = { html: FALLBACK, status: 500 };');
  });

  it('serves the files of the build, a 404 for a missing one, and renders a page for any other path', () => {
    const content = serverTs('my-app-root');

    expect(content).toContain('const content = await readBuildFile(pathname);');
    expect(content).toContain('if (extension !== \'.html\' && Object.hasOwn(CONTENT_TYPES, extension)) {\n    response.writeHead(404).end();');
    expect(content).toContain('\'.html\': \'text/html; charset=utf-8\'');
    expect(content).toContain('}).listen(port, () => console.log(`Listening on http://localhost:${port}`));');
  });

  it('reads the files of the build, a dot in their path or not, never index.html, a folder or a path that cannot be decoded', async () => {
    const read = createReadBuildFile(['assets/index.js', 'legal/terms.html', 'index.html', 'LICENSE'], ['assets', 'legal']);

    expect(await read('/assets/index.js')).toBe(join(CLIENT_DIR, 'assets', 'index.js'));
    expect(await read('/legal/terms.html')).toBe(join(CLIENT_DIR, 'legal', 'terms.html'));
    expect(await read('/LICENSE')).toBe(join(CLIENT_DIR, 'LICENSE'));
    expect(await read('/users/john.doe')).toBeUndefined();
    expect(await read('/index.html')).toBeUndefined();
    expect(await read('/assets')).toBeUndefined();
    expect(await read('/legal/')).toBeUndefined();
    expect(await read('/%E0%A4%A')).toBeUndefined();
  });

  it('never serves the template of the pages under another name, as a file system ignoring the case of a name reads it', async () => {
    const read = createReadBuildFile(['index.html', ['Index.html', TEMPLATE], ['INDEX.HTML', TEMPLATE], ['about/index.html', '<body><h1>About</h1></body>'], ['empty.css', '']]);

    expect(await read('/Index.html')).toBeUndefined();
    expect(await read('/INDEX.HTML')).toBeUndefined();
    expect(await read('/about/index.html')).toBe('<body><h1>About</h1></body>');
    expect(await read('/empty.css')).toBe('');
  });

  it('refuses a path going up out of the build, also encoded so that the URL keeps it, and serves the others', async () => {
    const read = createReadBuildFile(['client-old/secret.js', '../client-old/secret.js', '../../etc/passwd.txt', '../client.js']);

    expect(await read('/%2e%2e/client-old/secret.js')).toBe(join(CLIENT_DIR, 'client-old', 'secret.js'));
    expect(await read('/..%2Fclient-old%2Fsecret.js')).toBeUndefined();
    expect(await read('/..%2F..%2Fetc%2Fpasswd.txt')).toBeUndefined();
    expect(await read('/..%2Fclient.js')).toBeUndefined();
  });
});
