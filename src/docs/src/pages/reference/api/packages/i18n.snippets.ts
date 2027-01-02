import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `order-summary.xd.component.html`, shown by the API reference of i18n.
 */
export const ORDER_SUMMARY: SourceFile = {
  name: 'order-summary.xd.component.html',
  lang: 'html',
  code: `@import { formatCurrency, formatDate, formatList } from '@xaendar/i18n'

<h2>{formatDate(order.date, { dateStyle: 'long' })}</h2>
<ul>
  @for (line of order.lines; track line.id) {
    <li>{line.name}: {formatCurrency(line.price, 'EUR')}</li>
  }
</ul>
<p>{formatList(order.tags)}</p>`
};

/**
 * The snippet `post-date.xd.component.html`, shown by the API reference of i18n.
 */
export const POST_DATE: SourceFile = {
  name: 'post-date.xd.component.html',
  lang: 'html',
  code: `@import { formatRelativeDate } from '@xaendar/i18n'

<time>{formatRelativeDate(post.date, now())}</time>`
};

/**
 * The snippet `language-switch.ts`, shown by the API reference of i18n.
 */
export const LANGUAGE_SWITCH: SourceFile = {
  name: 'language-switch.ts',
  lang: 'ts',
  code: `import { locale, setLocale } from '@xaendar/i18n';
import { effect } from '@xaendar/reactivity';

const stop = effect(() => console.log(locale())); // 'en'

await setLocale('it'); // logs 'it': the bindings reading \`locale\`, and the formatters, follow
await setLocale(undefined); // back to the lang of the document

stop(); // once the locale need no longer be observed`
};

/**
 * The snippet `plural.ts`, shown by the API reference of i18n.
 */
export const PLURAL: SourceFile = {
  name: 'plural.ts',
  lang: 'ts',
  code: `import { pluralCategory } from '@xaendar/i18n';

pluralCategory(1, { locale: 'en' }); // 'one'
pluralCategory(2, { locale: 'en' }); // 'other'
pluralCategory(3, { locale: 'ar' }); // 'few'
pluralCategory(2, { locale: 'en', type: 'ordinal' }); // 'two': 2nd`
};

/**
 * The snippet `messages.ts`, shown by the API reference of i18n.
 */
export const MESSAGES: SourceFile = {
  name: 'messages.ts',
  lang: 'ts',
  code: `import { msg } from '@xaendar/i18n';

const title = msg\`Welcome back, \${user.name}!\`;

// The id, the meaning and the description are texts written in the code
const close = msg({ id: 'dialog.close', meaning: 'verb', description: 'Button closing the dialog' })\`Close\`;`
};

/**
 * The snippet `messages.ts` with a plural, shown by the API reference of i18n.
 */
export const CODE_PLURAL: SourceFile = {
  name: 'messages.ts',
  lang: 'ts',
  code: `import { msgPlural } from '@xaendar/i18n';

export function deleted(count: number): string {
  return msgPlural(count, {
    0: 'No files deleted',
    one: \`\${count} file deleted\`,
    other: \`\${count} files deleted\`
  }, { description: 'In a notification' });
}`
};

/**
 * The snippet `bootstrap.ts` of a build holding every language, shown by the API reference of i18n.
 */
export const START_I18N: SourceFile = {
  name: 'bootstrap.ts',
  lang: 'ts',
  code: `import { startI18n } from '@xaendar/i18n';
import catalogs from 'virtual:xaendar-i18n';

// In the language of the lang of the document
await startI18n(catalogs);
await import('./app/app.xd.component');`
};
