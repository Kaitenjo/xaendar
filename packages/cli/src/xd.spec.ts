import { readFileSync } from 'node:fs';
import module from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  readFileSync: vi.fn()
}));

vi.mock('node:module', () => ({
  default: { enableCompileCache: vi.fn(), flushCompileCache: vi.fn() }
}));

const loaded = vi.fn();

vi.mock('./index', () => {
  loaded();
  return {};
});

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

describe('xd', () => {
  it('runs the CLI on a Node the package accepts, once its cache of compiled code is on', async () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ engines: { node: `^${process.versions.node}` } }));

    await import('./xd');

    expect(loaded).toHaveBeenCalledOnce();
    expect(module.enableCompileCache).toHaveBeenCalledBefore(loaded);
    expect(process.exitCode).toBeUndefined();
  });

  it('writes the compiled code while a command that lasts runs', async () => {
    vi.useFakeTimers();
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ engines: { node: `^${process.versions.node}` } }));

    await import('./xd');
    expect(module.flushCompileCache).not.toHaveBeenCalled();

    vi.advanceTimersByTime(10_000);
    expect(module.flushCompileCache).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('names the versions of Node it needs in one line, without loading the CLI, on another one', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ engines: { node: '^1.2.0 || >=999.0.0' } }));

    await import('./xd');

    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  xd needs Node ^1.2.0 || >=999.0.0: this is Node ${process.versions.node}`);
    expect(process.exitCode).toBe(1);
    expect(loaded).not.toHaveBeenCalled();
    expect(module.enableCompileCache).not.toHaveBeenCalled();
  });
});
