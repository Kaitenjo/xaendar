import { escapeMessageText } from '../message-text/message-text.utils';

/**
 * The start of a plural, with the name of its count: `{count, plural,`.
 */
const PLURAL_START = /^\s*\{\s*([^\s,{}]+)\s*,\s*plural\s*,/;

/**
 * The text between the braces and the tags of a message of the catalogs, its escapes included.
 */
const TEXT_RUN = /(?:\\[\\{}<]|[^\\{}<])+/g;

/**
 * An escape of the catalogs.
 */
const ESCAPE = /\\([\\{}<])/g;

/**
 * What ICU writes with apostrophes in a text: an apostrophe, or a run starting with a character of the syntax.
 */
const QUOTED = /'|[{}<][{}<']*/g;

/**
 * The same in a plural, where `#` is a character of the syntax too.
 */
const QUOTED_IN_PLURAL = /'|[{}<#][{}<#']*/g;

/**
 * What follows the `<` of a tag, which any other `<` is text without.
 */
const TAG_START = /[/A-Za-z0-9_]/;

/**
 * The start of the tags of the elements of the catalogs, which the number of the element follows.
 */
const ELEMENT_TAG = /<\/?(?=\d)/g;

/**
 * The start of an element of an ICU message. ICU knows no tags: an apostrophe before one is text, `l'<e1>uso</e1>`, and only
 * the tools that read tags quote the `<` of a text, which {@link toIcuMessage} never writes before a letter or a digit.
 */
const ELEMENT_START = /^(<\/?)e?\d/;

/**
 * Writes a message of the catalogs by the rules of ICU MessageFormat, for the tools that know them. The two write the
 * placeholders and the branches alike, and differ in the text: the catalogs escape `\`, `{`, `}` and `<` with a `\` and
 * nothing else, ICU doubles an apostrophe and writes `{`, `}`, `<` and the `#` of a plural between two. An element, `<1>`, is
 * written `<e1>`: the tools that read tags (FormatJS) want a name starting with a letter, and refuse `</1>`.
 *
 * @example
 * toIcuMessage("{n, plural, one {l'uso di \\{n\\}} other {<1>{n}</1> usi}}"); // {n, plural, one {l''uso di '{'n'}'} other {<e1>{n}</e1> usi}}
 *
 * @param message - The message, in the format of the catalogs.
 * @returns The ICU message, which {@link fromIcuMessage} reads back.
 */
export function toIcuMessage(message: string): string {
  const quoted = PLURAL_START.test(message) ? QUOTED_IN_PLURAL : QUOTED;
  return message.replace(TEXT_RUN, run => run.replace(ESCAPE, '$1').replace(quoted, text => text === "'" ? "''" : `'${text.replaceAll("'", "''")}'`)).replace(ELEMENT_TAG, '$&e');
}

/**
 * Reads an ICU message, whoever wrote it, into the format of the catalogs: what the apostrophes protect becomes text with the
 * escapes of the catalogs, a doubled apostrophe a single one, one protecting nothing itself, the `#` of a branch of a
 * plural the placeholder of the count, and `<e1>` the element `<1>`. What the catalogs have no form for (`{n, number}`) is
 * left as it is, for `checkTranslation` to report.
 *
 * @example
 * fromIcuMessage("{n, plural, one {l''articolo} other {# articoli}}"); // {n, plural, one {l'articolo} other {{n} articoli}}
 *
 * @param text - The ICU message.
 * @returns The message, in the format of the catalogs.
 */
export function fromIcuMessage(text: string): string {
  const count = PLURAL_START.exec(text)?.[1];
  const syntax = count === undefined ? '{}<' : '{}<#';
  let message = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    const next = text.charAt(i + 1);
    const element = character === '<' ? ELEMENT_START.exec(text.slice(i, i + 4)) : null;
    if (character === "'" && next === "'") {
      message += character;
      i++;
    } else if (character === "'" && next && syntax.includes(next) && !ELEMENT_START.test(text.slice(i + 1, i + 5))) {
      const end = findQuoteEnd(text, i + 1);
      message += escapeMessageText(text.slice(i + 1, end).replaceAll("''", "'"));
      i = end;
    } else if (character === '#' && count !== undefined && depth === 2) {
      message += `{${count}}`;
    } else if (element) {
      message += element[1];
      // Up to its number
      i += element[0].length - 2;
    } else if (character === '\\' || character === '<' && !TAG_START.test(next)) {
      message += `\\${character}`;
    } else {
      depth += character === '{' ? 1 : character === '}' ? -1 : 0;
      message += character;
    }
  }

  return message;
}

/**
 * Finds the apostrophe closing a quoted text of an ICU message: the first that is not doubled.
 *
 * @param text - The ICU message.
 * @param start - Where the quoted text starts.
 * @returns The index of the apostrophe, the end of the message when none closes the text, as ICU reads it.
 */
function findQuoteEnd(text: string, start: number): number {
  let end = text.indexOf("'", start);
  while (end !== -1 && text[end + 1] === "'") {
    end = text.indexOf("'", end + 2);
  }

  return end === -1 ? text.length : end;
}
