import { Linter } from 'eslint';
import { readdirSync, readFileSync } from 'node:fs';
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

  it('gives a configuration ESLint accepts, reading the types of a file', () => {
    const messages = new Linter({ cwd: import.meta.dirname }).verify('const text = `${1}`;', [plugin.configs.recommended], join(import.meta.dirname, 'plugin.ts'));
    expect(messages).toEqual([]);
  }, 60_000);
});
