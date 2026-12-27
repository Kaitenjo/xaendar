import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Root of the repository.
 */
const ROOT = resolve(import.meta.dirname, '../..');

/**
 * Folder of the workflows.
 */
const WORKFLOWS = join(ROOT, '.github/workflows');

/**
 * The lockfiles left as they are: the ones of the applications the site compares and shows.
 */
const LEFT_OUT = /^src\/docs\/(?:comparison|demos)\//;

describe('dependabot.yml', () => {
  it('updates every lockfile of the repository, but the ones of the applications the site shows', () => {
    const lockfiles = execFileSync('git', ['ls-files', '*package-lock.json'], { cwd: ROOT, encoding: 'utf-8' }).trim().split('\n');
    const folders = lockfiles.filter(path => !LEFT_OUT.test(path)).map(path => `/${path.slice(0, -'/package-lock.json'.length)}`);
    const updated = Array.from(readFileSync(join(ROOT, '.github/dependabot.yml'), 'utf-8').matchAll(/^ {6}- (\/.*)$/gm), ([, folder]) => folder);

    expect(updated.toSorted()).toEqual(folders.toSorted());
  });

  it('finds every action of the workflows pinned by commit, with its version beside it', () => {
    const actions = readdirSync(WORKFLOWS).flatMap(name => Array.from(readFileSync(join(WORKFLOWS, name), 'utf-8').matchAll(/uses: (?!\.\/)(.+)$/gm), ([, action]) => action));

    expect(actions.length).toBeGreaterThan(0);
    expect(actions.filter(action => !/^[\w./-]+@[\da-f]{40} # v\d+\.\d+\.\d+$/.test(action))).toEqual([]);
  });
});
