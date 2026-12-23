import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { findMessageDefinitions } from './message-definitions.utils';

const root = mkdtempSync(join(tmpdir(), 'xd-message-definitions-'));
mkdirSync(join(root, 'locale'));
const source = '{\n  "a": "A",\n  "b": "B"\n}\n';
writeFileSync(join(root, 'locale', 'en.json'), source);
writeFileSync(join(root, 'locale', 'it.json'), '{\n  "b": "Bi"\n}\n');
const project: ProjectI18n = { sourceLocale: 'en', source: join(root, 'locale', 'en.json'), locales: { it: join(root, 'locale', 'it.json'), de: join(root, 'locale', 'de.json') }, missing: 'warning', mode: 'build', url: 'prefix' };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('findMessageDefinitions', () => {
  it('finds the key of an id in the source catalog and in the catalog of each language that holds it', () => {
    const origin = { start: 3, end: 9 };

    expect(findMessageDefinitions('b', project, origin)).toEqual([
      { fileName: project.source, span: { start: source.indexOf('"b"'), end: source.indexOf('"b"') + 3 }, origin },
      { fileName: project.locales['it'], span: { start: 4, end: 7 }, origin }
    ]);
    expect(findMessageDefinitions('a', project, origin)).toHaveLength(1);
  });

  it('finds none for an id no catalog holds', () => {
    expect(findMessageDefinitions('c', project, { start: 0, end: 1 })).toEqual([]);
  });
});
