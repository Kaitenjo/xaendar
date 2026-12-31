import { readFileSync } from 'node:fs';
import { buildExtensionProject } from './lib/build-extension.js';
import { XaendarPackageJson } from './types/xaendar-package-json.type.js';

/**
 * Builds the `vscode-client` extension in watch mode.
 */
async function runBuildExtension(): Promise<void> {
  const projectName = 'vscode-client';
  const projectPath = '../packages/vscode-client';
  const pkg: XaendarPackageJson = JSON.parse(readFileSync('../packages/vscode-client/package.json', { encoding: 'utf-8' }));

  await buildExtensionProject({
    projectName,
    projectPath,
    pkg,
    tsconfigPath: '../tsconfig.json',
    watch: true,
    extensionWatchPatterns: ['../packages/vscode-client/**/*.ts'],
    // The server bundles the packages it depends on, so a change in any of them must rebuild it
    serverWatchPatterns: [
      '../packages/language-server/**/*.ts',
      '../packages/language-core/**/*.ts',
      '../packages/design-tokens/**/*.ts',
      '../packages/compiler/**/*.ts',
      '../packages/common/**/*.ts',
      '../packages/internals/**/*.ts',
      '../packages/types/**/*.ts'
    ],
  });
}

runBuildExtension().catch((err: Error) => {
  console.error('❌ build-extension fallito:', err.message);
  process.exit(1);
});
