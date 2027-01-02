import { afterEach, describe, expect, it } from 'vitest';
import type { Registry } from './testing/npm.ts';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';
import { createTarball } from './testing/tarball.ts';

afterEach(removeRepositories);

/**
 * The packages packed, each with the ones of the release it depends on: `core` as a peer.
 */
const PACKAGES = {
  common: {},
  core: { dependencies: { '@xaendar/common': '1.6.0', '@xaendar/types': '1.6.0' } },
  forms: { peerDependencies: { '@xaendar/core': '1.6.0' } },
  types: {}
};

/**
 * Publishes {@link PACKAGES}.
 *
 * @param registry - What the registry holds, and how it fails.
 * @param env - The variables of the environment.
 * @param version - The version of the packages.
 * @returns What the script printed, the commands of npm it ran and the tags of the versions published.
 */
function publish(registry: Partial<Registry> = {}, env: Record<string, string> = {}, version = '1.6.0'): ScriptResult & Pick<Registry, 'commands' | 'tags'> {
  const { read, run } = createRepository({
    'registry.json': JSON.stringify(registry),
    'output/extension.vsix': '',
    // Among its files, some before its package.json
    ...Object.fromEntries(Object.entries(PACKAGES).map(([name, dependencies]) => [`output/xaendar-${name}-${version}.tgz`, createTarball({ name: `@xaendar/${name}`, version, ...dependencies }, { LICENSE: 'MIT', 'dist/index.js': 'export {};'.repeat(100) })]))
  });
  // The tests may run in a workflow themselves
  const result = run('publish.ts', [], { PUBLISH_PAUSE: '1', ACTIONS_ID_TOKEN_REQUEST_URL: '', ...env });
  const { commands, tags } = JSON.parse(read('registry.json')) as Registry;
  return { ...result, commands, tags };
}

/**
 * The trusted publisher of a package.
 */
const PUBLISHER = { id: '1', repository: 'Kaitenjo/xaendar', file: 'release.yml', environment: 'release', permissions: ['createPackage'] };

/**
 * Checks, in the workflow of the release, that {@link PACKAGES} can be published.
 *
 * @param registry - What the registry holds, and how it fails.
 * @returns What the script printed, and the commands of npm it ran.
 */
function check(registry: Partial<Registry>): ScriptResult & { commands: string[] } {
  const { read, run } = createRepository({
    'registry.json': JSON.stringify(registry),
    'packages/language-server/package.json': '{ "name": "@xaendar/language-server", "private": true }',
    'packages/vscode-client/package.json': '{ "name": "@xaendar/vscode-client" }',
    ...Object.fromEntries(Object.keys(PACKAGES).map(name => [`packages/${name}/package.json`, JSON.stringify({ name: `@xaendar/${name}` })]))
  });
  const result = run('publish.ts', ['--check'], { PUBLISH_PAUSE: '1', GITHUB_ACTIONS: 'true', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.example.invalid' });
  return { ...result, commands: (JSON.parse(read('registry.json')) as Registry).commands };
}

/**
 * Keeps the packages a command names, in order.
 *
 * @param commands - The commands run.
 * @param command - The command.
 * @returns The names of the packages, without scope and version.
 */
function targetsOf(commands: readonly string[], command: string): string[] {
  return commands.filter(line => line.startsWith(`${command} `)).map(line => line.slice(`${command} @xaendar/`.length, -'@1.6.0'.length));
}

describe('publish', () => {
  it('publishes each package after the ones it depends on, the extension of the editor left out', () => {
    const { status, commands } = publish();

    expect(status).toBe(0);
    expect(targetsOf(commands, 'publish')).toEqual(['common', 'types', 'core', 'forms']);
  });

  it('stops when no package is packed', () => {
    const { output, status } = createRepository({}).run('publish.ts', [], { ACTIONS_ID_TOKEN_REQUEST_URL: '' });

    expect(status).toBe(1);
    expect(output).toContain('npm run pack:projects');
  });

  it('leaves out the packages already published', () => {
    const { status, commands } = publish({ accepted: { '@xaendar/common@1.6.0': 0, '@xaendar/core@1.6.0': 0 } });

    expect(status).toBe(0);
    expect(targetsOf(commands, 'publish')).toEqual(['types', 'forms']);
  });

  it('publishes again after a failure of npm that passes', () => {
    const { status, commands } = publish({ errors: { 'publish @xaendar/types@1.6.0': ['ENEEDAUTH', 'E502'] } });

    expect(status).toBe(0);
    expect(targetsOf(commands, 'publish')).toEqual(['common', 'types', 'types', 'types', 'core', 'forms']);
  });

  it('takes a package for not published only when npm says that there is none', () => {
    const { status, commands } = publish({ accepted: { '@xaendar/common@1.6.0': 0 }, errors: { 'view @xaendar/common@1.6.0': ['E503', 'ETIMEDOUT'] } });

    expect(status).toBe(0);
    expect(targetsOf(commands, 'publish')).toEqual(['types', 'core', 'forms']);
  });

  it('goes on after a package npm accepted before and does not serve yet', () => {
    const { status, output, commands } = publish({ accepted: { '@xaendar/common@1.6.0': 3 } });

    expect(status).toBe(0);
    expect(output).toContain('npm has already accepted @xaendar/common@1.6.0');
    expect(targetsOf(commands, 'publish')).toEqual(['common', 'types', 'core', 'forms']);
  });

  it('publishes a package only once npm serves the ones it depends on', () => {
    const { status, commands } = publish({ delays: { '@xaendar/common@1.6.0': 2 } });

    expect(status).toBe(0);
    // Before its publication, then until it is served
    const views = commands.flatMap((command, index) => command === 'view @xaendar/common@1.6.0' ? index : []);
    expect(views).toHaveLength(4);
    expect(commands.indexOf('publish @xaendar/core@1.6.0')).toBeGreaterThan(views[3]);
    expect(commands.indexOf('publish @xaendar/types@1.6.0')).toBeLessThan(views[1]);
  });

  it('stops when npm never serves a package it accepted, the last one too', () => {
    const { status, output, commands } = publish({ delays: { '@xaendar/forms@1.6.0': 1e9 } }, { PUBLISH_PATIENCE: '1' });

    expect(status).toBe(1);
    expect(output).toContain('does not serve them yet: @xaendar/forms@1.6.0. Once it does, --bump=none finishes the release');
    expect(targetsOf(commands, 'publish')).toEqual(['common', 'types', 'core', 'forms']);
  });

  it.each([
    ['publish', 'Failed to publish @xaendar/types@1.6.0'],
    ['view', 'npm does not tell whether @xaendar/types@1.6.0 is published']
  ])('stops when npm keeps failing at a %s, telling how to go on', (command, message) => {
    const { status, output, commands } = publish({ errors: { [`${command} @xaendar/types@1.6.0`]: ['E500', 'E500', 'E500', 'E500'] } });

    expect(status).toBe(1);
    expect(output).toContain('npm error code E500');
    expect(output).toContain(`${message}, after 3 attempts. Once npm answers, --bump=none finishes the release`);
    expect(targetsOf(commands, command).filter(name => name === 'types')).toHaveLength(3);
    expect(targetsOf(commands, 'publish')).not.toContain('core');
  });

  it('publishes a candidate under the tag next, and a release under latest', () => {
    const tagsOf = (version: string, tag: string) => Object.fromEntries(Object.keys(PACKAGES).map(name => [`@xaendar/${name}@${version}`, tag]));

    expect(publish().tags).toEqual(tagsOf('1.6.0', 'latest'));
    expect(publish({}, {}, '1.6.0-rc.9').tags).toEqual(tagsOf('1.6.0-rc.9', 'next'));
  });

  it.each<[string, Partial<Registry>]>([
    ['view', { errors: { 'view @xaendar/types@1.6.0-rc.9': ['E500', 'E500', 'E500'] } }],
    ['publish', { errors: { 'publish @xaendar/types@1.6.0-rc.9': ['E500', 'E500', 'E500'] } }],
    ['serve', { delays: { '@xaendar/types@1.6.0-rc.9': 1e9 } }]
  ])('tells how to finish a candidate npm fails to %s, whose version no release has', (_, registry) => {
    const { status, output } = publish(registry, { PUBLISH_PATIENCE: '1' }, '1.6.0-rc.9');

    expect(status).toBe(1);
    expect(output).toContain('the failed jobs of the workflow, run again, finish the candidate');
    expect(output).not.toContain('--bump=none');
  });

  it('checks, publishing nothing, that npm lets the workflow publish each package', () => {
    const publishers = { '@xaendar/common': [PUBLISHER], '@xaendar/core': [PUBLISHER], '@xaendar/forms': [PUBLISHER] };
    const refused = check({ publishers });

    expect(refused.status).toBe(1);
    expect(refused.output).toContain('does not let this workflow publish 1 package(s): @xaendar/types\n');
    expect(refused.commands).toEqual(['common', 'core', 'forms', 'types', 'types', 'types'].map(name => `publish @xaendar/${name}`));

    const allowed = check({ publishers: { ...publishers, '@xaendar/types': [PUBLISHER] }, errors: { 'publish @xaendar/core': ['E502'] } });
    expect(allowed.status).toBe(0);
    expect(allowed.commands).toHaveLength(5);
  });

  it('asks who is logged in, except in a workflow, whose token npm asks for by itself', () => {
    const login = 'whoami undefined';
    expect(publish().commands[0]).toBe(login);
    expect(publish({ errors: { [login]: ['ENEEDAUTH'] } })).toMatchObject({ status: 1, commands: [login] });
    expect(publish({}, { GITHUB_ACTIONS: 'true', ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.example.invalid' }).commands).not.toContain(login);
  });
});
