import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildClaudePluginServer } from './lib/build-claude-plugin-server.js';

/**
 * The committed language server of the Claude Code plugin, from the `schematics` folder this script runs from.
 */
const COMMITTED_SERVER = '../plugins/xaendar/server/server.cjs';

/**
 * Checks that the committed language server of the Claude Code plugin is the one the current sources build: the
 * plugin is installed from the repository, so a change to `compiler`, `language-core` or `language-server` committed
 * without `npm run build:claude-plugin` would reach no user, and a release would tag a plugin not matching its
 * packages. The server is built into a temporary folder, deleted afterwards, and compared with the committed one, whose
 * line endings a Windows checkout may have turned into `\r\n`.
 *
 * Sets the exit code to `1` when they differ.
 *
 * @returns A promise resolving once the check is done.
 */
async function checkClaudePlugin(): Promise<void> {
  const outDir = mkdtempSync(join(tmpdir(), 'xaendar-plugin-'));
  try {
    await buildClaudePluginServer(outDir);
    const built = readFileSync(join(outDir, 'server.cjs'), 'utf-8');
    const committed = readFileSync(resolve(COMMITTED_SERVER), 'utf-8').replace(/\r\n/g, '\n');
    if (built === committed) {
      console.log('✅ The language server of the Claude plugin is built from the current sources');
    } else {
      console.error('❌ plugins/xaendar/server/server.cjs is not built from the current sources: run npm run build:claude-plugin and commit it');
      process.exitCode = 1;
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

checkClaudePlugin().catch((err: Error) => {
  console.error('❌ check-claude-plugin fallito:', err.message);
  process.exit(1);
});
