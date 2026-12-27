import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as entry from './index';
import { i18nExtension } from './constants/i18n-extension.constant';

describe('@xaendar/i18n/compiler', () => {
  it('exports the extension by default, as the compiler loads it from the package', () => {
    expect(entry.default).toBe(i18nExtension);
    expect(entry.i18nExtension).toBe(i18nExtension);
  });

  it('exports what the tools reading the messages of the templates and of the code use', () => {
    expect(Object.keys(entry).sort()).toEqual(['I18N_EXTENSION_NAME', 'MessageSyntaxError', 'checkTranslation', 'compileCatalog', 'default', 'extractCodeMessages', 'extractMessages', 'findConflictingMessages', 'fromXliff', 'getI18nData', 'i18nExtension', 'nameMessages', 'parseMessage', 'toXliff']);
  });

  it('imports no value of typescript, which the tool running the extension gives it', () => {
    const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf-8' }).filter(file => file.endsWith('.ts') && !file.endsWith('.spec.ts'));
    const imports = /(?:^|\n)\s*(import|export)\s+(type\s+)?[^;]*?from\s+['"]typescript['"]|require\(\s*['"]typescript['"]|import\(\s*['"]typescript['"]/g;

    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      for (const [match, , type] of readFileSync(join(import.meta.dirname, file), 'utf-8').matchAll(imports)) {
        // A type is erased from the code: only its declaration mentions typescript
        expect({ file, match, type }).toEqual({ file, match, type: 'type ' });
      }
    }
  });
});
