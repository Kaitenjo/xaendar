import type { KeywordRole } from '../lexer/types/keyword-role.type';

/**
 * The keywords of the compiler, written after a `@`, with what each one starts: no extension declares one of them.
 */
export const BUILTIN_KEYWORDS: ReadonlyMap<string, KeywordRole> = new Map([
  ['for', 'block'],
  ['if', 'block'],
  ['empty', 'branch'],
  ['else', 'branch'],
  ['switch', 'block'],
  ['case', 'branch'],
  ['default', 'branch'],
  ['hydrate', 'block'],
  ['client', 'block'],
  ['placeholder', 'branch'],
  ['render', 'block'],
  ['let', 'statement'],
  ['import', 'statement'],
  ['try', 'block'],
  ['catch', 'branch'],
  ['defer', 'block'],
  ['loading', 'branch'],
  ['error', 'branch'],
  ['await', 'block']
]);
