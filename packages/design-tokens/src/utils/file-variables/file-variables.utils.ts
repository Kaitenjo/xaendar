import type { FileVariables } from '../../types/file-variables.type';
import type { Span } from '../../types/span.type';
import { isStylesheet } from '../project-files/project-files.utils';
import { readSourceVariables } from '../source-variables/source-variables.utils';
import { readStylesheetVariables, readUses } from '../stylesheet-variables/stylesheet-variables.utils';

/**
 * A `<style>` of a page or of a component file, with the language it is written in, or a comment.
 */
const STYLE = /<!--[^]*?-->|<style\b([^>]*)>([^]*?)<\/style\s*>/gi;

/**
 * An attribute giving a style: a text, the value of a property (`style.color`), or the one a framework computes (`:style`).
 */
const STYLE_ATTRIBUTE = /(?<=\s)(?::|v-bind:)?style(?:[.:][\w\-.]+)?=("[^"]*"|'[^']*')/g;

/**
 * Reads the custom properties of a file, by the language its extension tells: a stylesheet, a file of markup (a page, a
 * template, a component of Vue, Svelte or Astro) with its `<style>` and its `style` attributes, or a script.
 *
 * @param text - The text of the file.
 * @param path - Its path.
 * @returns The custom properties it declares, gives a value to and reads.
 */
export function readFileVariables(text: string, path: string): FileVariables {
  if (isStylesheet(path)) {
    return { ...readStylesheetVariables(text, path), named: [], reads: [] };
  }

  if (!/\.(?:html|vue|svelte|astro)$/.test(path)) {
    return { declarations: [], registered: new Map(), uses: [], ...readSourceVariables(text) };
  }

  const styles = new Array<ReturnType<typeof readStylesheetVariables>>();
  // The styles are read as stylesheets, the rest without them, each character in its place
  const markup = text.replace(STYLE, (written: string, attributes: string | undefined, style: string | undefined, index: number) => {
    if (style !== undefined) {
      const language = /\blang=["']?(\w+)/.exec(attributes!)?.[1] ?? 'css';
      styles.push(shift(readStylesheetVariables(style, `style.${language}`), index + written.indexOf('>') + 1));
    }

    return written.replace(/[^\n]/g, ' ');
  });
  const source = readSourceVariables(markup);
  return {
    ...source,
    declarations: styles.flatMap(({ declarations }) => declarations),
    registered: new Map(styles.flatMap(({ registered }) => Array.from(registered))),
    uses: styles.flatMap(({ uses }) => uses).concat(Array.from(markup.matchAll(STYLE_ATTRIBUTE), ({ 0: written, 1: value, index }) => readUses(value, index + written.length - value.length)).flat()),
    prefixes: source.prefixes.concat(styles.flatMap(({ prefixes }) => prefixes)),
    known: source.known.concat(styles.flatMap(({ known }) => known)),
    imports: source.imports.concat(styles.flatMap(({ imports }) => imports))
  };
}

/**
 * Moves the custom properties of a stylesheet written in another file to their place in it.
 *
 * @param variables - What the stylesheet holds.
 * @param offset - The offset of the stylesheet in the file.
 * @returns The same, its spans in the file.
 */
function shift(variables: ReturnType<typeof readStylesheetVariables>, offset: number): ReturnType<typeof readStylesheetVariables> {
  const move = <T extends { readonly span: Span }>(item: T): T => ({ ...item, span: { start: item.span.start + offset, end: item.span.end + offset } });
  return { ...variables, declarations: variables.declarations.map(move), uses: variables.uses.map(move) };
}
