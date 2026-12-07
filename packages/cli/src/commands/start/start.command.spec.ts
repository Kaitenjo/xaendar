import { createServer } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => ({
  createServer: vi.fn()
}));

const { PLUGINS } = vi.hoisted(() => ({ PLUGINS: [{ name: 'babel' }, { name: 'xaendar' }] }));

vi.mock('../../utils/plugins', () => ({
  createPlugins: () => PLUGINS
}));

import { startCommand } from './start.command';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('startCommand()', () => {
  it('registers the "start" command with its "s" alias', () => {
    const command = startCommand();

    expect(command.name()).toBe('start');
    expect(command.aliases()).toContain('s');
  });

  it('creates and starts a vite dev server with the shared plugins, printing its addresses once it listens', async () => {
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
    expect(createServer).toHaveBeenCalledWith({ plugins: PLUGINS });
    expect(calls).toEqual(['listen', 'printUrls']);
  });
});
