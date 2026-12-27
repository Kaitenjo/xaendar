import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ReleaseRepository } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * Reads the subjects of the last two commits `origin` has on `main`.
 *
 * @param repository - The repository.
 * @returns The subjects, the last commit first.
 */
function readOrigin(repository: ReleaseRepository): string[] {
  repository.git('fetch', '--quiet', 'origin');
  return repository.git('log', '-2', '--format=%s', 'origin/main').split('\n');
}

describe('commit-release', () => {
  it('commits the tracked files changed, not the new ones, and pushes them', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.5.2" }' });
    repository.write('package.json', '{ "version": "1.6.0" }');
    repository.write('output/xaendar-core-1.6.0.tgz', '');

    expect(repository.run('commit-release.ts').status).toBe(0);
    expect(readOrigin(repository)).toEqual(['Release 1.6.0', 'The work so far']);
    expect(repository.git('show', '--format=', '--name-only', 'origin/main')).toBe('package.json');
  });

  it('pushes the commit of a release whose push failed', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    repository.commit('Release 1.6.0');

    expect(repository.run('commit-release.ts').status).toBe(0);
    expect(readOrigin(repository)).toEqual(['Release 1.6.0', 'The work so far']);
  });

  it('leaves origin as it is when main went on from the commit of the release', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    const release = repository.commit('Release 1.6.0');
    repository.commit('Something new');
    repository.git('push', '--quiet', 'origin', 'main');
    repository.git('reset', '--quiet', '--hard', release);

    expect(repository.run('commit-release.ts')).toEqual({ status: 0, output: '⏭️  Release 1.6.0 is already on origin\n' });
    expect(readOrigin(repository)).toEqual(['Something new', 'Release 1.6.0']);
  });

  it('stops when the push is rejected', () => {
    const repository = createRepository({ 'package.json': '{ "version": "1.6.0" }' });
    const before = repository.git('rev-parse', 'HEAD');
    repository.commit('Something new');
    repository.git('push', '--quiet', 'origin', 'main');
    repository.git('reset', '--quiet', '--hard', before);
    repository.commit('Release 1.6.0');

    expect(repository.run('commit-release.ts').status).toBe(1);
    expect(readOrigin(repository)).toEqual(['Something new', 'The work so far']);
  });
});
