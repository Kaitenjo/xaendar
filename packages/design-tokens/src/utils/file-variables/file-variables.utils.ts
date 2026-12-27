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
 * A custom property given to a component of Svelte as an attribute (`--rail-color="black"`), its name.
 */
const SVELTE_ATTRIBUTE = /(?<=\s)--[\w\-\u0080-\uffff]+(?=\s*=)/g;

/**
 * The beginning of a name made in a style attribute by an interpolation in braces, as the ones of Svelte are
 * (`style="--space-{step}: 1px"`), but the ones it reads with `var()`.
 */
const STYLE_PREFIX = /(?<!var\(\s*)(?<![\w\-}])(--[\w\-\u0080-\uffff]*)\{/g;

/**
 * The variables Astro gives to a style, without the dashes (`<style define:vars={{ accent }}>`): the text of an object written
 * there, whose end is followed by another attribute or by the one of the tag, else nothing.
 */
const ASTRO_VARIABLES = /<style\b[^<>]{0,1000}?\sdefine:vars=\{(?:\s*\{([^]{0,5000}?)\}\s*\}(?=\s*\/?>|\s+[\w:-]))?/g;

/**
 * A key of an object which does not tell a name: a computed one, or the ones of another object.
 */
const UNKNOWN_KEY = /(?:^|,)\s*(?:\.\.\.|\[)/;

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
  const attributes = Array.from(markup.matchAll(STYLE_ATTRIBUTE), ({ 0: written, 1: value, index }) => ({ value, start: index + written.length - value.length }));
  // A component of Svelte takes the custom properties as attributes, which are none elsewhere
  const given = path.endsWith('.svelte') ? Array.from(markup.matchAll(SVELTE_ATTRIBUTE), ({ 0: name, index: start }) => ({ name, span: { start, end: start + name.length } })) : [];
  const astro = path.endsWith('.astro') ? readAstroVariables(text) : { known: [], prefixes: [] };
  return {
    ...source,
    named: source.named.concat(given),
    declarations: styles.flatMap(({ declarations }) => declarations),
    registered: new Map(styles.flatMap(({ registered }) => Array.from(registered))),
    uses: styles.flatMap(({ uses }) => uses).concat(attributes.flatMap(({ value, start }) => readUses(value, start))),
    prefixes: source.prefixes.concat(styles.flatMap(({ prefixes }) => prefixes), attributes.flatMap(({ value }) => Array.from(value.matchAll(STYLE_PREFIX), ([, prefix]) => prefix)), astro.prefixes),
    known: source.known.concat(astro.known, styles.flatMap(({ known }) => known)),
    imports: source.imports.concat(styles.flatMap(({ imports }) => imports))
  };
}

/**
 * Reads the custom properties Astro makes of the variables given to a style.
 *
 * N.B. Deliberate: every word of an object is taken for a key, the ones of its values too. A name too many only spares a
 * warning.
 *
 * @param text - The text of the file.
 * @returns The names, and the beginning of any when some are not written there.
 */
function readAstroVariables(text: string): Pick<FileVariables, 'known' | 'prefixes'> {
  const objects = Array.from(text.matchAll(ASTRO_VARIABLES), ([, object]: readonly (string | undefined)[]) => object);
  return {
    known: objects.flatMap(object => Array.from(object?.matchAll(/[\w$\-\u0080-\uffff]+/g) ?? [], ([key]) => `--${key}`)),
    prefixes: objects.some(object => object === undefined || UNKNOWN_KEY.test(object)) ? ['--'] : []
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
