import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHANGE_TYPES, RELEASES } from './changelog.data';

/**
 * What a change may list besides the folders of `packages/`.
 */
const OTHER_TARGETS = ['claude-plugin'];

describe('changelog', () => {
  it('lists each version once, the latest first, each release with its day and its changes by kind', () => {
    const versions = RELEASES.map(release => release.version);
    expect(new Set(versions).size).toBe(versions.length);
    const ordered = [...versions].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    expect(versions).toEqual(ordered);
    for (const release of RELEASES) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const kinds = release.changes.map(change => CHANGE_TYPES.indexOf(change.type));
      expect(kinds.every(kind => kind >= 0)).toBe(true);
      expect(kinds).toEqual([...kinds].sort((a, b) => a - b));
    }
  });

  it('names a package of the repository for each change and tells it in every language', () => {
    const targets = readdirSync(resolve(import.meta.dirname, '../../../../../../packages')).concat(OTHER_TARGETS);
    for (const change of RELEASES.flatMap(release => release.changes)) {
      expect(change.packages.length).toBeGreaterThan(0);
      expect(change.packages.every(target => targets.includes(target))).toBe(true);
      expect(change.en.trim()).not.toBe('');
      expect(change.it.trim()).not.toBe('');
    }
  });
});
