import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories } from './testing/release-repository.ts';

afterEach(removeRepositories);

describe('update-version', () => {
  it.each([['patch', '1.5.3'], ['minor', '1.6.0'], ['major', '2.0.0'], ['minor', '1.6.0-rc.9', '--candidate']])('writes every version check-release reads, for a %s (%s)', (bump, version, ...candidate) => {
    const repository = createRepository({
      'package.json': '{ "version": "1.5.2" }',
      'packages/cli/package.json': JSON.stringify({
        version: '1.5.2',
        dependencies: { '@xaendar/internals': '1.5.2', vite: '^8.4.2' },
        devDependencies: { '@xaendar/i18n': '1.5.2', 'type-fest': '^5.10.0' },
        peerDependencies: { '@xaendar/core': '1.5.2', sass: '^1.105.2' }
      }),
      'plugins/xaendar/.claude-plugin/plugin.json': '{ "version": "1.5.2" }',
      '.claude-plugin/marketplace.json': '{ "plugins": [{ "source": { "ref": "xaendar--v1.5.2" } }] }'
    });

    expect(repository.run('update-version.ts', [`--bump=${bump}`, ...candidate], { GITHUB_RUN_NUMBER: '9' }).status).toBe(0);
    expect(JSON.parse(repository.read('packages/cli/package.json'))).toEqual({
      version,
      dependencies: { '@xaendar/internals': version, vite: '^8.4.2' },
      devDependencies: { '@xaendar/i18n': version, 'type-fest': '^5.10.0' },
      peerDependencies: { '@xaendar/core': version, sass: '^1.105.2' }
    });
    expect(repository.run('check-release.ts', ['--bump=none'])).toEqual({ status: 0, output: `✅ The release ${version} is finished from its commit, still to be made\n` });
  });

  it('writes nothing without a bump, and shows the command giving one', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.5.2" }' });

    const { status, output } = repository.run('update-version.ts');
    expect(status).toBe(1);
    expect(output).toContain('npm run update:version -- --bump=patch');
    expect(repository.read('package.json')).toBe('{ "version": "1.5.2" }');
  });

  it.each(['', '9; true'])('writes nothing for a candidate whose run has the number "%s"', number => {
    const repository = createRepository({ 'package.json': '{ "version": "1.5.2" }' });

    const { status, output } = repository.run('update-version.ts', ['--bump=minor', '--candidate'], { GITHUB_RUN_NUMBER: number });
    expect(status).toBe(1);
    expect(output).toContain('GITHUB_RUN_NUMBER');
    expect(repository.read('package.json')).toBe('{ "version": "1.5.2" }');
  });
});
