import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startServer } from './start-server.util';

/**
 * Starts a server, recording what it listens to on the process in place of doing so.
 *
 * @returns The listeners of the process, by event, and the server.
 */
function start(): { listeners: Map<string, (error: unknown) => void>, server: { listen: ReturnType<typeof vi.fn>, on: ReturnType<typeof vi.fn> } } {
  const listeners = new Map<string, (error: unknown) => void>();
  vi.spyOn(process, 'on').mockImplementation(((event: string, listener: (error: unknown) => void) => listeners.set(event, listener)) as unknown as typeof process.on);
  const server = { listen: vi.fn(), on: vi.fn() };
  startServer(server as unknown as Server, 4000);
  return { listeners, server };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('startServer()', () => {
  it('listens on the port, telling where', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { server } = start();
    server.listen.mock.calls[0][1]();

    expect(server.listen).toHaveBeenCalledWith(4000, expect.any(Function));
    expect(log).toHaveBeenCalledWith('Listening on http://localhost:4000');
  });

  it.each(['unhandledRejection', 'uncaughtException'])('keeps running after an %s, reporting it', event => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    start().listeners.get(event)!('refused');

    expect(error).toHaveBeenCalledWith('refused');
  });

  it('ends the process with the code 1 when the server cannot start', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const [event, fail] = start().server.on.mock.calls[0];
    fail('taken');

    expect(event).toBe('error');
    expect(error).toHaveBeenCalledWith('taken');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
