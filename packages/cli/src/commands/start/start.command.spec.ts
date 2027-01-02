import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  createServer: vi.fn()
}));

const { createPlugins } = vi.hoisted(() => ({ createPlugins: vi.fn() }));
const { PLUGINS } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }] }));

vi.mock('../../utils/plugins', () => ({
  createPlugins
}));

import { startCommand } from './start.command';

/**
 * Temporary project directory the command starts.
 */
let projectDir: string;

/**
 * Writes the `xaendar.json` of the project.
 *
 * @param config - Its content.
 */
function configure(config: object): void {
  writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify(config));
}

beforeEach(() => {
  vi.clearAllMocks();
  createPlugins.mockReturnValue(PLUGINS);
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-start-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
  rmSync(projectDir, { recursive: true, force: true });
});

describe('startCommand()', () => {
  it('registers the "start" command with its "s" alias', () => {
    const command = startCommand();

    expect(command.name()).toBe('start');
    expect(command.aliases()).toContain('s');
  });

  it('creates and starts a vite dev server with the shared plugins, printing its addresses once it listens', async () => {
    configure({});
    const calls: string[] = [];
    const listen = vi.fn(async () => {
      calls.push('listen');
    });
    const printUrls = vi.fn(() => {
      calls.push('printUrls');
    });
    vi.mocked(createServer).mockResolvedValue({ listen, printUrls } as unknown as Awaited<ReturnType<typeof createServer>>);
    const command = startCommand();

    await command.parseAsync([], { from: 'user' });

    expect(createServer).toHaveBeenCalledTimes(1);
    expect(createServer).toHaveBeenCalledWith({ plugins: [...PLUGINS, expect.objectContaining({ name: 'xaendar:restart' })] });
    expect(createPlugins).toHaveBeenCalledExactlyOnceWith(undefined, undefined, true);
    expect(calls).toEqual(['listen', 'printUrls']);
  });

  describe('with an i18n section', () => {
    beforeEach(() => {
      mkdirSync(join(projectDir, 'locale'));
      writeFileSync(join(projectDir, 'locale', 'messages.it.json'), JSON.stringify({ hello: 'Ciao' }));
      configure({ i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' }, missing: 'error' } });
      vi.mocked(createServer).mockResolvedValue({ listen: vi.fn(), printUrls: vi.fn() } as unknown as Awaited<ReturnType<typeof createServer>>);
    });

    it('serves the source language by default, with no catalog', async () => {
      await startCommand().parseAsync([], { from: 'user' });

      expect(createPlugins).toHaveBeenCalledExactlyOnceWith(undefined, { locale: 'en', missing: 'error' }, true);
    });

    it('shows the messages before their translations with --pseudo', async () => {
      await startCommand().parseAsync(['--pseudo'], { from: 'user' });

      expect(createPlugins).toHaveBeenCalledExactlyOnceWith(undefined, { locale: 'en', pseudo: true }, true);
    });

    it('serves the language --locale names, with its catalog', async () => {
      await startCommand().parseAsync(['--locale', 'IT'], { from: 'user' });

      expect(createPlugins).toHaveBeenCalledExactlyOnceWith(undefined, {
        locale: 'it',
        catalog: expect.any(Function),
        files: [expect.stringMatching(/locale[\\/]messages\.it\.json$/)],
        missing: 'error'
      }, true);
      const { catalog } = vi.mocked(createPlugins).mock.calls[0][1] as { readonly catalog: () => unknown };
      expect(catalog()).toEqual({ hello: 'Ciao' });
    });

    it('fails, starting nothing, for a language that is not one of the project', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await startCommand().parseAsync(['--locale', 'fr'], { from: 'user' });

      expect(error).toHaveBeenCalledExactlyOnceWith('✖  --locale fr: fr is not a language of the project, whose xaendar.json builds en, it.');
      expect(process.exitCode).toBe(1);
      expect(createServer).not.toHaveBeenCalled();
    });
  });

  describe('with an i18n section in the mode runtime', () => {
    beforeEach(() => {
      mkdirSync(join(projectDir, 'locale'));
      writeFileSync(join(projectDir, 'locale', 'messages.it.json'), JSON.stringify({ hello: 'Ciao' }));
      configure({ i18n: { mode: 'runtime', url: 'none', sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });
      vi.mocked(createServer).mockResolvedValue({ listen: vi.fn(), printUrls: vi.fn() } as unknown as Awaited<ReturnType<typeof createServer>>);
    });

    it('serves every language', async () => {
      await startCommand().parseAsync([], { from: 'user' });

      expect(createPlugins).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ mode: 'runtime', url: 'none', sourceLocale: 'en' }), true);
    });

    it('refuses --locale, starting nothing', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await startCommand().parseAsync(['--locale', 'it'], { from: 'user' });

      expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('✖  --locale it: the project speaks every language in one build'));
      expect(process.exitCode).toBe(1);
      expect(createServer).not.toHaveBeenCalled();
    });
  });

  it('fails, starting nothing, when --locale is given to a project without an i18n section', async () => {
    configure({});
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await startCommand().parseAsync(['--locale', 'it'], { from: 'user' });

    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('✖  --locale it: xaendar.json has no i18n section'));
    expect(process.exitCode).toBe(1);
    expect(createServer).not.toHaveBeenCalled();
  });
});
