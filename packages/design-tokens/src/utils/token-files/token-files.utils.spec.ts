import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolvePosixPath } from '../path/path.utils';
import { resolveTokenFile } from './token-files.utils';

describe('resolveTokenFile()', () => {
  let dir: string;

  beforeAll(() => {
    dir = resolvePosixPath(realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-tokens-'))));
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'node_modules/@acme/ui'), { recursive: true });
    writeFileSync(join(dir, 'src/tokens.css'), '');
    writeFileSync(join(dir, 'node_modules/@acme/ui/package.json'), '{ "name": "@acme/ui", "exports": { "./tokens.css": "./theme/tokens.css", "./theme": { "style": "./theme/tokens.css" } } }');
    mkdirSync(join(dir, 'node_modules/@acme/ui/theme'));
    writeFileSync(join(dir, 'node_modules/@acme/ui/theme/tokens.css'), '');
  });

  afterAll(() => rmSync(dir, { recursive: true }));

  it('finds a file of the project, relative to its folder', () => {
    expect(resolveTokenFile('src/tokens.css', dir)).toBe(`${dir}/src/tokens.css`);
    expect(resolveTokenFile('./src/tokens.css', dir)).toBe(`${dir}/src/tokens.css`);
  });

  it('finds a file a package exports', () => {
    expect(resolveTokenFile('@acme/ui/tokens.css', dir)).toBe(`${dir}/node_modules/@acme/ui/theme/tokens.css`);
    expect(resolveTokenFile('@acme/ui/theme', dir)).toBe(`${dir}/node_modules/@acme/ui/theme/tokens.css`);
  });

  it.each(['src/none.css', './src/none.css', '/none.css', '@acme/ui/none.css', '@acme/none/tokens.css'])('finds nothing for %s', token => {
    expect(resolveTokenFile(token, dir)).toBeUndefined();
  });
});
