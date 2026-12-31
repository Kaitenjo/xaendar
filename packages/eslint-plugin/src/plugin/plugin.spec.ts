import { Linter } from 'eslint';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import defaultExport, { plugin } from '../public-api';

describe('plugin', () => {
  it('has every rule, each turned on by the recommended configuration', () => {
    const names = readdirSync(join(import.meta.dirname, '../rules')).sort();
    expect(defaultExport).toBe(plugin);
    expect(Object.keys(plugin.rules!)).toEqual(names);
    expect(plugin.configs.recommended.rules).toEqual(Object.fromEntries(names.map(name => [`@xaendar/${name}`, 'error'])));
  });

  it('has the version of the package, which ESLint puts in the key of its cache', () => {
    const { name, version } = JSON.parse(readFileSync(join(import.meta.dirname, '../../package.json'), 'utf-8'));
    expect(plugin.meta).toMatchObject({ name, version });
  });

  it('documents each rule in the guide', () => {
    Object.entries(plugin.rules!).forEach(([name, { meta }]) => expect(meta?.docs?.url).toBe(`https://xaendar.eu/en/tools/eslint#${name}`));
  });

  it('gives a configuration ESLint accepts, reading the types of a file with the tsconfig.json nearest to it', () => {
    // A project of its own: the one of this file is the whole repository, whose types take gigabytes
    const project = mkdtempSync(join(tmpdir(), 'eslint-plugin-'));
    const file = join(project, 'greeting.ts');
    const code = 'const text = `${1}`;';
    writeFileSync(join(project, 'tsconfig.json'), '{ "compilerOptions": { "types": [] }, "files": ["greeting.ts"] }');
    writeFileSync(file, code);
    try {
      expect(new Linter({ cwd: project }).verify(code, [plugin.configs.recommended], file)).toEqual([]);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
