import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `src/pwa.ts`, as `xd add pwa` writes it, shown by the page tools/pwa.
 */
export const PWA: SourceFile = {
  name: 'src/pwa.ts',
  lang: 'ts',
  code: `import { registerServiceWorker } from '@xaendar/pwa';
import { fromExternal } from '@xaendar/reactivity';

export const updates = registerServiceWorker();
export const updateAvailable = fromExternal(updates.subscribe, () => updates.available);`
};

/**
 * The snippet of a component telling that a new version is ready, shown by the page tools/pwa.
 */
export const UPDATE_COMPONENT: SourceFile = {
  name: 'src/app-root/app-root.xd.component.ts',
  lang: 'ts',
  code: `import { BaseWebComponent, WebComponent } from '@xaendar/core';
import { updateAvailable, updates } from '../pwa';

@WebComponent({
  selector: 'app-root',
  templateUrl: './app-root.xd.component.html'
})
export class AppRootComponent extends BaseWebComponent {
  public readonly updateAvailable = updateAvailable;

  public update(): void {
    updates.apply();
  }
}`
};

/**
 * The snippet `src/service-worker.ts` showing a push notification, shown by the page tools/pwa.
 */
export const WORKER: SourceFile = {
  name: 'src/service-worker.ts',
  lang: 'ts',
  code: `/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope;

self.addEventListener('push', event => {
  const { title, body } = event.data!.json();
  event.waitUntil(self.registration.showNotification(title, { body }));
});`
};

/**
 * The snippet `vite.config.ts` of a project of another framework, shown by the page tools/pwa.
 */
export const VUE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import vue from '@vitejs/plugin-vue';
import { pwa } from '@xaendar/pwa/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue(), pwa({ serverPaths: ['auth/**'] })]
});`
};

/**
 * The snippet registering the service worker in a project of another framework, shown by the page tools/pwa.
 */
export const VUE_MAIN: SourceFile = {
  name: 'src/pwa.ts',
  lang: 'ts',
  code: `import { registerServiceWorker } from '@xaendar/pwa';
import { ref } from 'vue';

export const updates = registerServiceWorker();
export const updateAvailable = ref(updates.available);
updates.subscribe(() => updateAvailable.value = updates.available);`
};
