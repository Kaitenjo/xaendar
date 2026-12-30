import { createProjectDescriber } from '@xaendar/cli/project';
import type { EnvironmentModuleNode, Plugin } from 'vite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDescriptionsPlugin } from './descriptions-plugin.utils';

const describeComponents = vi.fn(async () => ({ 'ui-card': { name: 'Card' } }));

vi.mock('@xaendar/cli/project', () => ({ createProjectDescriber: vi.fn(() => describeComponents) }));

/**
 * The hooks of the plugin, as functions.
 */
type Hooks = Plugin & {
  resolveId(id: string): string | undefined;
  load(id: string): Promise<string | undefined>;
  hotUpdate(this: unknown, update: { file: string, modules: Partial<EnvironmentModuleNode>[] }): [] | undefined;
};

/**
 * The module of the page holding the descriptions.
 */
const descriptionsModule = {};

const environment = { hot: { send: vi.fn() }, moduleGraph: { getModuleById: vi.fn<(id: string) => object | undefined>(), invalidateModule: vi.fn() } };

let plugin: Hooks;

beforeEach(() => {
  vi.clearAllMocks();
  environment.moduleGraph.getModuleById.mockReturnValue(descriptionsModule);
  plugin = createDescriptionsPlugin() as Hooks;
});

/**
 * Tells the plugin a file changed.
 *
 * @param file - The file.
 * @param types - The types of the modules made from it.
 * @returns The modules left to update.
 */
const update = (file: string, ...types: ('js' | 'css')[]): [] | undefined => plugin.hotUpdate.call({ environment }, { file, modules: types.map(type => ({ type })) });

describe('createDescriptionsPlugin()', () => {
  it('serves what describes the components of the project', async () => {
    const id = plugin.resolveId('virtual:xaendar-component-descriptions')!;

    expect(plugin.resolveId('./card')).toBeUndefined();
    await expect(plugin.load(id)).resolves.toBe('export default {"ui-card":{"name":"Card"}};');
    await expect(plugin.load('/src/card.ts')).resolves.toBeUndefined();
    expect(createProjectDescriber).toHaveBeenCalledTimes(1);
    expect(describeComponents).toHaveBeenCalledTimes(1);
  });

  it('describes the components again and loads the page again when a source changes', () => {
    expect(update('/src/card.xd.component.html', 'js')).toEqual([]);

    expect(environment.moduleGraph.invalidateModule).toHaveBeenCalledExactlyOnceWith(descriptionsModule);
    expect(environment.hot.send).toHaveBeenCalledExactlyOnceWith({ type: 'full-reload' });
  });

  it('loads the page again for the stylesheet of a component, whose descriptions stay', () => {
    update('/src/card.xd.component.css', 'js');

    expect(environment.moduleGraph.invalidateModule).not.toHaveBeenCalled();
    expect(environment.hot.send).toHaveBeenCalledTimes(1);
  });

  it('leaves the files of stories to Storybook and the stylesheets of the page to Vite', () => {
    environment.moduleGraph.getModuleById.mockReturnValue(undefined);

    expect(update('/src/card.stories.ts', 'js')).toBeUndefined();
    expect(update('/src/intro.mdx', 'js')).toBeUndefined();
    expect(update('/src/styles.css', 'css')).toBeUndefined();
    expect(update('/src/unused.ts')).toBeUndefined();
    expect(update('\0virtual:/@storybook/builder-vite/storybook-stories.js', 'js')).toBeUndefined();
    expect(environment.moduleGraph.invalidateModule).not.toHaveBeenCalled();
    expect(environment.hot.send).not.toHaveBeenCalled();
  });
});
