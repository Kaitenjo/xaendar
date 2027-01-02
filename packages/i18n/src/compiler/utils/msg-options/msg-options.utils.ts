import type { ExtensionTypescript, Span } from '@xaendar/compiler/extension';
import type { Expression, SourceFile } from 'typescript';
import { MESSAGE_ID } from '../../constants/message-id.constant';
import type { MsgFunction } from '../../types/msg-function.type';
import type { MsgOptionsRead } from '../../types/msg-options.type';

/**
 * The options `msg` and `msgPlural` read.
 */
const KNOWN = ['id', 'meaning', 'description'];

/**
 * An example of the call of each function, which the errors give.
 */
const EXAMPLES: Readonly<Record<MsgFunction, string>> = {
  msg: "msg({ id: 'home.greeting', meaning: 'title', description: 'Shown after the login' })`Hello, ${name}!`",
  msgPlural: "msgPlural(count, { one: `${count} file`, other: `${count} files` }, { id: 'home.files', meaning: 'title', description: 'Shown after the login' })"
};

/**
 * Reads the options of a message, `{ id, meaning, description }` of ``msg({ … })`…` `` or of `msgPlural(count, forms, { … })`: an object literal whose properties are written
 * with a name and a text, which the build reads without running the code (no spread, computed name, shorthand, variable or
 * expression).
 *
 * @param argument - The options, `undefined` for a call with none or with more arguments than it takes.
 * @param span - The span of the call.
 * @param name - The function called.
 * @param source - The module.
 * @param typescript - TypeScript, given by the tool.
 * @returns The options.
 * @throws If the options are no object literal, an option is not one of `id`, `meaning` and `description`,
 *   is written twice, or is not a non-empty text written in the code; or the id has a character the catalogs do not allow.
 */
export function readMsgOptions(argument: Expression | undefined, span: Span, name: MsgFunction, source: SourceFile, typescript: ExtensionTypescript): MsgOptionsRead {
  const example = EXAMPLES[name];
  if (!argument || !typescript.isObjectLiteralExpression(argument)) {
    throw new Error(`${name} takes the options of the message as one object literal: write ${example}`, { cause: span });
  }

  const options: { -readonly [Key in keyof MsgOptionsRead]: string } = {};
  for (let i = 0; i < argument.properties.length; i++) {
    const property = argument.properties[i];
    const propertySpan = { start: property.getStart(source), end: property.end };
    if (!typescript.isPropertyAssignment(property) || !(typescript.isIdentifier(property.name) || typescript.isStringLiteral(property.name))) {
      throw new Error(`The options of ${name} are written as name: 'text', with no spread, shorthand, method or computed name: the build reads them without running the code, as in ${example}`, { cause: propertySpan });
    }

    const option = property.name.text;
    if (!KNOWN.includes(option)) {
      throw new Error(`${name} reads no option "${option}": its options are ${KNOWN.join(', ')}, as in ${example}`, { cause: propertySpan });
    }

    const { initializer } = property;
    if (!typescript.isStringLiteral(initializer) && !typescript.isNoSubstitutionTemplateLiteral(initializer)) {
      throw new Error(`The option ${option} of ${name} is a text written in the code, 'like this', not a variable or an expression: the build reads it without running the code, as in ${example}`, { cause: propertySpan });
    }

    if (Object.hasOwn(options, option)) {
      throw new Error(`The option ${option} of ${name} is written more than once`, { cause: propertySpan });
    }

    if (!initializer.text) {
      throw new Error(`The option ${option} of ${name} is an empty text: give it one, or leave it out`, { cause: propertySpan });
    }

    if (option === 'id' && !MESSAGE_ID.test(initializer.text)) {
      throw new Error(`"${initializer.text}" is not a valid id of a message: write it with letters, digits and _ . : - only, as in ${example}`, { cause: propertySpan });
    }

    options[option as keyof MsgOptionsRead] = initializer.text;
  }

  return options;
}
