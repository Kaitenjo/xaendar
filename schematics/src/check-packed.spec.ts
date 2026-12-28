import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories, type ScriptResult } from './testing/release-repository.ts';
import { createTarball } from './testing/tarball.ts';

afterEach(removeRepositories);

/**
 * Checks, in a repository of the packages `core`, `forms` and `create-xaendar`, the one without the scope, at the version
 * 1.6.0, what the release packed.
 *
 * @param packed - The versions packed, by the name of their file: the packages `forms` and `create-xaendar` always are.
 * @param extension - The name of the file of the extension.
 * @returns What the script printed.
 */
function check(packed: Record<string, string>, extension = 'extension.vsix'): ScriptResult {
  const { run } = createRepository({
    'packages/core/package.json': '{ "name": "@xaendar/core", "version": "1.6.0" }',
    'packages/create-xaendar/package.json': '{ "name": "create-xaendar", "version": "1.6.0" }',
    'packages/forms/package.json': '{ "name": "@xaendar/forms", "version": "1.6.0" }',
    'packages/language-server/package.json': '{ "name": "@xaendar/language-server", "version": "1.6.0", "private": true }',
    'packages/vscode-client/package.json': '{ "name": "@xaendar/vscode-client", "version": "1.6.0" }',
    [`output/${extension}`]: '',
    'output/create-xaendar-1.6.0.tgz': createTarball({ name: 'create-xaendar', version: '1.6.0' }),
    'output/xaendar-forms-1.6.0.tgz': createTarball({ name: '@xaendar/forms', version: '1.6.0' }),
    ...Object.fromEntries(Object.entries(packed).map(([file, version]) => [`output/${file}`, createTarball({ name: '@xaendar/core', version })]))
  });
  return run('check-packed.ts');
}

describe('check-packed', () => {
  it('lets the release go on with each package of the repository and the extension', () => {
    expect(check({ 'xaendar-core-1.6.0.tgz': '1.6.0' })).toEqual({ status: 0, output: '✅ 3 packages packed, the ones of the release\n' });
  });

  it.each<[string, Record<string, string>, string | undefined, string]>([
    ['a package is missing', {}, undefined, 'Missing: xaendar-core-1.6.0.tgz (@xaendar/core@1.6.0)\n'],
    ['the extension is missing', { 'xaendar-core-1.6.0.tgz': '1.6.0' }, 'other.vsix', 'Missing: extension.vsix\n'],
    ['a package has another version', { 'xaendar-core-1.6.0.tgz': '1.5.2' }, undefined, 'Not of the release: xaendar-core-1.6.0.tgz (@xaendar/core@1.5.2)\n'],
    ['a file has a name a shell would run', { 'xaendar-core-1.6.0.tgz': '1.6.0', '$(whoami).tgz': '1.6.0' }, undefined, 'Not of the release: $(whoami).tgz (@xaendar/core@1.6.0)\n']
  ])('stops the release when %s', (_, packed, extension, message) => {
    const { status, output } = check(packed, extension);

    expect(status).toBe(1);
    expect(output).toContain(message);
  });
});
