import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readProjectI18n } from '../../../../i18n/src/compiler/utils/project-i18n/project-i18n.utils';
import { validateXaendarConfig } from '../xaendar-config-validation/xaendar-config-validation.utils';
import { resolveI18nConfig } from './i18n-config.utils';

/**
 * The sections of an `i18n` field, of every kind of mistake the CLI refuses and of the right ones. `readProjectI18n` of
 * `@xaendar/i18n/compiler` (which the editor uses, and which cannot import the CLI) must read what `xd` reads, and nothing where
 * `xd` fails: this keeps the two apart copies of the rules in step.
 */
const SECTIONS: readonly unknown[] = [
  { sourceLocale: 'en' },
  { sourceLocale: 'EN', locales: { 'pt-br': 'l/pt.json', it: './locale/it.json' }, missing: 'error' },
  { sourceLocale: 'en', source: 'a/b.json', locales: { it: 'locale/it.json' }, missing: 'ignore' },
  { sourceLocale: 'en_US' },
  { sourceLocale: 'en', locales: { it: '../it.json' } },
  { sourceLocale: 'en', source: 'src/../../x.json' },
  { sourceLocale: 'en', locales: { xx_YY: 'x.json' } },
  { sourceLocale: 'en', locales: { EN: 'locale/en.json' } },
  { sourceLocale: 'en', locales: { it: 'a.json', IT: 'b.json' } },
  { sourceLocale: 'en', locales: { it: 'locale/messages.en.json' } },
  { sourceLocale: 'en', locales: { it: 'a.json', fr: './a.json' } },
  { sourceLocale: 'en', locales: { it: 'locale/it.txt' } },
  { sourceLocale: 'en', locales: { it: '/abs/it.json' } },
  { sourceLocale: 'en', locales: { pt: 'pt.json', 'pt-BR': ['br.json', './pt.json'] } },
  { sourceLocale: 'en', locales: { 'pt-BR': ['br.json', 'pt.json'], pt: ['pt.json'] } },
  { sourceLocale: 'en', locales: { 'es-MX': ['mx.json', '419.json'], 'es-AR': ['ar.json', '419.json'] } },
  { sourceLocale: 'en', locales: { pt: 'pt.json', 'pt-BR': ['pt.json', 'br.json'] } },
  { sourceLocale: 'en', locales: { it: [] } },
  { sourceLocale: 'en', locales: { it: ['a.json', 4] } },
  { sourceLocale: 'en', locales: { it: ['a.json', '../b.json'] } },
  { sourceLocale: 'en', locales: { it: ['a.json', './a.json'] } },
  { sourceLocale: 'en', locales: { it: ['a.json', 'b.json', './b.json'] } },
  { sourceLocale: 'en', locales: { it: ['a.json', 'locale/messages.en.json'] } },
  { sourceLocale: 'en', missing: 'maybe' },
  { sourceLocale: 'en', extra: true },
  { sourceLocale: 'en', mode: 'build' },
  { sourceLocale: 'en', mode: 'runtime' },
  { sourceLocale: 'en', mode: 'runtime', url: 'prefix' },
  { sourceLocale: 'en', mode: 'runtime', url: 'none' },
  { sourceLocale: 'en', mode: 'other' },
  { sourceLocale: 'en', mode: null },
  { sourceLocale: 'en', mode: 'runtime', url: 'cookie' },
  { sourceLocale: 'en', mode: 'runtime', url: null },
  { sourceLocale: 'en', mode: 'build', url: 'prefix' },
  { sourceLocale: 'en', url: 'none' },
  { sourceLocale: 'en', locales: ['it'] },
  { sourceLocale: 4 },
  { locales: {} },
  'text',
  [],
  null
];

let root: string;

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-i18n-agreement-')));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('the i18n section of xaendar.json for the CLI and for the editor', () => {
  it.each(SECTIONS.map((section, index) => [JSON.stringify(section), section, index] as const))('is read the same for %s', (_, section, index) => {
    // A folder of its own: the editor keeps what it read of a file until its time changes
    const dir = join(root, `project-${index}`);
    mkdirSync(join(dir, 'src'), { recursive: true });
    const config = { i18n: section };
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify(config));
    let cli: ReturnType<typeof resolveI18nConfig> | undefined;
    try {
      cli = resolveI18nConfig(validateXaendarConfig(JSON.parse(JSON.stringify(config)), join(dir, 'xaendar.json')).i18n!, dir);
    } catch {
      cli = undefined;
    }

    const editor = readProjectI18n(join(dir, 'src', 'app.xd.component.html'));

    expect(editor).toEqual(cli && { sourceLocale: cli.sourceLocale, source: cli.source, locales: cli.locales, missing: cli.missing, mode: cli.mode, url: cli.url });
  });
});
