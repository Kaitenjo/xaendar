import type { SourceFile } from './source-files.utils';
import { collectFolder, collectOutside, langOf, referencesOf } from './source-files.utils';

/**
 * The loader of the raw source of every live example, keyed by path. Examples are real components: the code
 * shown next to them is exactly the code that runs. A source is fetched only when a page shows it.
 */
const EXAMPLES = import.meta.glob<string>('../../examples/**/*', { query: '?raw', import: 'default' });

/**
 * The loader of the raw source of every snippet, keyed by path. Snippets are code that is shown but not run:
 * configuration files, or code that does not compile on purpose.
 */
const SNIPPETS = import.meta.glob<string>('../../snippets/**/*', { query: '?raw', import: 'default' });

/**
 * The loader of the raw source of every demo application, keyed by path. A demo is a standalone project in
 * `src/docs/demos`, written in another framework: only the files that are worth reading are collected, not its
 * lock file, its TypeScript configuration or its dependencies.
 */
const DEMOS = import.meta.glob<string>([
  '../../../demos/*/*.{json,ts,js,mjs,html}',
  '../../../demos/*/src/**/*',
  '../../../demos/*/app/**/*',
  '!../../../demos/*/package-lock.json',
  '!../../../demos/*/tsconfig*.json'
], { query: '?raw', import: 'default' });

/**
 * Loads the source files of a live example: the ones of its folder, then the ones of the other examples they import,
 * such as the button of `examples/shared`, so that the files shown are all it takes to build it.
 *
 * @param name - The path of the example folder, relative to `src/examples`, e.g. `signals/overview/counter`.
 * @returns The files of the example, in display order.
 */
export async function loadExampleFiles(name: string): Promise<SourceFile[]> {
  const folder = `../../examples/${name}`;
  const registry: Record<string, string> = {};
  let keys = Object.keys(EXAMPLES).filter(key => key.startsWith(`${folder}/`) && !key.endsWith('.spec.ts'));
  while (keys.length) {
    const codes = await Promise.all(keys.map(key => EXAMPLES[key]()));
    const references = keys.flatMap((key, index) => {
      registry[key] = codes[index];
      return referencesOf(key, codes[index]).map(path => path in EXAMPLES ? path : `${path}.ts`);
    });
    keys = [...new Set(references)].filter(key => key in EXAMPLES && !(key in registry));
  }

  return [...collectFolder(registry, folder), ...collectOutside(registry, folder)];
}

/**
 * Loads the source files of a demo application.
 *
 * @param name - The name of the application, i.e. its folder under `src/docs/demos`.
 * @returns The files of the application, in display order, `undefined` when the application has none.
 */
export async function loadDemoFiles(name: string): Promise<SourceFile[] | undefined> {
  const folder = `../../../demos/${name}`;
  const keys = Object.keys(DEMOS).filter(key => key.startsWith(`${folder}/`));
  if (!keys.length) {
    return undefined;
  }

  const registry: Record<string, string> = {};
  await Promise.all(keys.map(async key => {
    registry[key] = await DEMOS[key]();
  }));

  return collectFolder(registry, folder);
}

/**
 * Describes a snippet without its content, which is not loaded yet.
 *
 * @param key - The path of the snippet, relative to `src/snippets`, e.g. `installation/tsconfig.json`.
 * @returns The snippet with its name and language, and no code.
 */
export function describeSnippet(key: string): SourceFile {
  return { name: key.slice(key.lastIndexOf('/') + 1), lang: langOf(key), code: '' };
}

/**
 * Loads a snippet.
 *
 * @param key - The path of the snippet, relative to `src/snippets`, e.g. `installation/tsconfig.json`.
 * @returns The snippet. A missing snippet is reported in place of its content.
 */
export async function loadSnippet(key: string): Promise<SourceFile> {
  const load = SNIPPETS[`../../snippets/${key}`];
  if (!load) {
    console.error(`Missing snippet "${key}"`);
  }

  return { ...describeSnippet(key), code: load ? await load() : `Missing snippet "${key}"` };
}
