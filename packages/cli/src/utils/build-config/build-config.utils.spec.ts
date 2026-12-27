import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveBuildConfig } from './build-config.utils';

let projectDir: string;

beforeEach(() => {
  projectDir = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-build-config-')));
  mkdirSync(join(projectDir, 'src'));
  writeFileSync(join(projectDir, 'vite.config.js'), 'export default ({ mode }) => ({ root: \'src\', build: { outDir: `../dist/${mode}` } });');
  writeFileSync(join(projectDir, 'src', 'main.js'), 'console.log(import.meta.env.DEV, import.meta.env.PROD, process.env.NODE_ENV);');
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(projectDir, { recursive: true, force: true });
});

describe('resolveBuildConfig()', () => {
  it('reads the configuration of the project in the mode of the build', async () => {
    const { root, build: { outDir } } = await resolveBuildConfig();

    expect(resolve(root, outDir)).toBe(join(projectDir, 'dist', 'production'));
  });

  it('leaves the builds after it in production, in a shell setting no NODE_ENV', async () => {
    vi.stubEnv('NODE_ENV', undefined);

    await resolveBuildConfig();
    const { output } = await build({ logLevel: 'silent', build: { write: false, rolldownOptions: { input: join(projectDir, 'src', 'main.js') } } }) as Rolldown.RolldownOutput;

    expect(output[0].code).toContain('console.log(!1,!0,`production`)');
  });

  it('keeps the NODE_ENV of the shell', async () => {
    vi.stubEnv('NODE_ENV', 'staging');

    await resolveBuildConfig();

    expect(process.env.NODE_ENV).toBe('staging');
  });
});
