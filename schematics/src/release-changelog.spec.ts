import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ReleaseRepository } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * Creates a repository whose version, 1.6.0, is still to be written into the changelog.
 *
 * @param types - The kinds of the changes to release, one change each.
 * @returns The repository.
 */
function createChanges(...types: readonly string[]): ReleaseRepository {
  const repository = createRepository({
    'package.json': '{ "version": "1.6.0" }',
    'packages/core/package.json': '{}',
    'changelog/unreleased/.gitkeep': '',
    'CHANGELOG.md': '# Changelog\n\n<!-- releases -->\n\n## 1.5.2 — 2026-07-30\n',
    'src/docs/src/pages/reference/changelog/changelog.json': '{ "releases": [{ "version": "1.5.2", "date": "2026-07-30", "changes": [] }] }'
  });
  types.forEach((type, i) => repository.write(`changelog/unreleased/core-${i}.json`, JSON.stringify({ type, packages: ['core'], en: `Change ${i} of \`$&\`.`, it: `Modifica ${i} di \`$&\`.` })));
  return repository;
}

describe('release-changelog', () => {
  it('moves the changes under the version, by kind, their texts as they are', () => {
    const repository = createChanges('fix', 'breaking');

    expect(repository.run('release-changelog.ts')).toMatchObject({ status: 0, output: '✅ 2 change(s) written into the changelog of 1.6.0\n' });
    const date = new Date().toISOString().slice(0, 10);
    const changelog = repository.read('CHANGELOG.md');
    expect(changelog).toContain(`<!-- releases -->\n\n## 1.6.0 — ${date}\n\n### Breaking changes\n\n- **@xaendar/core**: Change 1 of \`$&\`.\n\n### Fixes\n\n- **@xaendar/core**: Change 0 of \`$&\`.\n`);
    expect(changelog.endsWith('\n## 1.5.2 — 2026-07-30\n')).toBe(true);
    expect(JSON.parse(repository.read('src/docs/src/pages/reference/changelog/changelog.json')).releases[0]).toEqual({
      version: '1.6.0',
      date,
      changes: [
        { type: 'breaking', packages: ['core'], en: 'Change 1 of <code>$&amp;</code>.', it: 'Modifica 1 di <code>$&amp;</code>.' },
        { type: 'fix', packages: ['core'], en: 'Change 0 of <code>$&amp;</code>.', it: 'Modifica 0 di <code>$&amp;</code>.' }
      ]
    });
    expect(repository.run('release-changelog.ts')).toMatchObject({ status: 0, output: '✅ No change to write into the changelog\n' });
  });

  it('names each package as its users know it', () => {
    const repository = createChanges();
    const names = { 'claude-plugin': 'Claude Code plugin', core: '@xaendar/core', 'create-xaendar': 'create-xaendar', 'vscode-client': 'VS Code extension' };
    Object.keys(names).forEach(target => {
      repository.write(`packages/${target}/package.json`, '{}');
      repository.write(`changelog/unreleased/${target}.json`, JSON.stringify({ type: 'fix', packages: [target], en: `Change of ${target}.`, it: `Modifica di ${target}.` }));
    });

    expect(repository.run('release-changelog.ts')).toMatchObject({ status: 0 });
    Object.entries(names).forEach(([target, name]) => expect(repository.read('CHANGELOG.md')).toContain(`- **${name}**: Change of ${target}.\n`));
  });

  it('refuses a patch holding more than fixes, before it changes anything', () => {
    const repository = createChanges('fix', 'feature', 'breaking', 'feature');

    const { status, output } = repository.run('release-changelog.ts', ['--check', '--bump=patch']);
    expect(status).toBe(1);
    expect(output).toContain('1 breaking change(s) and 2 feature(s): release a minor or a major');
  });

  it.each([
    ['patch', ['fix']],
    ['minor', ['fix', 'feature', 'breaking']],
    ['major', ['fix', 'feature', 'breaking']],
    ['none', ['fix', 'feature', 'breaking']]
  ])('accepts for a %s the changes %j', (bump, types) => {
    expect(createChanges(...types).run('release-changelog.ts', ['--check', `--bump=${bump}`])).toMatchObject({ status: 0 });
  });

  it('checks the changes of a branch, which no version holds yet', () => {
    expect(createChanges('fix', 'breaking').run('release-changelog.ts', ['--check'])).toMatchObject({ status: 0, output: '✅ 2 change(s) to release, each fragment well formed\n' });

    const { status, output } = createChanges('fixes').run('release-changelog.ts', ['--check']);
    expect(status).toBe(1);
    expect(output).toContain('changelog/unreleased/core-0.json: "type" is one of breaking, feature, fix');
  });

  it.each([
    ['a backtick alone', 'Write `@for.'],
    ['a code between two backticks', 'Write `` msg`Hello` ``.'],
    ['an escaped backtick', 'Write `\\`Hello\\``.'],
    ['two lines', 'Write\n`@for`.']
  ])('refuses a text the page of the site would show broken: %s', (_, text) => {
    const repository = createChanges('fix');
    repository.write('changelog/unreleased/core-0.json', JSON.stringify({ type: 'fix', packages: ['core'], en: text, it: 'Scrivi `@for`.' }));

    const { status, output } = repository.run('release-changelog.ts', ['--check']);
    expect(status).toBe(1);
    expect(output).toContain('changelog/unreleased/core-0.json: "en" is a text on one line, its code between single backticks');
  });
});
