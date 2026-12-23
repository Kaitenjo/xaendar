import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

vi.mock('../xaendar-config/xaendar-config.utils', () => ({
  enterProject: vi.fn(),
  readI18nConfig: vi.fn()
}));

vi.mock('../i18n-tools/i18n-tools.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../i18n-tools/i18n-tools.utils')>(),
  loadI18nTools: vi.fn()
}));

import type { I18nConfig } from '../../types/i18n-config.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import { I18nCommandError, loadI18nTools } from '../i18n-tools/i18n-tools.utils';
import { enterProject, readI18nConfig } from '../xaendar-config/xaendar-config.utils';
import { runI18nCommand } from './i18n-command.utils';

const PROJECT = { dir: '/app', configPath: '/app/xaendar.json', config: {} };
const CONFIG = { dir: '/app', sourceLocale: 'en', source: '/app/locale/messages.en.json', locales: {}, missing: 'warning', mode: 'build', url: 'prefix' } as const satisfies I18nConfig;
const TOOLS = {} as I18nTools;

let error: MockInstance<typeof console.error>;

beforeEach(() => {
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(enterProject).mockReturnValue(PROJECT);
  vi.mocked(readI18nConfig).mockReturnValue(CONFIG);
  vi.mocked(loadI18nTools).mockResolvedValue(TOOLS);
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

describe('runI18nCommand()', () => {
  it('runs the command with the project, its configuration of the messages and the tools', async () => {
    const run = vi.fn().mockResolvedValue(true);

    await runI18nCommand(run);

    expect(readI18nConfig).toHaveBeenCalledExactlyOnceWith('/app');
    expect(loadI18nTools).toHaveBeenCalledExactlyOnceWith('/app');
    expect(run).toHaveBeenCalledExactlyOnceWith(PROJECT, CONFIG, TOOLS);
    expect(process.exitCode).toBeUndefined();
  });

  it('sets the exit code to 1 when the command fails, whether it answers at once or later', async () => {
    await runI18nCommand(() => false);
    expect(process.exitCode).toBe(1);

    process.exitCode = undefined;
    await runI18nCommand(() => Promise.resolve(false));
    expect(process.exitCode).toBe(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('tells there is no project', async () => {
    vi.mocked(enterProject).mockReturnValue(undefined);
    const run = vi.fn();

    await runI18nCommand(run);

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  No xaendar.json found: run the command inside a project.');
    expect(process.exitCode).toBe(1);
    expect(run).not.toHaveBeenCalled();
  });

  it('tells how to add the section when the project has none', async () => {
    vi.mocked(readI18nConfig).mockReturnValue(undefined);

    await runI18nCommand(vi.fn());

    expect(error).toHaveBeenCalledExactlyOnceWith('✖  /app/xaendar.json has no i18n section: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.');
    expect(process.exitCode).toBe(1);
  });

  it('prints what the user can fix as the error of the command, and throws any other', async () => {
    vi.mocked(loadI18nTools).mockRejectedValue(new I18nCommandError('@xaendar/i18n is not installed'));
    await runI18nCommand(vi.fn());
    expect(error).toHaveBeenCalledExactlyOnceWith('✖  @xaendar/i18n is not installed');
    expect(process.exitCode).toBe(1);

    vi.mocked(loadI18nTools).mockRejectedValue(new TypeError('a defect'));
    await expect(runI18nCommand(vi.fn())).rejects.toThrow('a defect');
  });
});
