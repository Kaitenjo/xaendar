import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preprocessCSS, resolveConfig, type ResolvedConfig } from 'vite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../path/path.utils';
import { invalidateResolvedPaths, refreshResolvers } from './path-resolvers.utils';

describe('refreshResolvers()', () => {
  let dir: string;
  let config: ResolvedConfig;

  /**
   * Compiles a stylesheet of the project, as the dev server does.
   *
   * @param path - Its path.
   * @param source - Its content.
   * @returns The CSS, on one line.
   */
  const compile = async (path: string, source: string): Promise<string> => (await preprocessCSS(source, `${dir}/${path}`, config)).code.replace(/\s+/g, ' ');

  // One configuration: out of a dev server, Vite keeps the resolvers of the first one Sass compiles with
  beforeAll(async () => {
    dir = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-resolvers-'))));
    mkdirSync(`${dir}/theme`);
    config = await resolveConfig({ configFile: false, logLevel: 'silent', root: dir, resolve: { alias: { '~': `${dir}/theme` } } }, 'serve');
    refreshResolvers(config);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ['a partial of Sass', 'a.scss', '@use "./part"; .a { color: part.$c }', '_part.scss', '$c: red;', '.a { color: red; }'],
    ['a partial an alias leads to', 'a.scss', '@use "~/colors" as part; .a { color: part.$c }', 'theme/_colors.scss', '$c: red;', '.a { color: red; }'],
    ['a stylesheet', 'a.css', '@import "./part.css";', 'part.css', '.a { color: red }', '.a { color: red }']
  ])('finds %s created after its import failed', async (_, path, source, imported, content, css) => {
    await expect(compile(path, source)).rejects.toThrow();

    writeFileSync(`${dir}/${imported}`, content);
    invalidateResolvedPaths();

    expect(await compile(path, source)).toBe(css);
  });

  it('follows a partial renamed', async () => {
    writeFileSync(`${dir}/_renamed.scss`, '$c: red;');
    expect(await compile('a.scss', '@use "./renamed" as part; .a { color: part.$c }')).toBe('.a { color: red; }');

    renameSync(`${dir}/_renamed.scss`, `${dir}/renamed.scss`);
    invalidateResolvedPaths();

    expect(await compile('a.scss', '@use "./renamed" as part; .a { color: part.$c }')).toBe('.a { color: red; }');
  });

  it('keeps the resolver until a file changes', async () => {
    const createResolver = vi.fn(() => vi.fn(async (id: string) => id));
    const project = { createResolver } as unknown as ResolvedConfig;
    refreshResolvers(project);

    const resolver = project.createResolver({ extensions: ['.css'] });
    expect(await resolver('./a.css')).toBe('./a.css');
    await resolver('./b.css');
    expect(createResolver).toHaveBeenCalledOnce();

    invalidateResolvedPaths();
    await resolver('./a.css');
    await resolver('./b.css');
    expect(createResolver).toHaveBeenCalledTimes(2);
    expect(createResolver).toHaveBeenLastCalledWith({ extensions: ['.css'] });
    expect(createResolver.mock.contexts).toEqual([project, project]);
  });
});
