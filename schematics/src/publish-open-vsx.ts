import { existsSync, readFileSync } from 'node:fs';
import { EXTENSION_FILE } from './lib/packed-packages.ts';

/**
 * The registry Cursor, Windsurf, VSCodium and the other editors built on VS Code read, the Marketplace being for the
 * products of Microsoft alone. `OVSX_REGISTRY_URL`, the variable its own command line reads, names another one.
 */
const REGISTRY = process.env['OVSX_REGISTRY_URL'] || 'https://open-vsx.org';

/**
 * How long the registry has to answer once it is given the extension, in milliseconds.
 */
const TIMEOUT = 300_000;

/**
 * What the registry answers a publication with.
 */
type PublishResult = {
  /**
   * Why it published nothing.
   */
  error?: string;

  /**
   * What it published with a reservation.
   */
  warning?: string;

  /**
   * The version published.
   */
  version?: string;
};

/**
 * Gives a file to the registry, as `ovsx publish` does: that command would bring some fifty packages to where the token
 * is, for this request. The token goes in the header and in the address: a registry before 1.3 reads it there alone.
 *
 * @param file - The path of the extension packed.
 * @param token - The access token of the publisher.
 * @returns What the registry answered, with the status in `error` when it is not JSON.
 */
async function publishFile(file: string, token: string): Promise<PublishResult> {
  const response = await fetch(new URL(`/api/-/publish?${new URLSearchParams({ token })}`, REGISTRY), {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
    body: readFileSync(file),
    signal: AbortSignal.timeout(TIMEOUT)
  });
  const status = `${response.status} ${response.statusText}`;
  const result = await response.json().catch(() => ({ error: status })) as PublishResult;
  return response.ok || result.error ? result : { error: status };
}

/**
 * Publishes the VS Code extension `pack-projects` packed on Open VSX, the same file the Marketplace gets, with the access
 * token in `OVSX_PAT`. Without one it publishes nothing and the release goes on: the owner sets it once the namespace
 * `xaendar` exists there (see `release.yml`).
 *
 * A version already there is skipped, so a release stopped at a later step can run again.
 *
 * Exits the process with code `1` if the extension is not packed or the publication fails.
 */
async function publishOpenVsx(): Promise<void> {
  const token = process.env['OVSX_PAT'];
  if (!token) {
    console.log('⚠️ OVSX_PAT is not set: the VS Code extension is not published on Open VSX');
    return;
  }

  if (!existsSync(EXTENSION_FILE)) {
    console.error('❌ Extension not packed. Please run:');
    console.error('   npm run build:projects');
    console.error('   npm run pack:projects');
    process.exit(1);
  }

  console.log('🚀 Publishing the VS Code extension on Open VSX...');
  const { error, warning, version } = await publishFile(EXTENSION_FILE, token);
  if (error?.includes('is already published')) {
    console.log(`✅ ${error}`);
    return;
  }

  if (error) {
    console.error('❌ Failed to publish the VS Code extension on Open VSX:', error);
    process.exit(1);
  }

  console.log(`✅ VS Code extension ${version} published on Open VSX${warning ? `: ${warning}` : ''}`);
}

publishOpenVsx().catch((error: Error) => {
  // `fetch` says only that it failed: why it did is in the cause
  console.error('❌ Failed to publish the VS Code extension on Open VSX:', (error.cause as Error | undefined)?.message || error.message);
  process.exit(1);
});
