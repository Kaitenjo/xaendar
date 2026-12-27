import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ReleaseRepository } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * Lists the files holding the version, as `update-version` writes them.
 *
 * @param version - The version.
 * @returns The content of the files by their path.
 */
function versionFiles(version: string): Record<string, string> {
  return {
    'package.json': JSON.stringify({ version }),
    'packages/core/package.json': JSON.stringify({ version, dependencies: { '@xaendar/common': version }, devDependencies: { '@xaendar/i18n': version } }),
    'plugins/xaendar/.claude-plugin/plugin.json': JSON.stringify({ version }),
    '.claude-plugin/marketplace.json': JSON.stringify({ plugins: [{ source: { ref: `xaendar--v${version}` } }] })
  };
}

/**
 * Creates a repository whose files hold a version.
 *
 * @param version - The version.
 * @returns The repository.
 */
function createRelease(version = '1.5.2'): ReleaseRepository {
  return createRepository(versionFiles(version));
}

/**
 * Writes the files of the release 1.6.0 and, unless it stops before, its commit, pushed to `origin`.
 *
 * @param repository - The repository.
 * @param tagged - Whether the tag of the release is made and pushed too.
 */
function release(repository: ReleaseRepository, tagged: boolean): void {
  const files = versionFiles('1.6.0');
  for (const path in files) {
    repository.write(path, files[path]);
  }

  repository.commit('Release 1.6.0');
  if (tagged) {
    repository.git('tag', '--annotate', '--message', 'xaendar 1.6.0', 'xaendar--v1.6.0');
  }

  repository.git('push', '--quiet', '--follow-tags', 'origin', 'main');
}

describe('check-release', () => {
  it.each(['minor', 'none'])('starts from main alone, for %s', bump => {
    const repository = createRelease();
    repository.git('switch', '--quiet', '--create', 'a-feature');

    const { status, output } = repository.run('check-release.ts', [`--bump=${bump}`]);
    expect(status).toBe(1);
    expect(output).toContain('the branch is a-feature');
  });

  describe('of a new version', () => {
    it('accepts the last commit of main', () => {
      expect(createRelease().run('check-release.ts', ['--bump=minor']).status).toBe(0);
    });

    it.each([['changed', 'package.json'], ['new', 'packages/core/src/new.ts']])('refuses a %s file', (_, path) => {
      const repository = createRelease();
      repository.write(path, '{ "version": "1.5.3" }');

      const { status, output } = repository.run('check-release.ts', ['--bump=minor']);
      expect(status).toBe(1);
      expect(output).toContain(`commit, stash or remove ${path}`);
    });

    it.each([[true], [false]])('refuses the commit of a release, whose tag is made or not: %s', tagged => {
      const repository = createRelease();
      release(repository, tagged);

      const { status, output } = repository.run('check-release.ts', ['--bump=minor']);
      expect(status).toBe(1);
      expect(output).toContain('HEAD is the commit of the release 1.6.0');
      expect(output).toContain('--bump=none');
      expect(repository.run('check-release.ts', ['--bump=none']).status).toBe(0);
    });

    it.each([[true], [false]])('accepts a commit made after a release, whose tag is made or not: %s', tagged => {
      const repository = createRelease();
      release(repository, tagged);
      repository.commit('Something new');
      repository.git('push', '--quiet', 'origin', 'main');

      expect(repository.run('check-release.ts', ['--bump=minor']).status).toBe(0);
    });

    it('refuses a commit that main has left behind on origin, even when the clone does not know', () => {
      const repository = createRelease();
      const started = repository.git('rev-parse', 'HEAD');
      release(repository, true);
      // As the checkout of a run of GitHub started again leaves the clone
      repository.git('reset', '--quiet', '--hard', started);
      repository.git('update-ref', 'refs/remotes/origin/main', started);

      const { status, output } = repository.run('check-release.ts', ['--bump=minor']);
      expect(status).toBe(1);
      expect(output).toContain(`HEAD at ${started}`);
      expect(output).toContain('with none if a release stopped halfway');
    });

    it('refuses a commit that is not on origin', () => {
      const repository = createRelease();
      repository.commit('Something new');

      const { status, output } = repository.run('check-release.ts', ['--bump=minor']);
      expect(status).toBe(1);
      expect(output).toContain('push the commits it lacks');
    });
  });

  describe('of a release stopped halfway', () => {
    it('accepts its commit, its tag being only on origin', () => {
      const repository = createRelease();
      release(repository, true);
      repository.git('tag', '--delete', 'xaendar--v1.6.0');

      expect(repository.run('check-release.ts', ['--bump=none'])).toEqual({ status: 0, output: '✅ The release 1.6.0 is finished from its commit\n' });
    });

    it('accepts its files not committed yet, once every version is written', () => {
      const repository = createRelease();
      const files = versionFiles('1.6.0');
      repository.write('package.json', files['package.json']);
      expect(repository.run('check-release.ts', ['--bump=none']).output).toContain('still packages/core/package.json: 1.5.2, packages/core/package.json: @xaendar/common@1.5.2, packages/core/package.json: @xaendar/i18n@1.5.2, plugins/xaendar/.claude-plugin/plugin.json: 1.5.2, .claude-plugin/marketplace.json: xaendar--v1.5.2');

      for (const path in files) {
        repository.write(path, files[path]);
      }

      expect(repository.run('check-release.ts', ['--bump=none'])).toEqual({ status: 0, output: '✅ The release 1.6.0 is finished from its commit, still to be made\n' });
      repository.write('README.md', 'Something else');
      expect(repository.run('check-release.ts', ['--bump=none']).output).toContain('changes files no release changes (README.md)');
    });

    it('refuses its commit with files changed since', () => {
      const repository = createRelease();
      release(repository, true);
      repository.write('package.json', '{ "version": "1.6.0", "private": true }');

      const { status, output } = repository.run('check-release.ts', ['--bump=none']);
      expect(status).toBe(1);
      expect(output).toContain('commit, stash or remove package.json');
    });

    it('refuses a commit that is of no release', () => {
      const { status, output } = createRelease().run('check-release.ts', ['--bump=none']);
      expect(status).toBe(1);
      expect(output).toContain('the working tree holds no release stopped before its commit');
    });
  });
});
