import type { CompilerOptions, LanguageService, LanguageServiceHost } from 'typescript';
import { describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  statSync: vi.fn()
}));

vi.mock('typescript', async (importOriginal) => {
  const actual = await importOriginal<typeof import('typescript')>();
  return {
    ...actual,
    createLanguageService: vi.fn(),
    createDocumentRegistry: vi.fn(),
    getDefaultLibFilePath: vi.fn(),
    createModuleResolutionCache: vi.fn(() => ({})),
    getModeForUsageLocation: vi.fn(() => 99),
    resolveModuleName: vi.fn((moduleName: string) => ({ resolvedModule: { resolvedFileName: `/resolved/${moduleName}.ts` } })),
    sys: {
      fileExists: vi.fn(),
      readFile: vi.fn(),
      readDirectory: vi.fn(),
      directoryExists: vi.fn(),
      getDirectories: vi.fn(),
      realpath: vi.fn()
    }
  };
});

type LanguageServiceModule = typeof import('./language-service');
type TsModule = typeof import('typescript');
type FsModule = typeof import('node:fs');

async function load(): Promise<{ mod: LanguageServiceModule, ts: TsModule, fs: FsModule }> {
  vi.resetModules();
  const ts = await import('typescript');
  const fs = await import('node:fs');
  const mod = await import('./language-service');
  return { mod, ts, fs };
}

/**
 * `createLanguageService` is mocked, so the real TS LanguageService never
 * exists to drive the private host through its normal internal calls.
 * Instead every fake LS created captures the host it was built with, so
 * tests can invoke the host's methods directly to exercise them.
 */
function mockLanguageServiceFactory(ts: TsModule): { hosts: LanguageServiceHost[], instances: { dispose: ReturnType<typeof vi.fn> }[] } {
  const hosts: LanguageServiceHost[] = [];
  const instances: { dispose: ReturnType<typeof vi.fn> }[] = [];
  vi.mocked(ts.createLanguageService).mockImplementation((host) => {
    hosts.push(host);
    const instance = { dispose: vi.fn() };
    instances.push(instance);
    return instance as unknown as LanguageService;
  });
  return { hosts, instances };
}

describe('getLanguageService()', () => {
  it('creates a LanguageService on first use', async () => {
    const { mod, ts } = await load();
    const { hosts, instances } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    const result = mod.getLanguageService({ strict: true });

    expect(result).toBe(instances[0]);
    expect(ts.createLanguageService).toHaveBeenCalledTimes(1);
    expect(ts.createLanguageService).toHaveBeenCalledWith(hosts[0], { getKeyForCompilationSettings: expect.any(Function) });
  });

  it('gives every instance one registry of the parsed files, whose key leaves out the folder of the paths', async () => {
    const { mod, ts } = await load();
    mockLanguageServiceFactory(ts);
    const getKeyForCompilationSettings = vi.fn((settings: CompilerOptions) => JSON.stringify(settings));
    vi.mocked(ts.createDocumentRegistry).mockClear().mockReturnValue({ getKeyForCompilationSettings } as never);

    mod.getLanguageService({});
    mod.getProjectLanguageService('/a/tsconfig.json').getLanguageService({});
    mod.getProjectLanguageService('/b/tsconfig.json').getLanguageService({});

    expect(ts.createDocumentRegistry).toHaveBeenCalledOnce();
    const registries = vi.mocked(ts.createLanguageService).mock.calls.slice(-3).map(([, registry]) => registry!);
    expect(new Set(registries).size).toBe(1);
    expect(registries[0].getKeyForCompilationSettings({ strict: true, pathsBasePath: '/a' })).toBe('{"strict":true}');
  });

  it('reuses the existing LanguageService when compilerOptions are unchanged', async () => {
    const { mod, ts } = await load();
    mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    const options: CompilerOptions = { strict: true };

    mod.getLanguageService(options);
    mod.getLanguageService({ strict: true });

    expect(ts.createLanguageService).toHaveBeenCalledTimes(1);
  });

  it('keeps the LanguageService when compilerOptions change, its host giving the new ones', async () => {
    const { mod, ts } = await load();
    const { hosts, instances } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    const first = mod.getLanguageService({ strict: true });
    const second = mod.getLanguageService({ strict: false });

    expect(instances[0].dispose).not.toHaveBeenCalled();
    expect(first).toBe(second);
    expect(ts.createLanguageService).toHaveBeenCalledTimes(1);
    expect(hosts[0].getCompilationSettings()).toEqual({ strict: false });
  });

  it('adds the project files to the root file names, without duplicating registered real files', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    mod.getLanguageService({}, ['/src/globals.d.ts', '/src/real.ts']);
    mod.registerRealFile('/src/real.ts');

    expect(hosts[0].getScriptFileNames()).toEqual(['/src/globals.d.ts', '/src/real.ts']);
  });

  it('updates the project files without recreating the LanguageService', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    mod.getLanguageService({}, ['/src/a.ts']);
    mod.getLanguageService({}, ['/src/b.ts']);

    expect(ts.createLanguageService).toHaveBeenCalledTimes(1);
    expect(hosts[0].getScriptFileNames()).toEqual(['/src/b.ts']);
  });
});

describe('disposeLanguageService()', () => {
  it('disposes the LanguageService and clears all internal state', async () => {
    const { mod, ts } = await load();
    const { hosts, instances } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    mod.getLanguageService({ strict: true }, ['/src/globals.d.ts']);
    mod.registerRealFile('/src/real.ts');
    mod.upsertVirtualFile('/src/virtual.ts', 'content');

    mod.disposeLanguageService();

    expect(instances[0].dispose).toHaveBeenCalledTimes(1);
    expect(hosts[0].getScriptFileNames()).toEqual([]);
  });

  it('falls back to empty compilationSettings once disposed, via the stale host closure', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);

    mod.getLanguageService({ strict: true });
    mod.disposeLanguageService();

    expect(hosts[0].getCompilationSettings()).toEqual({});
  });
});

describe('registerRealFile() / removeRealFile()', () => {
  it('adds and removes a real file from the tracked root file names', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});

    mod.registerRealFile('/src/real.ts');
    expect(hosts[0].getScriptFileNames()).toEqual(['/src/real.ts']);

    mod.removeRealFile('/src/real.ts');
    expect(hosts[0].getScriptFileNames()).toEqual([]);
  });
});

describe('upsertVirtualFile() / removeVirtualFile()', () => {
  it('adds a virtual file at version 1', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});

    mod.upsertVirtualFile('/virtual.ts', 'content');

    expect(hosts[0].getScriptFileNames()).toEqual(['/virtual.ts']);
    expect(hosts[0].getScriptVersion('/virtual.ts')).toBe('1');
  });

  it('bumps the version when the content actually changes', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});

    mod.upsertVirtualFile('/virtual.ts', 'content');
    mod.upsertVirtualFile('/virtual.ts', 'other content');

    expect(hosts[0].getScriptVersion('/virtual.ts')).toBe('2');
  });

  it('does not bump the version for a no-op write', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});

    mod.upsertVirtualFile('/virtual.ts', 'content');
    mod.upsertVirtualFile('/virtual.ts', 'content');

    expect(hosts[0].getScriptVersion('/virtual.ts')).toBe('1');
  });

  it('removes a virtual file', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});
    mod.upsertVirtualFile('/virtual.ts', 'content');

    mod.removeVirtualFile('/virtual.ts');

    expect(hosts[0].getScriptFileNames()).toEqual([]);
  });

  it('gives a virtual file added again a version it never had', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});
    mod.upsertVirtualFile('/virtual.ts', 'content');
    const first = hosts[0].getScriptVersion('/virtual.ts');

    mod.removeVirtualFile('/virtual.ts');
    mod.upsertVirtualFile('/virtual.ts', 'other content');

    expect(hosts[0].getScriptVersion('/virtual.ts')).not.toBe(first);
  });

  it('gives a virtual file removed then written again with the same text the version it had', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});
    mod.upsertVirtualFile('/virtual.ts', 'content');
    const first = hosts[0].getScriptVersion('/virtual.ts');

    mod.removeVirtualFile('/virtual.ts');
    mod.removeVirtualFile('/virtual.ts');
    expect(hosts[0].fileExists('/virtual.ts')).toBeFalsy();
    mod.upsertVirtualFile('/virtual.ts', 'content');

    expect(hosts[0].getScriptVersion('/virtual.ts')).toBe(first);
    expect(hosts[0].getScriptFileNames()).toEqual(['/virtual.ts']);
  });

  it('forgets a virtual file removed once TypeScript asks for the files of a program without it', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});
    mod.upsertVirtualFile('/virtual.ts', 'content');
    const first = hosts[0].getScriptVersion('/virtual.ts');

    mod.removeVirtualFile('/virtual.ts');
    expect(hosts[0].getScriptFileNames()).toEqual([]);
    mod.upsertVirtualFile('/virtual.ts', 'content');

    expect(hosts[0].getScriptVersion('/virtual.ts')).not.toBe(first);
  });

  it('gives the virtual files in the order of their paths, whatever order they are written in', async () => {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({}, ['/z.ts', '/y.ts']);
    mod.upsertVirtualFile('/b.ts', 'b');
    mod.upsertVirtualFile('/a.ts', 'a');

    expect(hosts[0].getScriptFileNames()).toEqual(['/z.ts', '/y.ts', '/a.ts', '/b.ts']);
  });
});

describe('LanguageServiceHost', () => {
  async function setupHost() {
    const { mod, ts, fs } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({ strict: true });
    return { mod, ts, fs, host: hosts[0] };
  }

  describe('getScriptVersion()', () => {
    it('returns the virtual file version for a virtual file', async () => {
      const { mod, host } = await setupHost();
      mod.upsertVirtualFile('/virtual.ts', 'content');

      expect(host.getScriptVersion('/virtual.ts')).toBe('1');
    });

    it('returns the mtime-based version for a real file', async () => {
      const { fs, host } = await setupHost();
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 1234 } as never);

      expect(host.getScriptVersion('/real.ts')).toBe('1234');
    });

    it('falls back to the last known version when the file can no longer be stat\'d', async () => {
      const { fs, host } = await setupHost();
      vi.mocked(fs.statSync).mockReturnValueOnce({ mtimeMs: 1234 } as never);
      host.getScriptVersion('/real.ts');

      vi.mocked(fs.statSync).mockImplementation(() => {
        throw new Error('ENOENT');
      });

      expect(host.getScriptVersion('/real.ts')).toBe('1234');
    });

    it('falls back to \'0\' when the file was never successfully stat\'d', async () => {
      const { fs, host } = await setupHost();
      vi.mocked(fs.statSync).mockImplementation(() => {
        throw new Error('ENOENT');
      });

      expect(host.getScriptVersion('/never-existed.ts')).toBe('0');
    });
  });

  describe('getScriptSnapshot()', () => {
    it('returns a snapshot of the virtual file content', async () => {
      const { mod, host } = await setupHost();
      mod.upsertVirtualFile('/virtual.ts', 'const x = 1;');

      const snapshot = host.getScriptSnapshot('/virtual.ts');

      expect(snapshot?.getText(0, snapshot.getLength())).toBe('const x = 1;');
    });

    it('returns undefined when the real file does not exist', async () => {
      const { ts, host } = await setupHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(false);

      expect(host.getScriptSnapshot('/missing.ts')).toBeUndefined();
    });

    it('returns an empty snapshot when the real file exists but cannot be read', async () => {
      const { ts, host } = await setupHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);
      vi.mocked(ts.sys.readFile).mockReturnValue(undefined);

      expect(host.getScriptSnapshot('/unreadable.ts')!.getLength()).toBe(0);
    });

    it('returns a snapshot of the real file content, read once and only when its text is asked for', async () => {
      const { ts, host } = await setupHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);
      vi.mocked(ts.sys.readFile).mockReturnValue('export {};');

      vi.mocked(ts.sys.readFile).mockClear();

      const snapshot = host.getScriptSnapshot('/real.ts')!;
      expect(ts.sys.readFile).not.toHaveBeenCalled();

      expect(snapshot.getText(0, snapshot.getLength())).toBe('export {};');
      expect(ts.sys.readFile).toHaveBeenCalledOnce();
      // The file is parsed whole again
      expect(snapshot.getChangeRange(snapshot)).toBeUndefined();
    });
  });

  it('getCurrentDirectory() returns process.cwd()', async () => {
    const { host } = await setupHost();

    expect(host.getCurrentDirectory()).toBe(process.cwd());
  });

  it('getCompilationSettings() returns the current compilerOptions', async () => {
    const { host } = await setupHost();

    expect(host.getCompilationSettings()).toEqual({ strict: true });
  });

  it('getDefaultLibFileName() delegates to ts.getDefaultLibFilePath()', async () => {
    const { ts, host } = await setupHost();
    vi.mocked(ts.getDefaultLibFilePath).mockReturnValue('/lib/lib.d.ts');
    const opts: CompilerOptions = { target: 99 };

    expect(host.getDefaultLibFileName(opts)).toBe('/lib/lib.d.ts');
    expect(ts.getDefaultLibFilePath).toHaveBeenCalledWith(opts);
  });

  describe('fileExists()', () => {
    it('returns true for a virtual file', async () => {
      const { mod, host } = await setupHost();
      mod.upsertVirtualFile('/virtual.ts', 'content');

      expect(host.fileExists('/virtual.ts')).toBe(true);
    });

    it('delegates to sys.fileExists for a non-virtual file', async () => {
      const { ts, host } = await setupHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);

      expect(host.fileExists('/real.ts')).toBe(true);
      expect(ts.sys.fileExists).toHaveBeenCalledWith('/real.ts');
    });
  });

  describe('readFile()', () => {
    it('returns the virtual file content', async () => {
      const { mod, host } = await setupHost();
      mod.upsertVirtualFile('/virtual.ts', 'content');

      expect(host.readFile('/virtual.ts')).toBe('content');
    });

    it('delegates to sys.readFile for a non-virtual file', async () => {
      const { ts, host } = await setupHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);
      vi.mocked(ts.sys.readFile).mockReturnValue('real content');

      expect(host.readFile('/real.ts')).toBe('real content');
      expect(ts.sys.readFile).toHaveBeenCalledWith('/real.ts');
    });
  });

  it('readDirectory / getDirectories / realpath delegate directly to ts.sys', async () => {
    const { ts, host } = await setupHost();

    expect(host.readDirectory).toBe(ts.sys.readDirectory);
    expect(host.getDirectories).toBe(ts.sys.getDirectories);
    expect(host.realpath).toBe(ts.sys.realpath);
  });

  it('reads what the steps of a request ask of the disk once, and again for the next request', async () => {
    const { ts, fs, host } = await setupHost();
    vi.mocked(fs.statSync).mockClear().mockReturnValue({ mtimeMs: 1 } as never);
    vi.mocked(ts.sys.fileExists).mockReturnValue(true);
    vi.mocked(ts.sys.directoryExists).mockReturnValue(true);
    const ask = () => [host.getProjectVersion!(), host.getScriptVersion('/src/a.ts'), host.fileExists('/src/a.ts'), host.directoryExists!('/src')];

    const first = ask();
    expect(ask()).toEqual(first);
    expect(fs.statSync).toHaveBeenCalledOnce();
    expect(ts.sys.fileExists).toHaveBeenCalledOnce();
    expect(ts.sys.directoryExists).toHaveBeenCalledOnce();

    await new Promise(resolve => setImmediate(resolve));
    vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 2 } as never);
    vi.mocked(ts.sys.fileExists).mockReturnValue(false);
    vi.mocked(ts.sys.directoryExists).mockReturnValue(false);
    const next = ask();
    expect(next.slice(1)).toEqual(['2', false, false]);
    expect(next[0]).not.toBe(first[0]);
  });

  it('gives the project a new version only when its files, its options or a text changed', async () => {
    const { mod, host } = await setupHost();
    const options: CompilerOptions = {};
    const files = ['/src/a.ts'];
    /**
     * Whether something gave the project another version.
     */
    const changes = (change: () => unknown) => {
      const version = host.getProjectVersion!();
      change();
      return host.getProjectVersion!() !== version;
    };

    expect(changes(() => mod.getLanguageService(options, files))).toBe(true);
    expect(changes(() => mod.getLanguageService(options, files))).toBe(false);
    expect(changes(() => mod.getLanguageService(options))).toBe(true);
    expect(changes(() => mod.getLanguageService(options))).toBe(false);
    expect(changes(() => mod.registerRealFile('/src/b.ts'))).toBe(true);
    expect(changes(() => mod.registerRealFile('/src/b.ts'))).toBe(false);
    expect(changes(() => mod.removeRealFile('/src/b.ts'))).toBe(true);
    expect(changes(() => mod.removeRealFile('/src/b.ts'))).toBe(false);
    expect(changes(() => mod.upsertVirtualFile('/shim.ts', 'a'))).toBe(true);
    expect(changes(() => mod.upsertVirtualFile('/shim.ts', 'a'))).toBe(false);
    expect(changes(() => mod.removeVirtualFile('/shim.ts'))).toBe(true);
    expect(changes(() => mod.removeVirtualFile('/shim.ts'))).toBe(false);
    expect(changes(() => mod.upsertVirtualFile('/shim.ts', 'a'))).toBe(true);
    expect(changes(() => mod.setDocumentOverlay('/src/a.ts', 'a'))).toBe(true);
    expect(changes(() => mod.setDocumentOverlay('/src/a.ts', 'a'))).toBe(false);
    expect(changes(() => mod.removeDocumentOverlay('/src/a.ts'))).toBe(true);
    expect(changes(() => mod.removeDocumentOverlay('/src/a.ts'))).toBe(false);
    expect(changes(() => mod.invalidateRealFiles())).toBe(true);
  });

  describe('with the real files cached', () => {
    async function setupCachedHost() {
      const setup = await setupHost();
      setup.mod.cacheRealFiles();
      return setup;
    }

    it('stats a real file once, giving the version read until a change of the file is reported', async () => {
      const { mod, fs, host } = await setupCachedHost();
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 1 } as never);

      expect(host.getScriptVersion('/real.ts')).toBe('1');
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 2 } as never);
      expect(host.getScriptVersion('/real.ts')).toBe('1');
      expect(fs.statSync).toHaveBeenCalledTimes(1);

      mod.invalidateRealFiles();
      expect(host.getScriptVersion('/real.ts')).toBe('2');
      expect(fs.statSync).toHaveBeenCalledTimes(2);
    });

    it('does not keep a version it could not read, falling back to \'0\'', async () => {
      const { fs, host } = await setupCachedHost();
      vi.mocked(fs.statSync).mockImplementation(() => {
        throw new Error('ENOENT');
      });

      expect(host.getScriptVersion('/missing.ts')).toBe('0');
      expect(host.getScriptVersion('/missing.ts')).toBe('0');
      expect(fs.statSync).toHaveBeenCalledTimes(2);
    });

    it('reads whether a real file exists once, also to read it, until a change of the file is reported', async () => {
      const { mod, ts, host } = await setupCachedHost();
      vi.mocked(ts.sys.fileExists).mockReturnValue(false);

      expect(host.fileExists('/new.ts')).toBe(false);
      expect(host.readFile('/new.ts')).toBeUndefined();
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(1);

      vi.mocked(ts.sys.fileExists).mockReturnValue(true);
      vi.mocked(ts.sys.readFile).mockReturnValue('created');
      mod.invalidateRealFiles();
      expect(host.fileExists('/new.ts')).toBe(true);
      expect(host.readFile('/new.ts')).toBe('created');
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(2);
    });

    it('reads whether a directory exists once, and again once a change of the files is reported', async () => {
      const { mod, ts, host } = await setupCachedHost();
      vi.mocked(ts.sys.directoryExists).mockReturnValue(false);

      expect(host.directoryExists!('/node_modules/installed')).toBe(false);
      vi.mocked(ts.sys.directoryExists).mockReturnValue(true);
      expect(host.directoryExists!('/node_modules/installed')).toBe(false);

      mod.invalidateRealFiles();
      expect(host.directoryExists!('/node_modules/installed')).toBe(true);
      expect(ts.sys.directoryExists).toHaveBeenCalledTimes(2);
    });

    it('reads the same file once whatever the separators and the drive case of its path', async () => {
      const { fs, host } = await setupCachedHost();
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 1 } as never);
      host.getScriptVersion('C:\\project\\a.ts');

      expect(host.getScriptVersion('c:/project/a.ts')).toBe('1');
      expect(fs.statSync).toHaveBeenCalledTimes(1);
    });

    it('reads the disk again once disposed, still caching the real files', async () => {
      const { mod, ts, fs, host } = await setupCachedHost();
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 1 } as never);
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);
      vi.mocked(ts.sys.directoryExists).mockReturnValue(true);
      host.getScriptVersion('/real.ts');
      host.fileExists('/real.ts');
      host.directoryExists!('/src');

      mod.disposeLanguageService();
      vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 2 } as never);
      expect(host.getScriptVersion('/real.ts')).toBe('2');
      expect(host.getScriptVersion('/real.ts')).toBe('2');
      host.fileExists('/real.ts');
      host.directoryExists!('/src');
      expect(fs.statSync).toHaveBeenCalledTimes(2);
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(2);
      expect(ts.sys.directoryExists).toHaveBeenCalledTimes(2);
    });

    it('gives TypeScript a resolver sharing one cache of the resolutions among the Programs, until a change is reported', async () => {
      const { mod, ts } = await setupHost();
      const { hosts, instances } = mockLanguageServiceFactory(ts);
      mod.cacheRealFiles();
      mod.cacheRealFiles();
      mod.getLanguageService({ strict: true });
      const literals = [{ text: './a' }, { text: './b' }] as never[];
      const sourceFile = {} as never;
      const resolve = () => hosts[0].resolveModuleNameLiterals!(literals, '/src/main.ts', undefined, { strict: true }, sourceFile, undefined);

      expect(resolve()).toEqual([{ resolvedModule: { resolvedFileName: '/resolved/./a.ts' } }, { resolvedModule: { resolvedFileName: '/resolved/./b.ts' } }]);
      resolve();
      expect(ts.createModuleResolutionCache).toHaveBeenCalledOnce();
      // The paths are kept as written
      expect(vi.mocked(ts.createModuleResolutionCache).mock.calls[0][1]('/Src/A.ts')).toBe('/Src/A.ts');
      const cache = vi.mocked(ts.createModuleResolutionCache).mock.results[0].value;
      expect(ts.resolveModuleName).toHaveBeenCalledWith('./a', '/src/main.ts', { strict: true }, hosts[0], cache, undefined, 99);
      expect(ts.getModeForUsageLocation).toHaveBeenCalledWith(sourceFile, literals[0], { strict: true });

      mod.invalidateRealFiles();
      resolve();
      expect(ts.createModuleResolutionCache).toHaveBeenCalledTimes(2);

      // Other options resolve the modules again, the same ones do not
      mod.getLanguageService({ strict: false });
      resolve();
      mod.getLanguageService({ strict: false });
      resolve();
      expect(ts.createModuleResolutionCache).toHaveBeenCalledTimes(3);

      mod.disposeLanguageService();
      resolve();
      expect(ts.createModuleResolutionCache).toHaveBeenCalledTimes(4);
      expect(instances[0].dispose).toHaveBeenCalledOnce();
    });

    it('creates the LanguageService again once the real files are cached, with the resolver, disposing the one created before', async () => {
      const { mod, ts } = await load();
      const { hosts, instances } = mockLanguageServiceFactory(ts);
      mod.getLanguageService({});

      expect(hosts[0].resolveModuleNameLiterals).toBeUndefined();
      mod.cacheRealFiles();
      expect(instances[0].dispose).toHaveBeenCalledOnce();
      mod.getLanguageService({});
      expect(hosts[1].resolveModuleNameLiterals).toBeTypeOf('function');
    });

    it('keeps the files of the project instances from a request to the next only once asked to', async () => {
      const { mod, ts } = await setupHost();
      const { hosts } = mockLanguageServiceFactory(ts);
      const project = mod.getProjectLanguageService('/project/tsconfig.json');
      project.getLanguageService({});
      vi.mocked(ts.sys.fileExists).mockReturnValue(true);

      hosts[0].fileExists('/project/a.ts');
      await new Promise(resolve => setImmediate(resolve));
      hosts[0].fileExists('/project/a.ts');
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(2);

      project.cacheRealFiles();
      hosts[0].fileExists('/project/a.ts');
      await new Promise(resolve => setImmediate(resolve));
      hosts[0].fileExists('/project/a.ts');
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(3);

      project.invalidateRealFiles();
      hosts[0].fileExists('/project/a.ts');
      expect(ts.sys.fileExists).toHaveBeenCalledTimes(4);
    });
  });
});

describe('document overlays', () => {
  async function setupHost() {
    const { mod, ts } = await load();
    const { hosts } = mockLanguageServiceFactory(ts);
    vi.mocked(ts.createDocumentRegistry).mockReturnValue({} as never);
    mod.getLanguageService({});
    return { mod, ts, host: hosts[0] };
  }

  it('reads the unsaved text of an open document in place of the file on disk, whatever the separators and the drive case', async () => {
    const { mod, ts, host } = await setupHost();
    vi.mocked(ts.sys.fileExists).mockReturnValue(false);

    mod.setDocumentOverlay('C:\\src\\open.ts', 'unsaved');

    expect(host.readFile('c:/src/open.ts')).toBe('unsaved');
    expect(host.fileExists('C:/src/open.ts')).toBe(true);
    expect(host.getScriptVersion('c:/src/open.ts')).toBe('overlay-1');
    const snapshot = host.getScriptSnapshot('c:/src/open.ts');
    expect(snapshot?.getText(0, snapshot.getLength())).toBe('unsaved');
    expect(mod.readDocument('c:/src/open.ts')).toBe('unsaved');

    mod.setDocumentOverlay('c:/src/open.ts', 'changed');
    expect(host.getScriptVersion('c:/src/open.ts')).toBe('overlay-2');
  });

  it('reads the file on disk again once the document is closed', async () => {
    const { mod, ts, host } = await setupHost();
    vi.mocked(ts.sys.fileExists).mockReturnValue(true);
    vi.mocked(ts.sys.readFile).mockReturnValue('saved');

    mod.setDocumentOverlay('/src/closed.ts', 'unsaved');
    mod.removeDocumentOverlay('/src/closed.ts');

    expect(host.readFile('/src/closed.ts')).toBe('saved');
    expect(mod.readDocument('/src/closed.ts')).toBe('saved');
  });

  it('gives a document opened again a version it never had, so that its new text is read', async () => {
    const { mod, host } = await setupHost();

    mod.setDocumentOverlay('/src/reopened.ts', 'first');
    const first = host.getScriptVersion('/src/reopened.ts');
    mod.removeDocumentOverlay('/src/reopened.ts');
    mod.setDocumentOverlay('/src/reopened.ts', 'second');

    expect(host.getScriptVersion('/src/reopened.ts')).not.toBe(first);
  });

  it('reads nothing for a file that is neither open nor on disk', async () => {
    const { mod, ts } = await load();
    vi.mocked(ts.sys.fileExists).mockReturnValue(false);

    expect(mod.readDocument('/src/missing.ts')).toBeUndefined();
  });

  it('tells whether the text of a document changed: opened, edited, closed or saved', async () => {
    const { mod, fs } = await load();
    vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 1 } as never);
    const version = () => mod.readDocumentVersion('/src/a.ts');
    const saved = version();

    mod.setDocumentOverlay('/src/a.ts', 'opened');
    const opened = version();
    mod.setDocumentOverlay('/src/a.ts', 'edited');
    expect(new Set([saved, opened, version()]).size).toBe(3);

    mod.removeDocumentOverlay('/src/a.ts');
    expect(version()).toBe(saved);

    vi.mocked(fs.statSync).mockReturnValue({ mtimeMs: 2 } as never);
    expect(version()).not.toBe(saved);

    vi.mocked(fs.statSync).mockImplementation(() => { throw new Error('ENOENT'); });
    expect(version()).toBeUndefined();
  });
});

describe('getProjectLanguageService()', () => {
  it('returns the default instance, used by the module-level functions, for a file outside of any project', async () => {
    const { mod, ts } = await load();
    const { instances } = mockLanguageServiceFactory(ts);

    expect(mod.getProjectLanguageService(undefined).getLanguageService({})).toBe(mod.getLanguageService({}));
    expect(instances).toHaveLength(1);
  });

  it('returns one instance per tsconfig.json, each with its own LanguageService', async () => {
    const { mod, ts } = await load();
    const { hosts, instances } = mockLanguageServiceFactory(ts);

    const root = mod.getProjectLanguageService('C:\\repo\\tsconfig.json');
    const docs = mod.getProjectLanguageService('c:/repo/docs/tsconfig.json');
    expect(mod.getProjectLanguageService('c:/repo/tsconfig.json')).toBe(root);
    expect(docs).not.toBe(root);

    root.getLanguageService({ strict: true });
    docs.getLanguageService({ strict: false });
    root.upsertVirtualFile('/repo/a.ts.__typecheck__.ts', 'a');
    docs.registerRealFile('/repo/docs/b.ts');

    expect(hosts[0].getScriptFileNames()).toEqual(['/repo/a.ts.__typecheck__.ts']);
    expect(hosts[1].getScriptFileNames()).toEqual(['/repo/docs/b.ts']);

    mod.disposeProjectLanguageServices();
    expect(instances.every(instance => instance.dispose.mock.calls.length === 1)).toBe(true);
    expect(mod.getProjectLanguageService('c:/repo/tsconfig.json')).not.toBe(root);
  });

  it('disposes an instance that never created its LanguageService', async () => {
    const { mod } = await load();

    expect(() => mod.getProjectLanguageService('/other/tsconfig.json').dispose()).not.toThrow();
  });
});
