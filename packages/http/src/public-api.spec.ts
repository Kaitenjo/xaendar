import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import packageJson from '../package.json' with { type: 'json' };
import * as publicApi from './public-api';

/**
 * What the client keeps only to send the requests of a page rendered on the server: its page, the origin of the site,
 * the cookies forwarded, the requests not transferred.
 */
const SERVER_CODE = ['xaendar.page', 'origin of the site', 'cookieOrigins.includes', 'forwardsTo', 'TRANSFERABLE.get', 'failed while the server', 'isTransferable'];

/**
 * What the client and the resources are made of, whatever name the bundler gives their classes.
 */
const CLIENT_CODE = ['_whilePage', 'baseURI', 'isLoading'];

/**
 * Bundles a module importing the given exports of the package as the plugin of `@xaendar/build-tools` bundles an
 * application, for the browser or the server, rendering on the server or not, without comments, which may name what the code left out.
 */
async function bundle(code: string, server = false, hydration = true): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts').replaceAll('\\', '/');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_SERVER__: String(server), __XAENDAR_HYDRATION__: String(hydration), __XAENDAR_DEV__: 'false' },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? code.replaceAll('@xaendar/http', entry) : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

/**
 * Tells which of the given names a bundle holds.
 */
function found(code: string, names: readonly string[]): string[] {
  return names.filter(name => code.includes(name));
}

describe('the signals package.json declares to the compiler', () => {
  it('are exports of the package', () => {
    const { functions } = packageJson.xaendar.signals;

    expect(functions).toEqual(['httpRequest']);
    expect(Object.keys(publicApi)).toEqual(expect.arrayContaining(functions));
  });
});

describe('the bundle of @xaendar/http', () => {
  const application = `import { httpRequest, provideHttp, withInterceptors, withServerOrigin } from '@xaendar/http';
console.log(httpRequest, provideHttp(withInterceptors([]), withServerOrigin('http://localhost:3000')));`;

  it('leaves the code of the server out of the bundle of the browser', async () => {
    const browser = await bundle(application);
    expect(found(browser, SERVER_CODE)).toEqual([]);
    expect(browser).toContain('baseURI');
    expect(found(await bundle(application, true), SERVER_CODE)).toEqual(SERVER_CODE);
  });

  it('names the values transferred by the server only for an application rendering there', async () => {
    const transfer = ['`http:${', 'digest', 'Math.imul'];
    expect(found(await bundle(application, false, false), transfer)).toEqual([]);
    expect(found(await bundle(application), transfer)).toEqual(transfer);
  });

  it('holds neither the client nor the resources for an application importing the features only', async () => {
    const code = await bundle(`import { provideHttp, withInterceptors } from '@xaendar/http'; console.log(provideHttp(withInterceptors([])));`);
    expect(found(code, CLIENT_CODE)).toEqual([]);
    expect(found(await bundle(`import { HttpClient, httpRequest } from '@xaendar/http'; console.log(HttpClient, httpRequest);`), CLIENT_CODE)).toEqual(CLIENT_CODE);
  });

  it('holds neither the client nor the injector for an application loading resources without provideHttp', async () => {
    const root = ['_whilePage', 'DIToken', 'rootScope', 'isCredentialed'];
    expect(found(await bundle(`import { httpRequest } from '@xaendar/http'; console.log(httpRequest);`), root)).toEqual([]);
    expect(found(await bundle(`${application} import { HttpClient } from '@xaendar/http'; console.log(HttpClient);`), root)).toEqual(root);
  });

  it('holds the sharing of the requests only for an application asking for it', async () => {
    const shared = ['requests.clear', 'fetchWhole'];
    expect(found(await bundle(application), shared)).toEqual([]);
    expect(found(await bundle(`import { provideHttp, withSharedRequests } from '@xaendar/http'; console.log(provideHttp(withSharedRequests()));`), shared)).toEqual(shared);
  });

  it('holds nothing of the injector for an application telling an HttpError only', async () => {
    const code = await bundle(`import { HttpError } from '@xaendar/http'; console.log(HttpError);`);
    expect(found(code, [...CLIENT_CODE, 'DIToken', 'rootClass'])).toEqual([]);
  });
});
