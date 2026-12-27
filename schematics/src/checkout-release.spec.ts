import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories } from './testing/release-repository.ts';

afterEach(removeRepositories);

describe('checkout-release', () => {
  it('goes back to the commit the tag of the release names', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    const release = repository.commit('Release 1.6.0');
    repository.git('tag', '--annotate', '--message', 'xaendar 1.6.0', 'xaendar--v1.6.0');
    repository.write('README.md', 'Something new');
    repository.commit('Something new');

    expect(repository.run('checkout-release.ts')).toEqual({ status: 0, output: `✅ main is at the commit of the release 1.6.0, ${release}\n` });
    expect(repository.git('rev-parse', 'refs/heads/main', 'HEAD')).toBe(`${release}\n${release}`);
    expect(repository.git('symbolic-ref', 'HEAD')).toBe('refs/heads/main');
    expect(repository.git('status', '--porcelain')).toBe('');
  });

  it('goes back to the commit of a release stopped before its tag, which the next steps go on from', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    const release = repository.commit('Release 1.6.0');
    for (const subject of ['Undo the Release 1.6.0', 'Release 1.6.01', 'Release 1x6x0']) {
      repository.commit(subject);
    }

    repository.git('push', '--quiet', 'origin', 'main');
    for (const step of [['checkout-release.ts'], ['check-release.ts', '--bump=none'], ['commit-release.ts'], ['tag-release.ts']]) {
      expect(repository.run(step[0], step.slice(1))).toMatchObject({ status: 0 });
    }

    expect(repository.git('ls-remote', 'origin', 'refs/tags/xaendar--v1.6.0')).toBe(`${release}\trefs/tags/xaendar--v1.6.0`);
  });

  it('stays at the last commit when the release has none', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    const last = repository.commit('Something new');

    expect(repository.run('checkout-release.ts')).toEqual({ status: 0, output: '⏭️  No commit of a release 1.6.0: main stays where it is\n' });
    expect(repository.git('rev-parse', 'HEAD')).toBe(last);
  });
});
