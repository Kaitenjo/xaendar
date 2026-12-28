import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { previewAnnotations } from './index';

/**
 * Lists the modules the renderer adds to the page of the stories.
 *
 * @param docs - The options of the docs of Storybook.
 * @param annotations - The modules of the other presets.
 * @returns The names of the modules.
 */
const list = async (docs: object, annotations?: string[]): Promise<string[]> =>
  (await previewAnnotations(annotations, { presets: { apply: async () => docs } })).map(path => basename(path));

describe('previewAnnotations()', () => {
  it('loads the global Signal before what renders the components', async () => {
    await expect(list({}, ['/other/test'])).resolves.toEqual(['test', 'signals.js', 'preview.js']);
  });

  it('adds the reference when the project has the docs of Storybook', async () => {
    await expect(list({ defaultName: 'Docs' })).resolves.toEqual(['signals.js', 'preview.js', 'docs.js']);
  });
});
