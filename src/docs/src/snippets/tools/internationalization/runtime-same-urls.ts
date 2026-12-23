import { setLocale } from '@xaendar/i18n';

/**
 * Shows the application in another language, in place, and remembers it for the next pages.
 *
 * @param tag - The language.
 */
export async function chooseLanguage(tag: string): Promise<void> {
  await setLocale(tag);
  // Read by server.ts; without a server, localStorage.setItem('locale', tag)
  document.cookie = `locale=${tag}; path=/; max-age=31536000; samesite=lax`;
}
