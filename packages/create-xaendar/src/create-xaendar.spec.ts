import { afterEach, describe, expect, it, vi } from 'vitest';

const run = vi.fn();

vi.mock('@xaendar/cli/xd', () => {
  run(process.argv.slice(2));
  return {};
});

const { argv } = process;

afterEach(() => {
  process.argv = argv;
});

describe('create-xaendar', () => {
  it('runs xd new with the name and the options given to it', async () => {
    process.argv = ['node', 'create-xaendar', 'my-app', '--routing'];

    await import('./create-xaendar');

    expect(run).toHaveBeenCalledExactlyOnceWith(['new', 'my-app', '--routing']);
  });
});
