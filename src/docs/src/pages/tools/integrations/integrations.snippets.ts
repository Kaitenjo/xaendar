import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `vite.config.ts` of a host app that compiles the components itself, shown by the page
 * tools/integrations. The other files of the page are read from the demo applications themselves.
 */
export const INTEGRATIONS_HOST_VITE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import babel from '@rolldown/plugin-babel';
import react from '@vitejs/plugin-react';
import { xaendarPlugin } from '@xaendar/build-tools';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // The plugin of the host framework, whatever it is
    react(),
    // The decorators of Xaendar, in the Xaendar files only: the \`id\` filter keeps Babel away
    // from the files of the host
    babel({
      presets: [{
        preset: () => ({ plugins: [['@babel/plugin-proposal-decorators', { version: '2023-11' }]] }),
        rolldown: { filter: { id: '**/*.xd.component.ts' } }
      }]
    }),
    // Compiles the templates and the styles; it must come after the decorators transform
    xaendarPlugin()
  ]
});`
};

/**
 * The snippet `vite.config.ts` of a project building the components on their own, into one module holding the framework,
 * shown by the page tools/integrations. The one of `demos/qty-picker` reads the framework from this repository.
 */
export const INTEGRATIONS_BUNDLE_VITE_CONFIG: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    emptyOutDir: true,
    lib: {
      entry: 'src/public-api.ts',
      fileName: 'qty-picker',
      formats: ['es']
    },
    rollupOptions: {
      output: {
        // One file, with the framework and the components loaded by the entry
        codeSplitting: false
      }
    }
  }
});`
};

/**
 * The snippet `xaendar.json` of a workspace whose library is built with its wrappers, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_WRAPPERS_CONFIG: SourceFile = {
  name: 'xaendar.json',
  lang: 'json',
  code: `{
  "name": "ui",
  "libs": {
    "@acme/ui": {
      "root": "libraries/ui",
      "wrappers": ["angular", "vue"]
    }
  }
}`
};

/**
 * The snippet `profile.component.ts` of an Angular application using the wrappers of a library, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_ANGULAR_WRAPPERS: SourceFile = {
  name: 'profile.component.ts',
  lang: 'ts',
  code: `import { UiCard, UiInput } from '@acme/ui/angular';
import { Component, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, UiCard, UiInput],
  template: \`
    <ui-card [heading]="name()" closable (closed)="reason.set($event.detail)">
      <ui-input [(value)]="name" />
      <ui-input [formControl]="email" />
      <button slot="footer">Save</button>
    </ui-card>\`
})
export class ProfileComponent {
  readonly name = signal('Ada');
  readonly reason = signal('');
  readonly email = new FormControl('');
}`
};

/**
 * The snippet `Profile.vue` of a Vue application using the wrappers of a library, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_VUE_WRAPPERS: SourceFile = {
  name: 'Profile.vue',
  lang: 'html',
  code: `<script setup lang="ts">
import { UiCard, UiInput } from '@acme/ui/vue';
import { ref } from 'vue';

const name = ref('Ada');
const reason = ref('');
</script>

<template>
  <UiCard :heading="name" closable @closed="reason = $event.detail">
    <UiInput v-model="name" />
    <button slot="footer">Save</button>
  </UiCard>
</template>`
};

/**
 * The snippet `vite.config.ts` of an application of another framework leaving the hydration out of its bundle, shown by the
 * page tools/integrations.
 */
export const INTEGRATIONS_VITE_DEFINE: SourceFile = {
  name: 'vite.config.ts',
  lang: 'ts',
  code: `import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [vue()],
  // No server renders the components
  define: { __XAENDAR_HYDRATION__: 'false' }
});`
};

/**
 * The snippet `angular.json` of an Angular application leaving out of its bundle what it does not need of Xaendar, shown
 * by the page tools/integrations.
 */
export const INTEGRATIONS_ANGULAR_DEFINE: SourceFile = {
  name: 'angular.json',
  lang: 'json',
  code: `"configurations": {
  "production": {
    "define": {
      "__XAENDAR_DEV__": "false",
      "__XAENDAR_HYDRATION__": "false",
      "__XAENDAR_SERVER__": "false"
    }
  }
}`
};

/**
 * The snippet `profile.tsx` of a Next.js application using the elements of a library, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_NEXT_ELEMENTS: SourceFile = {
  name: 'profile.tsx',
  lang: 'ts',
  code: `'use client';

import type {} from '@acme/ui/jsx';
import { loadSignals } from '@xaendar/signals';
import { useEffect, useState } from 'react';

let elements: Promise<unknown> | undefined;

/** Defines the elements, once for the page. */
function defineElements(): Promise<unknown> {
  loadSignals();
  return elements ??= import('@acme/ui/elements');
}

export function Profile() {
  const [isDefined, setIsDefined] = useState(false);
  useEffect(() => {
    defineElements().then(() => setIsDefined(true));
  }, []);

  return isDefined && <ui-card heading="Ada" onclosed={event => console.log(event.detail)}>Text</ui-card>;
}`
};

/**
 * The snippet `render-card.js` of a server of its own rendering a component of a library, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_SERVER_CARD: SourceFile = {
  name: 'render-card.js',
  lang: 'ts',
  code: `import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

// Before the modules of the components, which define their elements when they are loaded
loadSignals();
loadServerDom();

const { renderToString } = await import('@xaendar/ssr');
const { CardComponent } = await import('@acme/ui');

/** Renders a card, with the HTML of its slots. */
export async function renderCard(inputs, content = '') {
  const html = await renderToString(CardComponent, inputs);
  // The last end tag is the one of this card: its shadow root may hold other ones
  const end = html.lastIndexOf('</ui-card>');
  return html.slice(0, end) + content + html.slice(end);
}`
};

/**
 * The snippet `page.js` of the pages of that server, which hydrates their components, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_SERVER_PAGE: SourceFile = {
  name: 'page.js',
  lang: 'ts',
  code: `import { loadSignals } from '@xaendar/signals';

// Before the components are loaded: a click of the user may be waiting for them
for (const card of document.querySelectorAll('ui-card')) {
  card.addEventListener('closed', () => card.remove());
}

loadSignals();
await import('@acme/ui');`
};

/**
 * The snippet `elements.d.ts` of an application declaring the tags of its own components, shown by the page
 * tools/integrations.
 */
export const INTEGRATIONS_TAG_NAME_MAP: SourceFile = {
  name: 'elements.d.ts',
  lang: 'ts',
  code: `import type { QtyPickerComponent } from './qty-picker/qty-picker.xd.component';

declare global {
  interface HTMLElementTagNameMap {
    'ex-qty-picker': QtyPickerComponent;
  }
}

// Elsewhere: the element and its events are typed by the class
const picker = document.querySelector('ex-qty-picker')!;
picker.addEventListener('changed', event => console.log(event.detail));`
};

/**
 * The snippet `main.tsx` of an application using the components of a library built with \`buildLibrary\` in React and
 * in Vue, shown by the page tools/integrations.
 */
export const INTEGRATIONS_LIBRARY_TYPES: SourceFile = {
  name: 'main.tsx',
  lang: 'ts',
  code: `import { loadSignals } from '@xaendar/signals';
// In JSX (React 19): props for the inputs, on + the exact name of each event
import type {} from '@acme/ui/jsx';
// In the templates of Vue: props for the inputs, @ + the exact name of each event
import type {} from '@acme/ui/vue';

loadSignals();
// Defines every element of the library, and types their tags in the DOM
await import('@acme/ui/elements');

const panel = <ui-card size="3" onclosed={event => console.log(event.detail.reason)} />;`
};

/**
 * The snippet writing the inputs of an element in TypeScript, shown by the page tools/integrations.
 */
export const INTEGRATIONS_SET_INPUTS: SourceFile = {
  name: 'main.ts',
  lang: 'ts',
  code: `import type { ElementProperties } from '@xaendar/core';
import type { QtyPickerComponent } from './qty-picker/qty-picker.xd.component';

const picker = document.querySelector('ex-qty-picker')!;
picker.value = 3; // error: Type 'number' is not assignable to type 'InputSignal<number>'
// The same assignment, with the values the inputs accept
Object.assign(picker, { value: 3 } satisfies ElementProperties<QtyPickerComponent>);`
};
