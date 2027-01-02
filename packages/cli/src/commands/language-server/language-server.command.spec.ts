import { startLanguageServer } from '@xaendar/language-server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { languageServerCommand } from './language-server.command';

/**
 * The arguments the process had when the server started.
 */
let startedWith: string[] | undefined;

vi.mock('@xaendar/language-server', () => ({ startLanguageServer: vi.fn(() => startedWith = [...process.argv]) }));

const { argv, exitCode } = process;
const isTTY = process.stdin.isTTY;

beforeEach(() => {
  startedWith = undefined;
  process.stdin.isTTY = false;
});

afterEach(() => {
  process.argv = argv;
  process.exitCode = exitCode;
  process.stdin.isTTY = isTTY;
  vi.restoreAllMocks();
});

/**
 * Runs the command as an editor does.
 *
 * @param args - The arguments the editor adds.
 */
async function run(...args: string[]): Promise<void> {
  process.argv = ['node', 'xd', 'language-server', ...args];
  await languageServerCommand().parseAsync(args, { from: 'user' });
}

describe('languageServerCommand', () => {
  it('starts the server on the standard streams, writing nothing itself', async () => {
    const write = vi.spyOn(process.stdout, 'write');

    await run();

    expect(startedWith).toEqual(['node', 'xd', 'language-server', '--stdio']);
    expect(write).not.toHaveBeenCalled();
  });

  it('accepts the arguments the editors add', async () => {
    await run('--stdio', '--clientProcessId=1', 'other');

    expect(startedWith).toEqual(['node', 'xd', 'language-server', '--stdio', '--clientProcessId=1', 'other']);
  });

  it('tells who runs it in a terminal that an editor does', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    vi.mocked(startLanguageServer).mockClear();
    process.stdin.isTTY = true;

    await run();

    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('An editor starts this command'));
    expect(process.exitCode).toBe(1);
    expect(startLanguageServer).not.toHaveBeenCalled();
  });
});
