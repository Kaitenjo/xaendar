import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateGuard } from './guard.command';

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'xd-guard-'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit called');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('generateGuard()', () => {
  it('writes the guard and its spec, named after it in camelCase, in a folder created with its parents', () => {
    const path = join(dir, 'core', 'guards');

    generateGuard('has-role', path);

    expect(readFileSync(join(path, 'has-role.guard.ts'), 'utf8')).toContain('export const hasRoleGuard: CanActivate = _context => {\n  return true;\n};');
    expect(readFileSync(join(path, 'has-role.guard.spec.ts'), 'utf8')).toContain('import { hasRoleGuard } from \'./has-role.guard\';');
    expect(readFileSync(join(path, 'has-role.guard.spec.ts'), 'utf8')).toContain('expect(hasRoleGuard(guardContext({ url: \'/\' }))).toBe(true);');
  });

  it('drops the -guard ending of the name', () => {
    generateGuard('auth-guard', dir);

    expect(readFileSync(join(dir, 'auth.guard.ts'), 'utf8')).toContain('export const authGuard: CanActivate');
  });

  it.each([['Auth'], ['auth_guard'], ['1st'], ['../auth'], ['']])('exits without writing anything for the name "%s"', name => {
    expect(() => generateGuard(name, join(dir, 'guards'))).toThrow('process.exit called');

    expect(console.error).toHaveBeenCalledWith(`✖  Invalid guard name "${name}": use lowercase words separated by hyphens (auth, has-role).`);
    expect(existsSync(join(dir, 'guards'))).toBe(false);
  });

  it('exits when the guard exists, and replaces it with force', () => {
    generateGuard('auth', dir);

    expect(() => generateGuard('auth', dir)).toThrow('process.exit called');
    expect(console.error).toHaveBeenCalledWith('✖  Guard "auth" already exists.');

    generateGuard('auth', dir, true);

    expect(process.exit).toHaveBeenCalledTimes(1);
  });
});
