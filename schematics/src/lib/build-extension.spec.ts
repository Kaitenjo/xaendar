import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildExtensionProject } from './build-extension.ts';
import { NOTICES_FILE } from './third-party-notices.ts';

/**
 * The folder of the repository holding the extension, removed after each test.
 */
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-extension-'));
  vi.spyOn(console, 'log').mockReturnValue();
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

/**
 * Writes a file of the repository.
 *
 * @param path - Its path, from the root.
 * @param content - Its content.
 */
function write(path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/**
 * Writes a package the extension bundles, whose module exports `greet`.
 *
 * @param name - Its name.
 */
function writePackage(name: string): void {
  write(`node_modules/${name}/package.json`, JSON.stringify({ name, version: '1.0.0', license: 'MIT', type: 'module', main: 'index.js' }));
  write(`node_modules/${name}/LICENSE`, `Copyright (c) ${name}`);
  write(`node_modules/${name}/index.js`, `export function greet(personName) {\n  return '${name} ' + personName;\n}\n`);
}

describe('buildExtensionProject', () => {
  it('minifies the client and the server, and puts beside them the changelog and the licenses of the packages of both', async () => {
    writePackage('of-client');
    writePackage('of-server');
    write('packages/vscode-client/src/extension.ts', 'import { greet } from \'of-client\';\nconsole.info(greet(process.argv[2]));\n');
    write('packages/vscode-client/syntaxes/template.json', '{}');
    write('packages/vscode-client/language-configuration.json', '{}');
    write('packages/vscode-client/THIRD-PARTY-NOTICES.txt', 'language-configuration.json (MIT)\n\nCopyright (c) Editor\n');
    write('packages/language-server/src/lib/server/server.ts', 'import { greet } from \'of-server\';\nconsole.info(greet(process.argv[2]));\n');
    write('CHANGELOG.md', '# Changelog\n\n## 1.6.0\n\n### Fixes\n\n- **@xaendar/router**: A route.\n- **VS Code extension**: A color.\n');
    write('tsconfig.json', '{}');

    await buildExtensionProject({
      projectName: 'vscode-client',
      projectPath: join(root, 'packages/vscode-client'),
      pkg: { name: '@xaendar/vscode-client', version: '1.6.0', engines: { vscode: '^99.0.0' }, xaendar: { target: 'extension', entry: 'src/extension.ts' } },
      tsconfigPath: join(root, 'tsconfig.json')
    });

    const outDir = join(root, 'dist/@xaendar/vscode-client');
    for (const [file, name] of [['dist/vscode-client.cjs', 'of-client'], ['server/server.cjs', 'of-server']]) {
      const code = readFileSync(join(outDir, file), 'utf-8');
      expect(code).toContain(`${name} `);
      expect(code).not.toContain('personName');
      expect(existsSync(join(outDir, `${file}.map`))).toBe(true);
    }

    expect(existsSync(join(outDir, 'language-configuration.json'))).toBe(true);

    const changelog = readFileSync(join(outDir, 'CHANGELOG.md'), 'utf-8');
    expect(changelog).toContain('- **VS Code extension**: A color.');
    expect(changelog).not.toContain('A route.');

    const notices = readFileSync(join(outDir, NOTICES_FILE), 'utf-8');
    expect(notices).toContain('of-client 1.0.0 (MIT)\n\nCopyright (c) of-client');
    expect(notices).toContain('language-configuration.json (MIT)\n\nCopyright (c) Editor');
    expect(notices).toContain('of-server 1.0.0 (MIT)\n\nCopyright (c) of-server');
  });
});
