import type { ExtensionTypescript } from '@xaendar/compiler/extension';
import type { Expression, PropertyName, SourceFile } from 'typescript';
import { PLURAL_CATEGORIES } from '../../constants/plural-categories.constant';
import { readLiteral } from '../../models/code-message-builder/code-message-builder.model';
import type { PluralForm } from '../../types/plural-form.type';

/**
 * The categories a form is for, in the order the messages write them.
 */
const CATEGORIES: readonly string[] = [...PLURAL_CATEGORIES, 'other'];

/**
 * The name of a property that is an exact number, as JavaScript writes it: the lookup of the number finds no other one.
 */
const EXACT = /^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/;

/**
 * An example of the forms, which the errors give.
 */
const EXAMPLE = "{ 0: 'No files', one: `${count} file`, other: `${count} files` }";

/**
 * Reads the forms of a `msgPlural`: an object literal with the text of each one, which the build reads without running the
 * code.
 *
 * @param argument - The second argument of the call.
 * @param source - The module.
 * @param typescript - TypeScript, given by the tool.
 * @returns The forms, in the order they are written.
 * @throws If it is no object literal, a form is not a text written there, is for no number and no category, or is written
 *   twice, `other` is missing, or no form has a text (the span of what is wrong is the `cause`).
 */
export function readPluralForms(argument: Expression, source: SourceFile, typescript: ExtensionTypescript): PluralForm[] {
  const span = { start: argument.getStart(source), end: argument.end };
  if (!typescript.isObjectLiteralExpression(argument)) {
    throw new Error(`The forms of msgPlural are an object literal written in the call: the build reads them without running the code, as in ${EXAMPLE}`, { cause: span });
  }

  const forms = new Map<string, PluralForm>();
  for (let i = 0; i < argument.properties.length; i++) {
    const property = argument.properties[i];
    const cause = { start: property.getStart(source), end: property.end };
    const name = typescript.isPropertyAssignment(property) ? readName(property.name, typescript) : undefined;
    if (!typescript.isPropertyAssignment(property) || name === undefined) {
      throw new Error(`The forms of msgPlural are written as name: text, with no spread, shorthand, method or computed name: the build reads them without running the code, as in ${EXAMPLE}`, { cause });
    }

    if (!CATEGORIES.includes(name) && !EXACT.test(name)) {
      throw new Error(`"${name}" is no form of a plural: a form is for a number (0, 1, 1.5) or for a category, ${CATEGORIES.join(', ')}, as in ${EXAMPLE}`, { cause });
    }

    const { initializer: text } = property;
    if (!typescript.isStringLiteral(text) && !typescript.isTemplateLiteral(text)) {
      throw new Error(`The form ${name} of msgPlural is a text written there, 'like this' or \`like \${this}\`, not a variable, an expression or a msg (the forms are one message, which msgPlural marks), as in ${EXAMPLE}`, { cause });
    }

    if (forms.has(name)) {
      throw new Error(`The form ${name} of msgPlural is written more than once`, { cause });
    }

    forms.set(name, { label: CATEGORIES.includes(name) ? name : `=${name}`, text });
  }

  if (!forms.has('other')) {
    throw new Error(`msgPlural has no form other, the one of the numbers no other form is for: add it, as in ${EXAMPLE}`, { cause: span });
  }

  const read = [...forms.values()];
  if (read.every(({ text }) => !readLiteral(text).parts.join(''))) {
    throw new Error(`A msgPlural has no text to translate: write the words of the message in its forms, as in ${EXAMPLE}`, { cause: span });
  }

  return read;
}

/**
 * Lists the forms in the order the message of the catalogs writes them, the one of a `@plural`: the exact numbers as the code
 * writes them, then the categories.
 *
 * @param forms - The forms.
 * @returns The forms, in that order.
 */
export function orderPluralForms(forms: readonly PluralForm[]): PluralForm[] {
  return forms.toSorted((a, b) => CATEGORIES.indexOf(a.label) - CATEGORIES.indexOf(b.label));
}

/**
 * Reads the name of a property, when the code writes it.
 *
 * @param name - The name.
 * @param typescript - TypeScript.
 * @returns The name, `undefined` for a computed one.
 */
function readName(name: PropertyName, typescript: ExtensionTypescript): string | undefined {
  return typescript.isIdentifier(name) || typescript.isStringLiteral(name) || typescript.isNumericLiteral(name) ? name.text : undefined;
}
