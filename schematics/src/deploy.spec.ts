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
 * @param env - The variables of the environment.
 * @returns What the release printed and the steps it ran.
 */
function deploy(args: readonly string[], lockedVersion = '1.6.0', failing?: string, env?: Record<string, string>): ScriptResult & { steps: string[] } {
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
  const result = run(join(root, 'schematics/src/deploy.ts'), args, env);
  return { ...result, steps: Array.from(result.output.matchAll(/^(?:▷ |(?=npm ))(.+)$/gm), ([, step]) => step) };
}

describe('deploy', () => {
  it.each([[[]], [['--job=pack']], [['--bump=minor', '--job=docs']], [['--bump=minor', '--job=pack', '--job=release']], [['--bump=minor', '--bump=major']], [['--bump', 'minor']], [['--bump=next']], [['--bump=minor', '--job=pack', '--candidate']], [['--bump=minor', '--job=pack', '--candidate=yes']], [['--bump=minor', '--job=pack', '--candidate=true', '--candidate=false']]])('runs no step for the arguments %j', args => {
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

  it('publishes a candidate with the checks of a release and no step writing on the repository', () => {
    expect(deploy(['--bump=minor', '--candidate=true', '--job=pack'])).toMatchObject({
      status: 0,
      steps: ['check-release --bump=minor', 'release-changelog --check --bump=minor', 'update-version --bump=minor --candidate', 'build-projects', 'pack-projects']
    });

    const { status, output, steps } = deploy(['--bump=minor', '--candidate=true', '--job=release'], '1.6.0', undefined, { GITHUB_RUN_ID: '42', GITHUB_REPOSITORY: 'Kaitenjo/xaendar' });
    expect(status).toBe(0);
    expect(steps).toEqual(['check-release --bump=minor', 'publish --check', 'update-version --bump=minor --candidate', 'check-packed', 'publish']);
    expect(output).toContain('npx @xaendar/cli@1.7.0 update 1.7.0\n   npm create xaendar@1.7.0 my-app\n   gh run download 42 --repo Kaitenjo/xaendar --name packages --dir candidate && code --install-extension candidate/extension.vsix\n');
    expect(output).not.toContain('gh release');
  });

  it.each(['pack', 'release'])('runs the steps of a release in the job %s without a candidate', job => {
    expect(deploy(['--bump=minor', '--candidate=false', `--job=${job}`]).steps).toEqual(deploy(['--bump=minor', `--job=${job}`]).steps);
  });

  it.each([[['--bump=none', '--candidate=true', '--job=release']], [['--bump=minor', '--candidate=true']]])('refuses a candidate for the arguments %j', args => {
    expect(deploy(args)).toMatchObject({ status: 1, steps: [], output: expect.stringContaining('A candidate is published by release.yml alone') });
  });

  it('refuses the arguments npm took for itself', () => {
    expect(deploy(['--bump=minor', '--job=pack'], undefined, undefined, { npm_config_candidate: 'true' })).toMatchObject({ status: 1, steps: [], output: expect.stringContaining('npm took --candidate') });
  });

  it('tells how to finish a candidate stopped while it is published, never with a release', () => {
    const stop = (script: string): string => deploy(['--bump=minor', '--candidate=true', '--job=release'], undefined, script).output;

    expect(stop('publish')).toContain('❌ Release stopped at "Check that npm lets the packages be published" (exit code 3)\n');
    const { root, run } = createRepository({
      'package.json': '{ "version": "1.6.0" }',
      'schematics/package.json': '{ "type": "module" }',
      'schematics/src/deploy.ts': readFileSync(join(import.meta.dirname, 'deploy.ts'), 'utf-8'),
      ...Object.fromEntries(STEPS.map(name => [`schematics/src/${name}.ts`, ''])),
      'schematics/src/publish.ts': 'process.exit(process.argv.length > 2 ? 0 : 3);'
    });
    const { output } = run(join(root, 'schematics/src/deploy.ts'), ['--bump=minor', '--candidate=true', '--job=release']);
    expect(output).toContain('"Publish the packages" (exit code 3): running the failed jobs again finishes the candidate');
    expect(output).not.toContain('--bump=none');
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
