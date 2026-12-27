import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildClaudePluginServer } from './lib/build-claude-plugin-server.js';
import { NOTICES_FILE } from './lib/third-party-notices.js';

/**
 * The folder of the committed language server of the Claude Code plugin, from the `schematics` folder this script runs
 * from.
 */
const COMMITTED_FOLDER = '../plugins/xaendar/server';

/**
 * The files `npm run build:claude-plugin` writes there: the server and the licenses of the packages it holds.
 */
const COMMITTED_FILES = ['server.cjs', NOTICES_FILE];

/**
 * Checks that the committed language server of the Claude Code plugin is the one the current sources build: the
 * plugin is installed from the repository, so a change to `compiler`, `language-core` or `language-server` committed
 * without `npm run build:claude-plugin` would reach no user, and a release would tag a plugin not matching its
 * packages. The server and its notices are built into a temporary folder, deleted afterwards, and compared with the
 * committed ones, whose line endings a Windows checkout may have turned into `\r\n`.
 *
 * Sets the exit code to `1` when they differ.
 *
 * @returns A promise resolving once the check is done.
 */
async function checkClaudePlugin(): Promise<void> {
  const outDir = mkdtempSync(join(tmpdir(), 'xaendar-plugin-'));
  try {
    await buildClaudePluginServer(outDir);
    const different = COMMITTED_FILES.filter(file => {
      const committed = resolve(COMMITTED_FOLDER, file);
      return !existsSync(committed) || readFileSync(join(outDir, file), 'utf-8') !== readFileSync(committed, 'utf-8').replace(/\r\n/g, '\n');
    });
    if (different.length) {
      console.error(`❌ ${different.map(file => `plugins/xaendar/server/${file}`).join(' and ')} not built from the current sources: run npm run build:claude-plugin and commit the folder`);
      process.exitCode = 1;
    } else {
      console.log('✅ The language server of the Claude plugin is built from the current sources');
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

checkClaudePlugin().catch((err: Error) => {
  console.error('❌ check-claude-plugin fallito:', err.message);
  process.exit(1);
});
