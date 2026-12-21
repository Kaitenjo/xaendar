import { resolve } from 'node:path';
import { buildClaudePluginServer } from './lib/build-claude-plugin-server.js';

/**
 * Bundles `@xaendar/language-server` into the Claude Code plugin under `plugins/xaendar/server` (see
 * {@link buildClaudePluginServer}).
 */
buildClaudePluginServer(resolve('../plugins/xaendar/server')).catch((err: Error) => {
  console.error('❌ build-claude-plugin fallito:', err.message);
  process.exit(1);
});
