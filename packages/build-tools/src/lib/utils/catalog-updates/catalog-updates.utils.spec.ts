import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { reloadLocaleCatalog } from '../i18n-locale/i18n-locale.utils';
import { reloadCatalogs } from '../i18n-runtime/i18n-runtime.utils';
import { toPosixPath } from '../path/path.utils';
import { followCatalogs } from './catalog-updates.utils';

vi.mock('../i18n-locale/i18n-locale.utils', () => ({ reloadLocaleCatalog: vi.fn() }));
vi.mock('../i18n-runtime/i18n-runtime.utils', () => ({ reloadCatalogs: vi.fn() }));

describe('followCatalogs()', () => {
  /**
   * The modules made from the catalogs, in the graph of each environment.
   */
  const MADE_MODULES = ['\0virtual:xaendar-i18n', '\0virtual:xaendar-i18n/messages-it', '\0virtual:xaendar-template:/a.html?signals=&chunk=/a.js', '/src/texts.ts'];

  let dir: string;
  let stop: () => void;

  /**
   * Builds the state of a dev server with two environments, whose graphs hold the same modules, following two catalogs.
   */
  function createState() {
    const createGraph = () => ({ idToModuleMap: new Map([...MADE_MODULES, '/src/other.ts'].map(id => [id, { id }])), invalidateModule: vi.fn() });
    const client = { moduleGraph: createGraph(), hot: { send: vi.fn() } };
    const ssr = { moduleGraph: createGraph() };
    const catalogs = { files: new Set([`${dir}/locale/it.json`, `${dir}/locale/fr.json`]), messageModules: new Set(['/src/texts.ts']) };
    const state = { logError: vi.fn(), server: { environments: { client, ssr } }, i18nRuntime: catalogs } as unknown as XaendarPluginState;
    return { state, client, ssr, catalogs };
  }

  /**
   * Follows the catalogs, until each was looked at once.
   */
  async function follow(...args: Parameters<typeof followCatalogs>): Promise<void> {
    stop = followCatalogs(...args);
    await wait(300);
  }

  /**
   * Writes a catalog.
   *
   * @param name - The name of its file.
   * @param text - Its content.
   */
  function write(name: string, text: string): void {
    mkdirSync(`${dir}/locale`, { recursive: true });
    writeFileSync(`${dir}/locale/${name}`, text);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    dir = toPosixPath(mkdtempSync(join(tmpdir(), 'xaendar-catalogs-')));
    write('it.json', '1');
  });

  afterEach(() => {
    stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('reads a catalog changed again and reloads the page, once what is made from it is invalidated in every environment', async () => {
    const { state, client, ssr, catalogs } = createState();
    await follow(state, catalogs);

    // The catalog missing from the start changes nothing
    expect(reloadCatalogs).not.toHaveBeenCalled();
    write('it.json', '22');
    await vi.waitFor(() => expect(client.hot.send).toHaveBeenCalled(), 5000);

    expect(reloadCatalogs).toHaveBeenCalledExactlyOnceWith(state, catalogs);
    for (const { moduleGraph } of [client, ssr]) {
      expect(moduleGraph.invalidateModule.mock.calls.map(([{ id }]) => id)).toEqual(MADE_MODULES);
      expect(moduleGraph.invalidateModule).toHaveBeenCalledWith({ id: '/src/texts.ts' }, new Set(), expect.any(Number), true);
    }
    expect(client.hot.send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
  });

  it('goes on following the catalogs once their folder is removed and written again, until it is stopped', async () => {
    const { state, client, catalogs } = createState();
    state.i18nLocale = catalogs;
    state.i18nRuntime = undefined;
    await follow(state, catalogs);

    rmSync(`${dir}/locale`, { recursive: true });
    await vi.waitFor(() => expect(client.hot.send).toHaveBeenCalledTimes(1), 5000);
    write('it.json', '3');
    await vi.waitFor(() => expect(client.hot.send).toHaveBeenCalledTimes(2), 5000);
    write('fr.json', '4');
    await vi.waitFor(() => expect(client.hot.send).toHaveBeenCalledTimes(3), 5000);

    expect(reloadLocaleCatalog).toHaveBeenCalledTimes(3);
    expect(reloadCatalogs).not.toHaveBeenCalled();

    stop();
    write('it.json', '55');
    await wait(600);
    expect(client.hot.send).toHaveBeenCalledTimes(3);
  });

  it('reports a catalog it cannot read in the terminal and over the page, which stays', async () => {
    const { state, client, catalogs } = createState();
    vi.mocked(reloadCatalogs).mockImplementationOnce(() => { throw new Error('Cannot read it.json'); });
    await follow(state, catalogs);

    write('it.json', '{');
    await vi.waitFor(() => expect(client.hot.send).toHaveBeenCalled(), 5000);

    expect(state.logError).toHaveBeenCalledWith('', 'Cannot read it.json');
    expect(client.hot.send).toHaveBeenCalledExactlyOnceWith({ type: 'error', err: { message: 'Cannot read it.json', stack: '' } });
    expect(client.moduleGraph.invalidateModule).not.toHaveBeenCalled();
  });
});
