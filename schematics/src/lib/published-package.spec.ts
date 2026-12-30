import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { XaendarPackageJson } from '../types/xaendar-package-json.type.js';
import { createReadme } from './published-package.js';

/**
 * Creates the `README.md` of a package of the repository.
 *
 * @param name - The folder name of the package.
 * @returns The content of the file.
 */
function readmeOf(name: string): string {
  const pkg: XaendarPackageJson = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../packages', name, 'package.json'), 'utf-8'));
  return createReadme(name, pkg);
}

describe('createReadme', () => {
  it('gives the command that installs the package, and how to add it to the ones of a project', () => {
    expect(readmeOf('common')).toContain('```bash\nnpm install @xaendar/common\n```\n\nThe packages of Xaendar work together only at the same version.');
    expect(readmeOf('eslint-plugin')).toContain('```bash\nnpm install --save-dev eslint @xaendar/eslint-plugin\n```\n\n- [Documentation]');
  });

  it('installs with a package the ones its examples import, each at the version of the ones of the project', () => {
    const readme = readmeOf('http');
    expect(readme).toContain('```bash\nnpm install @xaendar/http @xaendar/di @xaendar/reactivity @xaendar/signals\n```');
    expect(readme).toContain('`npm install @xaendar/http@<version> @xaendar/di@<version> @xaendar/reactivity@<version> @xaendar/signals@<version>`');
    expect(readmeOf('router')).toContain('```bash\nnpm install @xaendar/router @xaendar/di @xaendar/signals\n```');
  });

  it('gives no command for a package only the others install', () => {
    const readme = readmeOf('internals');
    expect(readme).toContain('there is no need to add it to a project.\n\n- [Documentation]');
    expect(readme).not.toContain('```');
  });

  it('shows how to start with a package that needs more than an import', () => {
    const readme = readmeOf('reactivity');
    expect(readme).toContain('npm install @xaendar/reactivity @xaendar/signals\n```\n\n```ts\nimport {');
    expect(readme.indexOf('loadSignals();')).toBeLessThan(readme.indexOf('signal(0)'));
    expect(readme).toContain('\n```\n\nThe packages of Xaendar work together only at the same version.');
  });
});
