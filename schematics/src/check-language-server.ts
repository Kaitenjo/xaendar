import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { tryLanguageServer, writeServerProject } from './lib/try-language-server.ts';

/**
 * The language server the build puts in the VS Code extension, from the `schematics` folder this script runs from. The
 * one of the Claude plugin is built from the same sources, for the same versions of Node.
 */
const SERVER = '../dist/@xaendar/vscode-client/server/server.cjs';

/**
 * Tries the language server of the VS Code extension on the Node running this script. The editor starts it on its own
 * Node, which is older than the one the repository is developed on, and only a run finds a method missing there: the
 * bundle holds packages whose code TypeScript does not check against that version.
 *
 * Exits the process with code `1` when the server does not work.
 */
async function checkLanguageServer(): Promise<void> {
  if (!existsSync(SERVER)) {
    console.error('❌ The language server is not built. Please run: npm run build:projects');
    process.exit(1);
  }

  const project = mkdtempSync(join(tmpdir(), 'xaendar-server-'));
  writeServerProject(project);
  const problems = await tryLanguageServer(project, [resolve(SERVER), '--stdio']).catch((error: Error) => [error.message]);
  rmSync(project, { recursive: true, force: true });
  if (problems.length) {
    console.error(`❌ The language server does not work on Node ${process.versions.node}:\n   ${problems.join('\n   ')}`);
    process.exit(1);
  }

  console.log(`✅ The language server works on Node ${process.versions.node}`);
}

checkLanguageServer();
