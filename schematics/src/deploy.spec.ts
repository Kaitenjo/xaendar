import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * The scripts of the steps, each of which prints its name and its arguments instead of running.
 */
const STEPS = [
  'check-release', 'publish-extension', 'publish-open-vsx', 'check-dependencies', 'release-changelog', 'check-claude-plugin', 'typecheck-specs', 'typecheck-projects',
  'update-version', 'build-projects', 'pack-projects', 'check-install', 'check-packed', 'commit-release', 'tag-release', 'publish'
];

/**
 * Runs a release of steps doing nothing, but the one updating the version, which writes 1.7.0.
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
    'schematics/src/deploy.ts': readFileSync(join(import.meta.dirname, 'deploy.ts'), 'utf-8'),
    'node_modules/vitest/vitest.mjs': print('vitest'),
    ...Object.fromEntries(STEPS.map(name => [`schematics/src/${name}.ts`, print(name)])),
    'schematics/src/update-version.ts': `import { writeFileSync } from 'node:fs'; writeFileSync('../package.json', '{ "version": "1.7.0" }'); ${print('update-version')}`
  });
  const result = run(join(root, 'schematics/src/deploy.ts'), args);
  return { ...result, steps: Array.from(result.output.matchAll(/^(?:▷ |(?=npm ))(.+)$/gm), ([, step]) => step) };
}

describe('deploy', () => {
  it.each([[[]], [['--job=pack']], [['--bump=minor', '--job=docs']], [['--bump=minor', '--job=pack', '--job=release']], [['--bump=minor', '--bump=major']], [['--bump', 'minor']], [['--bump=next']]])('runs no step for the arguments %j', args => {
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
      'update-version --bump=minor', 'release-changelog', 'npm i --package-lock-only --ignore-scripts', 'build-projects', 'pack-projects', 'check-install',
      'commit-release', 'tag-release', 'publish', 'publish-extension', 'publish-open-vsx'
    ]);
  });

  it('divides the release between the job building the packages and the one publishing them', () => {
    expect(deploy(['--bump=major', '--job=pack'])).toMatchObject({
      status: 0,
      steps: ['check-release --bump=major', 'release-changelog --check --bump=major', 'update-version --bump=major', 'release-changelog', 'build-projects', 'pack-projects']
    });
    expect(deploy(['--bump=major', '--job=release'])).toMatchObject({
      status: 0,
      steps: [
        'check-release --bump=major', 'publish --check', 'update-version --bump=major', 'release-changelog', 'npm i --package-lock-only --ignore-scripts',
        'check-packed', 'commit-release', 'tag-release', 'publish'
      ]
    });
  });

  it('ends with the command creating the page on GitHub of the version it released', () => {
    const command = (version: string) => `gh release create xaendar--v${version} --verify-tag --title ${version} --notes https://xaendar.eu/en/reference/changelog\n`;

    expect(deploy(['--bump=minor', '--job=release']).output).toContain(command('1.7.0'));
    expect(deploy(['--bump=none']).output).toContain(command('1.6.0'));
    expect(deploy(['--bump=minor', '--job=pack']).output).not.toContain('gh release');
  });

  it('finishes a release stopped without a new version, updating the lockfile only when it lags behind', () => {
    const last = ['check-packed', 'commit-release', 'tag-release', 'publish'];
    const first = ['check-release --bump=none', 'publish --check', 'release-changelog'];

    expect(deploy(['--bump=none', '--job=release']).steps).toEqual([...first, ...last]);
    expect(deploy(['--bump=none', '--job=release'], '1.5.2').steps).toEqual([...first, 'npm i --package-lock-only --ignore-scripts', ...last]);
    expect(deploy(['--bump=none', '--job=pack']).steps).toEqual(['check-release --bump=none', 'release-changelog --check --bump=none', 'release-changelog', 'build-projects', 'pack-projects']);
  });

  it.each([
    ['--job=pack', 'build-projects', 'Build the packages', ', having pushed and published nothing'],
    ['--bump=minor', 'build-projects', 'Build the packages', ', having pushed and published nothing'],
    ['--bump=minor', 'check-install', 'Install and try the packages packed', ', having pushed and published nothing'],
    ['--bump=minor', 'commit-release', 'Commit and push the release', ', having pushed and published nothing'],
    ['--bump=minor', 'tag-release', 'Tag the release', ', its commit made: --bump=none finishes it'],
    ['--bump=none', 'check-release', 'Check where the release starts from', ''],
    ['--bump=none', 'publish-extension', 'Check the token of the VS Code extension', '']
  ])('with %s stops when %s fails, telling whether there is a release to finish', (argument, script, label, left) => {
    const { status, output, steps } = deploy(argument === '--job=pack' ? ['--bump=minor', argument] : [argument], '1.6.0', script);

    expect(status).toBe(3);
    expect(output).toContain(`❌ Release stopped at "${label}" (exit code 3)${left}\n`);
    expect(steps.at(-1)).toMatch(script);
  });
});
