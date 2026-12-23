import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from './index';
import { routerExtension } from './constants/router-extension.constant';

describe('@xaendar/router/compiler', () => {
  it('exports the extension, by default too, as the compiler loads it from the package', () => {
    expect(entry.default).toBe(routerExtension);
    expect(Object.keys(entry).sort()).toEqual(['default', 'routerExtension']);
  });

  it('names no module of typescript, not even for its types, nor loads the router', () => {
    const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf-8' }).filter(file => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.startsWith('testing'));

    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const code = readFileSync(join(import.meta.dirname, file), 'utf-8');
      expect({ file, imports: /from ['"](?:typescript|.*router\.model|.*public-api)['"]/.test(code) }).toEqual({ file, imports: false });
    }
  });
});
