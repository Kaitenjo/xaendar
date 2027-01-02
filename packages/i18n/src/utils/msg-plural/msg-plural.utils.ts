import type { MsgOptions } from '../../types/msg-options.type';
import type { PluralForms } from '../../types/plural-forms.type';
import { pluralCategory } from '../plural-category/plural-category.utils';

/**
 * Marks a plural in code, one message as the `@plural` of a template is: the form of the number itself, else the one of its
 * category in the `locale` signal, else `other`. `null` and `undefined` give an empty text.
 *
 * The catalogs hold one text with every form, and each language writes the ones it has: `few` and `many` for Russian, though
 * the code writes `one` and `other`. The build of a locale writes the forms of its translation in the call, the one of a
 * build holding every locale looks them up; as with `msg`, evaluate it where the text is read, and never in an expression of
 * a template, where `@plural` is the plural.
 *
 * The forms are texts written in the call, without `msg`. The values of every form are read at each call, whichever is
 * given: with an empty list `files[0].name` throws in a form that is not shown, and `files[0]?.name` does not. A value that
 * may be missing is written `${name ?? ''}`: a template literal writes `null` as a word, which only a translation leaves out.
 *
 * @example
 * msgPlural(count, { 0: 'No files deleted', one: `${count} file deleted`, other: `${count} files deleted` });
 * msgPlural(count, { one: `${count} item`, other: `${count} items` }, { id: 'cart.items', description: 'In the header' });
 *
 * @param count - The number.
 * @param forms - The text of each form.
 * @param _options - The id, the meaning and the description of the message, texts written in the code, which the build reads.
 * @returns The text of the form.
 */
export function msgPlural(count: number | null | undefined, forms: PluralForms, _options?: MsgOptions): string {
  return count === null || count === undefined ? '' : forms[count] ?? forms[pluralCategory(count)] ?? forms.other;
}
