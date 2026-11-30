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
  code: `// The tags of the library are typed in the DOM as soon as its package is imported
import '@acme/ui';
// In JSX (React 19): props for the inputs, on + the exact name of each event
import type {} from '@acme/ui/jsx';
// In the templates of Vue: props for the inputs, @name for the events with a lowercase name
import type {} from '@acme/ui/vue';

const panel = <ui-card size="3" onclosed={event => console.log(event.detail.reason)} />;`
};
