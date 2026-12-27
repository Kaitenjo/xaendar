import { startI18n } from '@xaendar/i18n';
import catalogs from 'virtual:xaendar-i18n';

// With a server: the lang it wrote on the page.
// Without one: startI18n(catalogs, { locale: [localStorage.getItem('locale'), ...navigator.languages] })
await startI18n(catalogs);
await import('./shop-root/shop-root.xd.component');
