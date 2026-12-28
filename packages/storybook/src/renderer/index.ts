import { resolve } from 'node:path';

/**
 * What the preset reads of the options of Storybook.
 */
type RendererOptions = {
  /**
   * The presets of the project.
   */
  readonly presets: { apply(name: 'docs', value: object, options: RendererOptions): Promise<object> };
};

/**
 * Adds to the page of the stories the modules rendering a component, with the ones of its reference when the project has the
 * docs of Storybook.
 *
 * @param annotations - The modules of the other presets.
 * @param options - The options of Storybook.
 * @returns The modules, in the order the page runs them.
 */
export async function previewAnnotations(annotations: string[] = [], options: RendererOptions): Promise<string[]> {
  const entries = ['signals', 'preview'];
  if (Object.keys(await options.presets.apply('docs', {}, options)).length) {
    entries.push('docs');
  }

  return annotations.concat(entries.map(entry => resolve(import.meta.dirname, `${entry}.js`)));
}
