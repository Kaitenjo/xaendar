import type { ExtensionTypescript } from '@xaendar/compiler/extension';
import type { CallExpression, SourceFile } from 'typescript';
import { MESSAGE_ID } from '../../constants/message-id.constant';
import type { MsgOptionsRead } from '../../types/msg-options.type';

/**
 * The options `msg` reads.
 */
const KNOWN = ['id', 'meaning', 'description'];

/**
 * An example of the call, which the errors give.
 */
const EXAMPLE = "msg({ id: 'home.greeting', meaning: 'title', description: 'Shown after the login' })`Hello, ${name}!`";

/**
 * Reads the options of the call ``msg({ id, meaning, description })`…` ``: an object literal whose properties are written
 * with a name and a text, which the build reads without running the code (no spread, computed name, shorthand, variable or
 * expression).
 *
 * @param call - The call, the tag of a template literal.
 * @param source - The module.
 * @param typescript - TypeScript, given by the tool.
 * @returns The options.
 * @throws If the call has no single object literal for argument, an option is not one of `id`, `meaning` and `description`,
 *   is written twice, or is not a non-empty text written in the code; or the id has a character the catalogs do not allow.
 */
export function readMsgOptions(call: CallExpression, source: SourceFile, typescript: ExtensionTypescript): MsgOptionsRead {
  const span = { start: call.getStart(source), end: call.end };
  const [argument] = call.arguments;
  if (call.arguments.length !== 1 || !typescript.isObjectLiteralExpression(argument)) {
    throw new Error(`msg takes the options of the message as one object literal: write ${EXAMPLE}`, { cause: span });
  }

  const options: { -readonly [Key in keyof MsgOptionsRead]: string } = {};
  for (let i = 0; i < argument.properties.length; i++) {
    const property = argument.properties[i];
    const propertySpan = { start: property.getStart(source), end: property.end };
    if (!typescript.isPropertyAssignment(property) || !(typescript.isIdentifier(property.name) || typescript.isStringLiteral(property.name))) {
      throw new Error(`The options of msg are written as name: 'text', with no spread, shorthand, method or computed name: the build reads them without running the code, as in ${EXAMPLE}`, { cause: propertySpan });
    }

    const name = property.name.text;
    if (!KNOWN.includes(name)) {
      throw new Error(`msg reads no option "${name}": its options are ${KNOWN.join(', ')}, as in ${EXAMPLE}`, { cause: propertySpan });
    }

    const { initializer } = property;
    if (!typescript.isStringLiteral(initializer) && !typescript.isNoSubstitutionTemplateLiteral(initializer)) {
      throw new Error(`The option ${name} of msg is a text written in the code, 'like this', not a variable or an expression: the build reads it without running the code, as in ${EXAMPLE}`, { cause: propertySpan });
    }

    if (Object.hasOwn(options, name)) {
      throw new Error(`The option ${name} of msg is written more than once`, { cause: propertySpan });
    }

    if (!initializer.text) {
      throw new Error(`The option ${name} of msg is an empty text: give it one, or leave it out`, { cause: propertySpan });
    }

    if (name === 'id' && !MESSAGE_ID.test(initializer.text)) {
      throw new Error(`"${initializer.text}" is not a valid id of a message: write it with letters, digits and _ . : - only, as in ${EXAMPLE}`, { cause: propertySpan });
    }

    options[name as keyof MsgOptionsRead] = initializer.text;
  }

  return options;
}
