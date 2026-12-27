import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXTENSION_FILE, OUTPUT_DIR } from './lib/packed-packages.ts';
import { isPublished } from './lib/published-projects.ts';

/**
 * The folder of the projects built. This script runs from the `schematics` directory.
 */
const DIST_FOLDER = '../dist/@xaendar';

/**
 * The command line of `vsce`, the version the lockfile of the repository pins (installed without install scripts),
 * never the latest one `npx` would fetch.
 */
const VSCE = '../node_modules/@vscode/vsce/vsce';

/**
 * Packs every project built into `../output`, a folder created anew, as it will be published: a package into the
 * tarball of `npm pack`, the VS Code extension into {@link EXTENSION_FILE}. What a release publishes are these files,
 * once `check-install` has tried them, and never the folders again.
 *
 * The commands run one after the other through the shell of the system, on Windows as on Linux. A project failing to
 * pack fails the script (exit code `1`) after the others are packed.
 */
function packAll(): void {
  rmSync(OUTPUT_DIR, { recursive: true, force: true });
  mkdirSync(OUTPUT_DIR);
  const output = JSON.stringify(resolve(OUTPUT_DIR));
  const extension = `node ${JSON.stringify(resolve(VSCE))} package --no-dependencies --out ${JSON.stringify(resolve(EXTENSION_FILE))}`;

  for (const project of readdirSync(DIST_FOLDER)) {
    console.log(`\n▶ Pack: ${project}`);
    try {
      execSync(isPublished(project) ? `npm pack --pack-destination ${output}` : extension, { cwd: resolve(DIST_FOLDER, project), stdio: 'inherit' });
      console.log(`✅ ${project} packed`);
    } catch (error) {
      console.error(`❌ Failed to pack ${project}:`, (error as Error).message);
      process.exitCode = 1;
    }
  }
}

packAll();
