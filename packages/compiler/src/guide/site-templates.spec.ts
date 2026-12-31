/*
  The templates the documentation site shows from its files (`src/docs/src/snippets`): each one is parsed here, since the
  site resolves no `@xaendar/compiler` alias, so that no page shows a template the compiler refuses.
*/
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../public-api';

/**
 * The folder of the sources of the site.
 */
const SITE = resolve(import.meta.dirname, '../../../../src/docs/src');
/**
 * The files that are no template of the compiler alone: pages of a project, what the server writes, and the blocks of
 * the compiler extension of `@xaendar/i18n`, which the spec of the guide of the internationalization, in the CLI,
 * compiles with it.
 */
const NOT_TEMPLATES = /^(installation\/index|patterns\/no-flash|tools\/internationalization\/cart|tools\/[\w-]+-output)\.html$/;

/**
 * Lists the HTML files of a folder of the site.
 *
 * @param folder - The folder, relative to the sources of the site.
 * @returns The files and their content, the names relative to the folder.
 */
function readHtml(folder: string): Array<[name: string, content: string]> {
  return readdirSync(`${SITE}/${folder}`, { recursive: true, encoding: 'utf8' })
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => name.endsWith('.html'))
    .map(name => [name, readFileSync(`${SITE}/${folder}/${name}`, 'utf8')]);
}

/**
 * The files the pages show as mistakes.
 */
const MISTAKES = new Set(readHtml('pages').flatMap(([, page]) =>
  Array.from(page.matchAll(/<docs-code\b[^>]*?\ssnippet="([^"]+)"[^>]*?\sverdict="bad"/g), ([, name]) => name)));

describe('the templates of the documentation site', () => {
  it.each(readHtml('snippets').filter(([name, content]) => !NOT_TEMPLATES.test(name) && !MISTAKES.has(name) && !content.includes('✗')))('%s is a template', (_, content) => {
    expect(() => parseTemplate(content)).not.toThrow();
  });
});
