import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `three-apis.ts`, shown by the page patterns/router.
 */
export const THREE_APIS: SourceFile = {
  name: 'three-apis.ts',
  lang: 'ts',
  code: `// 1. The fragment: changing it never loads a document, and the server never sees it
location.hash = '#/users/42';
addEventListener('hashchange', () => render(location.hash.slice(1)));

// 2. The History API: a real path, but each part by hand
history.pushState({ from: 'list' }, '', '/users/42');          // changes the URL, fires nothing
addEventListener('popstate', () => render(location.pathname)); // back and forward only
document.addEventListener('click', event => {
  // every link of the page: modifier keys, target, download, other origins... left to you
});

// 3. The Navigation API: one event for every navigation of the document
navigation.addEventListener('navigate', event => {
  if (!event.canIntercept || event.downloadRequest !== null) {
    return;                                                    // left to the browser
  }
  // links, back and forward, reloads, navigation.navigate(): the URL commits, scroll and focus follow the handler
  event.intercept({ handler: () => render(new URL(event.destination.url).pathname) });
});
navigation.navigate('/users/42', { state: { from: 'list' } });  // the state of the new history entry`
};
