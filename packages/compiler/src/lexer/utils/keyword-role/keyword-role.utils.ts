import { BUILTIN_KEYWORDS } from '../../../costants/builtin-keywords.constant';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { KeywordRole } from '../../types/keyword-role.type';

/**
 * A word of lower case letters followed by whitespace, as the keywords of the compiler and of the extensions are: matched
 * at an offset.
 */
const KEYWORD = /[a-z]+(?=[ \t\r\n])/y;

/**
 * Reads the keyword written at an offset of a template, whether anything declares it or not.
 *
 * @param source - The template.
 * @param offset - The offset after the `@`.
 * @returns The keyword, `undefined` when no word followed by whitespace is written there.
 */
export function readKeyword(source: string, offset: number): string | undefined {
  KEYWORD.lastIndex = offset;
  return KEYWORD.exec(source)?.[0];
}

/**
 * Tells what the keyword written at an offset of a template starts.
 *
 * @example
 * getKeywordRole('@if (a) { … }', 1);   // 'block'
 * getKeywordRole('@else { … }', 1);     // 'branch'
 * getKeywordRole('@let a = 1;', 1);     // 'statement'
 *
 * @param source - The template.
 * @param offset - The offset after the `@`.
 * @param registry - The extensions, whose keywords the template may use.
 * @returns The role of the keyword, `undefined` for one nothing declares.
 */
export function getKeywordRole(source: string, offset: number, registry?: ExtensionRegistry): KeywordRole | undefined {
  const keyword = readKeyword(source, offset);
  return keyword === undefined ? undefined : BUILTIN_KEYWORDS.get(keyword) ?? registry?.getKeyword(keyword)?.role;
}
