import { locale } from '@xaendar/i18n';

/**
 * A range of dates: "3 – 7 March".
 */
export function formatStay(from: Date, to: Date): string {
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).formatRange(from, to);
}

/**
 * The name of a language: "German", "tedesco".
 */
export function languageName(tag: string): string | undefined {
  return new Intl.DisplayNames(locale(), { type: 'language' }).of(tag);
}
