import { afterEach, describe, expect, it } from 'vitest';
import type { Registry } from './testing/npm.ts';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';

afterEach(removeRepositories);

/**
 * The user of a version published by the workflow.
 */
const WORKFLOW_USER = 'GitHub Actions <npm-oidc-no-reply@github.com>';

/**
 * The trusted publisher the packages must have.
 */
const PUBLISHER = { id: 'old', repository: 'Kaitenjo/xaendar', file: 'release.yml', environment: 'release', permissions: ['createPackage'] };

/**
 * Three packages: `core` ready, `forms` whose publisher never published, `router` never published.
 */
const REGISTRY: Partial<Registry> = {
  packages: { '@xaendar/core': ['owner', WORKFLOW_USER], '@xaendar/forms': ['owner'] },
  publishers: { '@xaendar/core': [PUBLISHER], '@xaendar/forms': [PUBLISHER] }
};

/**
 * Prepares npm for the packages `core`, `forms` and `router`.
 *
 * @param args - The arguments of the script.
 * @param registry - What the registry holds, and how it fails.
 * @returns What the script printed and the registry it left, without the commands reading it.
 */
function prepare(args: readonly string[], registry = REGISTRY): ScriptResult & { registry: Registry, writes: string[] } {
  const { read, run } = createRepository({
    'registry.json': JSON.stringify(registry),
    'packages/language-server/package.json': '{ "name": "@xaendar/language-server", "private": true }',
    'packages/vscode-client/package.json': '{ "name": "@xaendar/vscode-client" }',
    ...Object.fromEntries(['core', 'forms', 'router'].map(name => [`packages/${name}/package.json`, JSON.stringify({ name: `@xaendar/${name}`, version: '1.5.2' })]))
  });
  const result = run('prepare-npm.ts', args, { PREPARE_PAUSE: '1' });
  const left = JSON.parse(read('registry.json')) as Registry;
  return { ...result, registry: left, writes: (left.commands ?? []).filter(command => !/^(?:whoami|view|trust list|stage list)/.test(command)) };
}

describe('prepare-npm', () => {
  it('only tells what the packages lack without --go', () => {
    const { status, output, writes } = prepare([]);

    expect(status).toBe(0);
    expect(output).toBe('@xaendar/forms: its trusted publisher taken away, then given the trusted publisher of release.yml\n@xaendar/router: created, then given the trusted publisher of release.yml\n\n2 package(s) to prepare of 3: npm run prepare:npm -- --go does it\n');
    expect(writes).toEqual([]);
  });

  it('creates the packages missing and gives each one the publisher it lacks, leaving no version staged', () => {
    const { status, registry, writes } = prepare(['--go'], { ...REGISTRY, staged: [{ id: 'other', packageName: '@xaendar/core', version: '1.6.0' }] });

    expect(status).toBe(0);
    expect(writes).toEqual([
      'stage publish @xaendar/router',
      'trust revoke @xaendar/forms old',
      'trust github @xaendar/forms Kaitenjo/xaendar release.yml release',
      'trust github @xaendar/router Kaitenjo/xaendar release.yml release',
      'stage reject staged-@xaendar/router'
    ]);
    expect(registry.publishers).toEqual({
      '@xaendar/core': [PUBLISHER],
      '@xaendar/forms': [{ ...PUBLISHER, id: 'new-@xaendar/forms' }],
      '@xaendar/router': [{ ...PUBLISHER, id: 'new-@xaendar/router' }]
    });
    expect(registry.staged).toHaveLength(1);
  });

  it.each([
    ['another workflow', { file: 'publish.yml' }],
    ['another repository', { repository: 'someone/xaendar' }],
    ['no environment', { environment: undefined }],
    ['staging alone', { permissions: ['createStagedPackage'] }]
  ])('makes again a publisher for %s', (_, wrong) => {
    const { output } = prepare([], { ...REGISTRY, publishers: { ...REGISTRY.publishers, '@xaendar/core': [{ ...PUBLISHER, ...wrong } as typeof PUBLISHER] } });

    expect(output).toContain('@xaendar/core: its trusted publisher taken away');
  });

  it('keeps a publisher which published a candidate alone, and no other candidate', () => {
    expect(prepare([], { ...REGISTRY, candidates: { '@xaendar/forms': WORKFLOW_USER } }).output).not.toContain('@xaendar/forms');
    expect(prepare([], { ...REGISTRY, candidates: { '@xaendar/forms': 'owner' } }).output).toContain('@xaendar/forms: its trusted publisher taken away');
  });

  it('takes away the publisher of the workflow alone from a package with others', () => {
    const others = [{ ...PUBLISHER, id: 'one', file: 'publish.yml' }, { ...PUBLISHER, id: 'two', repository: 'someone/xaendar' }];
    const { output, writes, registry } = prepare(['--go'], { ...REGISTRY, publishers: { '@xaendar/core': others, '@xaendar/forms': [...others, PUBLISHER] } });

    expect(output).toContain('@xaendar/core: given the trusted publisher');
    expect(writes.filter(command => command.startsWith('trust revoke'))).toEqual(['trust revoke @xaendar/forms old']);
    expect(registry.publishers['@xaendar/core'].map(({ id }) => id)).toEqual(['one', 'two', 'new-@xaendar/core']);
    expect(prepare([], { ...REGISTRY, publishers: { ...REGISTRY.publishers, '@xaendar/core': [...others, PUBLISHER] } }).output).not.toContain('@xaendar/core');
  });

  it('makes again the publisher of the packages named', () => {
    expect(prepare(['@xaendar/core', '--go']).writes).toContain('trust revoke @xaendar/core old');
    expect(prepare(['--goo'])).toMatchObject({ status: 1, writes: [] });
  });

  it('lets npm ask the second factor in the terminal, then reads its answer', () => {
    const { status, registry } = prepare([], { ...REGISTRY, errors: { 'trust list @xaendar/core': ['EOTP'] } });

    expect(status).toBe(0);
    expect(registry.commands.filter(command => command === 'trust list @xaendar/core')).toHaveLength(3);
  });

  it.each([
    ['whoami undefined', 'You are not logged in to npm', 'ENEEDAUTH'],
    ['view @xaendar/core@>=0.0.0-0 _npmUser', 'npm does not tell the versions of @xaendar/core', 'E503'],
    ['view @xaendar/forms@next _npmUser', 'npm does not tell the candidate of @xaendar/forms', 'E503'],
    ['trust list @xaendar/core', 'npm does not tell the trusted publishers of @xaendar/core', 'E503'],
    ['stage publish @xaendar/router', 'npm stage publish --access public failed', 'E500'],
    ['stage list', 'npm does not list the staged versions', 'E500']
  ])('stops when "%s" fails', (command, message, error) => {
    const { status, output, writes } = prepare(['--go'], { ...REGISTRY, errors: { [command]: [error] } });

    expect(status).toBe(1);
    expect(output).toContain(message);
    expect(writes.length).toBe(command === 'stage list' ? 4 : command.startsWith('stage publish') ? 1 : 0);
  });
});
