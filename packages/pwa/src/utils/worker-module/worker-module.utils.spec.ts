import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { findWorkerModule } from './worker-module.utils';

it('finds the module published next to the plugin, or the source in the repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'xaendar-pwa-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  writeFileSync(join(dir, 'worker.js'), '');
  expect(findWorkerModule(dir)).toBe(join(dir, 'worker.js'));
  expect(findWorkerModule()).toBe(join(import.meta.dirname, '../../worker/index.ts'));
});
