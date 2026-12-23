import type { ExtensionApi } from './chrome.type';

declare const chrome: ExtensionApi;

// The page the browser loads with its devtools: it adds the panel
chrome.devtools!.panels.create('Xaendar', 'icon.png', 'index.html');
