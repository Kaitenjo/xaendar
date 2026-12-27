---
paths:
  - "packages/pwa/**"
---

# @xaendar/pwa

The service worker and the web app manifest of an application built by Vite, whichever framework it is written with. Never import another `@xaendar/*` package, nor install a dependency (no Workbox): a Vue or Svelte project uses it alone. `vite` is an optional peer. Three entries: `@xaendar/pwa` (the page), `@xaendar/pwa/vite` (Node, the plugin), and `worker`, built but not exported, which the plugin bundles into the service worker of the project (`findWorkerModule`: the sources in the monorepo, `dist` in a project).

- It runs on the versions of Node Vite accepts (`engines` of its `package.json`), not only on the one of the other packages: no API newer than Node 20 in the plugin.
- **A build is a version**: the worker holds the list of its files with their hashes (`__PWA_CONFIG__`), in a cache named `pwa|<path of the application>|<version>`, so that the applications of an origin, and the languages of a build per locale, leave each other alone. Its entry `pwa-files` keeps the hashes: the next version copies the files that did not change. A file which cannot be downloaded, or whose content has not the hash of the build (the page of a login, the one a CDN still has, one with the data of a user), fails the installation: the version before goes on. A server changing `index.html` needs `pages: 'network'`, a file changed after the build `exclude`.
- **Never mix versions**: a page runs the files of the version it was loaded with. A new worker takes over at once (`skipWaiting`), without a page noticing: it keeps the cache of the version before, for the modules the pages open have not loaded yet, and deletes the older ones. Those are looked for in the folders the bundler wrote in (`assets` of the config, from the bundle and never from `assetsDir`, since `chunkFileNames` may name others), scripts and stylesheets anywhere, as the version before may have had other folders; at the root, only for a request with a `destination`, so that the ones of an API stay out of the worker. Never reload a page by itself. A worker taking over the page (`controllerchange`) is asked whether it has the modules of the page (`pwa:has`): a no is `available`.
- **Nothing of a user is stored**: neither the pages of a server nor the answers of an API. Requests with a query, a `Range` or a method other than GET are left to the browser.
- `pages: 'shell'` answers a navigation with the `index.html` of the closest folder; a path that looks like a file asks the server first.
- `apply()` reloads the document while `NavigateEvent.canIntercept` says `false`: a router on the Navigation API (the one of Xaendar) would take the reload as a navigation of its own. Chromium runs the listeners of `navigation` in the order they were added, capturing ones too: none can stop the event before the router.
- Removing the plugin leaves the workers in the browsers: `remove` writes one that deletes the caches and itself. Keep the names of the caches readable by it.
- The plugin defines `__PWA_SERVICE_WORKER__` in a build only: in development, in a spec and on the server nothing is registered.
- Written to be read by every framework: the browser part is a store (`subscribe`, `available`), never a signal. The signal is one line of the `src/pwa.ts` of `xd add pwa`.
- happy-dom has no service worker: the specs run the worker against a scope of their own (`worker.spec.ts`). A change of the worker is tried in Chromium too: offline, an update with a tab open, `remove`.
