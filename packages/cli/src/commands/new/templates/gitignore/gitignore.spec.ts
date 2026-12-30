import { describe, expect, it } from 'vitest';
import { gitignore } from './gitignore';

describe('gitignore()', () => {
  it('leaves out the installed packages, the builds and what the tests write', () => {
    const lines = gitignore().split('\n');

    expect(lines).toEqual(expect.arrayContaining(['node_modules/', 'dist/', '*.tsbuildinfo', 'coverage/', '.vitest/']));
  });

  it('leaves out the local environment files but their example', () => {
    const lines = gitignore().split('\n');

    expect(lines).toEqual(expect.arrayContaining(['.env', '.env.*', '!.env.example']));
  });

  it('ends with a newline', () => {
    expect(gitignore().endsWith('\n')).toBe(true);
  });
});
