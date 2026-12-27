import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `extract.ts`, shown by the API reference of the compiler entry of i18n.
 */
export const EXTRACT: SourceFile = {
  name: 'extract.ts',
  lang: 'ts',
  code: `import { parseTemplate } from '@xaendar/compiler';
import { createRegistry } from '@xaendar/compiler/extension';
import { extractMessages, i18nExtension } from '@xaendar/i18n/compiler';

const registry = createRegistry([i18nExtension]);
const ast = parseTemplate('<h1 i18n="Greeting@@home.title">Hello, { user.name }!</h1>', registry);

const [message] = extractMessages(ast, registry);
message?.id; // 'home.title'
message?.text; // 'Hello, {user_name}!'
message?.description; // 'Greeting'`
};

/**
 * The snippet `check.ts`, shown by the API reference of the compiler entry of i18n.
 */
export const CHECK: SourceFile = {
  name: 'check.ts',
  lang: 'ts',
  code: `import { checkTranslation } from '@xaendar/i18n/compiler';

checkTranslation('Hello, {user_name}!', 'Ciao, {user_name}!'); // []

checkTranslation('Hello, {user_name}!', 'Ciao, {nome}!').map(({ kind }) => kind);
// ['unknown-placeholder', 'missing-placeholder']`
};

/**
 * The snippet `xliff.ts`, shown by the API reference of the compiler entry of i18n.
 */
export const XLIFF: SourceFile = {
  name: 'xliff.ts',
  lang: 'ts',
  code: `import { fromXliff, toXliff } from '@xaendar/i18n/compiler';

const xml = toXliff(
  [{ id: 'home.title', source: 'Hello, {user_name}!', target: 'Ciao, {user_name}!' }],
  { sourceLocale: 'en', targetLocale: 'it' }
);

fromXliff(xml).targetLocale; // 'it'
fromXliff(xml).units[0]?.target; // 'Ciao, {user_name}!'`
};

/**
 * The snippet `compile-catalog.ts`, shown by the API reference of the compiler entry of i18n.
 */
export const COMPILE_CATALOG: SourceFile = {
  name: 'compile-catalog.ts',
  lang: 'ts',
  code: `import { compileCatalog } from '@xaendar/i18n/compiler';

compileCatalog({ title: 'Ciao', hello: 'Ciao, {name}! <1>Apri</1>', later: '' });
// { title: 'Ciao', hello: ['Ciao, ', ['name'], '! ', [1, 'Apri']] }`
};

/**
 * The snippet `name-messages.ts`, shown by the API reference of the compiler entry of i18n.
 */
export const NAME_MESSAGES: SourceFile = {
  name: 'name-messages.ts',
  lang: 'ts',
  code: `import { compileCatalog, nameMessages } from '@xaendar/i18n/compiler';

const catalogs = { it: { 'home.title': 'Ciao' }, fr: { 'home.title': 'Salut' } };
const names = nameMessages(catalogs);

compileCatalog(catalogs.it, names);
// The options of the extension, whose code looks the messages up by the same names
const options = { mode: 'runtime', sourceLocale: 'en', catalogs, names };`
};
