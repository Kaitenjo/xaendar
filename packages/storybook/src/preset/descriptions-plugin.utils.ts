import { createProjectDescriber } from '@xaendar/cli/project';
import type { Plugin } from 'vite';

/**
 * The module the page of the stories reads the description of the components from.
 */
const DESCRIPTIONS_ID = 'virtual:xaendar-component-descriptions';

/**
 * The files Storybook updates in the page without loading it again.
 */
const STORIES_RE = /\.(stories\.[jt]s|mdx)$/;

/**
 * Creates the plugin serving what describes the components of the project, by selector: their inputs, for the controls, and
 * everything their reference shows. A change to the sources loads the page again, with what they tell now.
 *
 * @returns The plugin.
 */
export function createDescriptionsPlugin(): Plugin {
  const resolvedId = `\0${DESCRIPTIONS_ID}`;
  const describe = createProjectDescriber();
  return {
    name: 'xaendar:storybook-descriptions',
    resolveId: id => id === DESCRIPTIONS_ID ? resolvedId : undefined,
    async load(id) {
      return id === resolvedId ? `export default ${JSON.stringify(await describe())};` : undefined;
    },
    hotUpdate({ file, modules }) {
      // A virtual module, as the list of the stories Storybook updates by itself, is no source of the project
      if (file.startsWith('\0')) {
        return;
      }

      const { hot, moduleGraph } = this.environment;
      const module = /\.(ts|html)$/.test(file) && moduleGraph.getModuleById(resolvedId);
      if (module) {
        moduleGraph.invalidateModule(module);
      }

      // Vite replaces a stylesheet of the page by itself, and Storybook a file of stories
      if (STORIES_RE.test(file) || modules.every(({ type }) => type === 'css')) {
        return;
      }

      // Storybook would evaluate the module of a component again, defining its element twice
      hot.send({ type: 'full-reload' });
      return [];
    }
  };
}
