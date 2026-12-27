import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * The scripts of the steps, each of which prints its name and its arguments instead of running.
 */
const STEPS = [
  'check-release', 'publish-extension', 'check-dependencies', 'release-changelog', 'check-claude-plugin', 'typecheck-specs', 'typecheck-projects',
  'update-version', 'build-projects', 'pack-projects', 'check-install', 'commit-release', 'tag-release', 'publish'
];

/**
 * Runs a release of steps doing nothing.
 *
 * @param args - The arguments of `npm run deploy`.
 * @param lockedVersion - The version the lockfile carries, the root `package.json` being at 1.6.0.
 * @param failing - The script of a step that fails.
 * @returns What the release printed and the steps it ran.
 */
function deploy(args: readonly string[], lockedVersion = '1.6.0', failing?: string): ScriptResult & { steps: string[] } {
  const print = (name: string) => `console.log(['▷ ${name}', ...process.argv.slice(2)].join(' '));${name === failing ? ' process.exit(3);' : ''}`;
  const { root, run } = createRepository({
    'package.json': '{ "version": "1.6.0" }',
    'package-lock.json': JSON.stringify({ version: lockedVersion, packages: { '': { version: lockedVersion } } }),
    'schematics/package.json': '{ "type": "module" }',
    'schematics/dist/deploy.ts': readFileSync(join(import.meta.dirname, 'deploy.ts'), 'utf-8'),
    'node_modules/vitest/vitest.mjs': print('vitest'),
    ...Object.fromEntries(STEPS.map(name => [`schematics/dist/${name}.js`, print(name)]))
  });
  const result = run(join(root, 'schematics/dist/deploy.ts'), args);
  return { ...result, steps: Array.from(result.output.matchAll(/^(?:▷ |(?=npm ))(.+)$/gm), ([, step]) => step) };
}

describe('deploy', () => {
  it.each([[[]], [['--skip-checks']], [['--bump=minor', '--bump=major']], [['--bump', 'minor']], [['--bump=next']]])('runs no step for the arguments %j', args => {
    const { status, output, steps } = deploy(args);

    expect(status).toBe(1);
    expect(output).toContain('patch, minor, major, none');
    expect(steps).toEqual([]);
  });

  it('gives the bump to the checks deciding whether that version can be released, before the first change', () => {
    const { status, steps } = deploy(['--bump=minor']);

    expect(status).toBe(0);
    expect(steps).toEqual([
      'check-release --bump=minor', 'publish-extension --check', 'publish --check', 'check-dependencies', 'release-changelog --check --bump=minor',
      'check-claude-plugin', 'typecheck-specs', 'vitest run', 'typecheck-projects',
      'update-version --bump=minor', 'release-changelog', 'npm i --ignore-scripts', 'build-projects', 'pack-projects', 'check-install',
      'commit-release', 'tag-release', 'publish', 'publish-extension'
    ]);
  });

  it('leaves out the checks of the job before it', () => {
    const { steps } = deploy(['--bump=major', '--skip-checks']);

    expect(steps.slice(0, steps.indexOf('update-version --bump=major'))).toEqual(['check-release --bump=major', 'publish-extension --check', 'publish --check', 'check-dependencies', 'release-changelog --check --bump=major']);
  });

  it('finishes a release stopped without a new version, updating the lockfile only when it lags behind', () => {
    const last = ['build-projects', 'pack-projects', 'check-install', 'commit-release', 'tag-release', 'publish', 'publish-extension'];
    const checks = ['check-release --bump=none', 'publish-extension --check', 'publish --check', 'check-dependencies', 'release-changelog --check --bump=none'];

    expect(deploy(['--bump=none', '--skip-checks']).steps).toEqual([...checks, 'release-changelog', ...last]);
    expect(deploy(['--bump=none', '--skip-checks'], '1.5.2').steps).toEqual([...checks, 'release-changelog', 'npm i --ignore-scripts', ...last]);
  });

  it.each([
    ['--bump=minor', 'build-projects', 'Build the packages', ', having pushed and published nothing'],
    ['--bump=minor', 'check-install', 'Install and try the packages packed', ', having pushed and published nothing'],
    ['--bump=minor', 'commit-release', 'Commit and push the release', ', having pushed and published nothing'],
    ['--bump=minor', 'tag-release', 'Tag the release', ', its commit made: --bump=none finishes it'],
    ['--bump=none', 'check-release', 'Check where the release starts from', ''],
    ['--bump=none', 'publish-extension', 'Check the token of the VS Code extension', '']
  ])('with %s stops when %s fails, telling whether there is a release to finish', (bump, script, label, left) => {
    const { status, output, steps } = deploy([bump], '1.6.0', script);

    expect(status).toBe(3);
    expect(output).toContain(`❌ Release stopped at "${label}" (exit code 3)${left}\n`);
    expect(steps.at(-1)).toMatch(script);
  });
});
