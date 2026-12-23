import { formatDate, locale, pluralCategory, setLocale } from '@xaendar/i18n';

locale(); // 'en': the lang of the document, else the language of the browser

formatDate(new Date(2026, 2, 8), { dateStyle: 'long' }); // 'March 8, 2026'
formatDate(new Date(2026, 2, 8), { dateStyle: 'long', locale: 'it' }); // '8 marzo 2026'

setLocale('it'); // every binding reading `locale`, and the formatters, follow
pluralCategory(1); // 'one'
