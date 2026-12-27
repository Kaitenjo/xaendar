import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { REMOVED_SIGNALS_MODULE_RE } from '../../costants/signals-module';
import { createRemovedSignalsHook } from './removed-signals';

describe('createRemovedSignalsHook()', () => {
  it('tells where the signals are, before Vite looks for the module in the package of core', async () => {
    const root = mkdtempSync(join(tmpdir(), 'xaendar-signals-'));
    writeFileSync(join(root, 'main.js'), "import { signal } from '@xaendar/core/signals';\nexport const count = signal(0);\n");
    try {
      await expect(build({
        root,
        configFile: false,
        logLevel: 'silent',
        build: { write: false, lib: { entry: join(root, 'main.js'), formats: ['es'] } },
        plugins: [{ name: 'signals', resolveId: { order: 'pre', filter: { id: REMOVED_SIGNALS_MODULE_RE }, handler: createRemovedSignalsHook() } }]
      })).rejects.toThrow(/@xaendar\/core\/signals, which .*main\.js imports, does not exist: import signal, computed, effect .* from @xaendar\/reactivity/);
    } finally {
      rmSync(root, { recursive: true });
    }
  });

  it('names the application for an import of no file', () => {
    const error = vi.fn((message: string): never => { throw new Error(message); });

    expect(() => (createRemovedSignalsHook() as (this: object, source: string, importer?: string) => void).call({ error }, '@xaendar/core/signals')).toThrow('which the application imports');
  });
});
