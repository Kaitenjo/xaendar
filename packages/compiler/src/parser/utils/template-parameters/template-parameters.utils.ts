import { createScanner, isFunctionDeclaration, isIdentifier, LanguageVariant, ScriptTarget, SyntaxKind, type NodeArray, type ParameterDeclaration, type SourceFile } from 'typescript';
import type { Span } from '../../../types/span.type';
import type { TemplateParameterNode } from '../../types/nodes/template-parameter-node.type';
import { assertNestingDepth, parseTemplateCode, validateExpression } from '../expression-validator/expression-validator';
import { assertDeclaredName } from '../identifier/identifier.utils';

/**
 * Text the parameters are prefixed with to be parsed as the ones of a function, followed by `) {}`.
 */
const FUNCTION_PREFIX = 'function __template(';

/**
 * Parses the parameters of a template, e.g. `item: Item, index: number` in `<template row(item: Item, index: number)>`,
 * as the ones of a function: each one is a name followed by its type, which may be any type, imported ones included.
 * A parameter may be optional (`count?: number`), or have a default value, with its type (`dense: boolean = false`) or
 * typed by the value (`dense = false`): its argument may then be left out, so only the last parameters may be so.
 * A parameter may also be written without type (`item`): the type-check gives it the type of the argument the
 * component reading the template from its content renders it with, and reports it where no component does.
 * The types are not validated here: the type-check reports their errors.
 *
 * @example
 * parseTemplateParameters('item: Item', 20, 'row');  // [{ name: 'item', nameSpan: { start: 20, end: 24 }, type: 'Item', typeSpan: { start: 26, end: 30 } }]
 *
 * @param text - The text of the parameters, without the parentheses enclosing them.
 * @param offset - The offset of the template the text starts at.
 * @param template - The name of the template, used in the error messages.
 * @returns The parameters, with their spans in the template.
 * @throws If the text is not a list of parameters, or a parameter destructures its value, is a rest parameter, is
 *   both optional and with a default value, has a modifier, is optional without a type or has a colon without a type,
 *   is required after an optional one or one with a default value, its type nests more nodes than an expression may,
 *   its default value is not a valid expression, or its name is not valid or is declared twice.
 */
export function parseTemplateParameters(text: string, offset: number, template: string): TemplateParameterNode[] {
  const sourceFile = parseTemplateCode(FUNCTION_PREFIX, text, ') {}', offset);
  const declaration = sourceFile.statements[0];

  if (sourceFile.statements.length !== 1 || !isFunctionDeclaration(declaration) || !isParameterList(sourceFile, declaration.parameters, FUNCTION_PREFIX.length + text.length)) {
    throw new Error(`The parameters of a template are declared like the ones of a function, each one with its type, e.g. <template ${template}(item: Item, index: number)>`, { cause: toTemplateSpan(offset, FUNCTION_PREFIX.length, FUNCTION_PREFIX.length + text.length) });
  }

  const parameters = new Array<TemplateParameterNode>();
  const names = new Set<string>();
  // The parameter after which the arguments may be left out, the first optional one or with a default value
  let omittable: ParameterDeclaration | undefined;
  for (let i = 0; i < declaration.parameters.length; i++) {
    const parameter = declaration.parameters[i];
    const { name, type, dotDotDotToken, questionToken, initializer, modifiers } = parameter;

    if (!isIdentifier(name)) {
      throw invalidParameter(parameter, sourceFile, template, offset, 'cannot destructure its value: name it, and read its properties in the content of the template');
    }

    if (dotDotDotToken) {
      throw invalidParameter(parameter, sourceFile, template, offset, 'cannot be a rest parameter: a template takes a fixed number of arguments');
    }

    if (questionToken && initializer) {
      throw invalidParameter(parameter, sourceFile, template, offset, 'cannot be both optional and with a default value: the default value already makes it optional');
    }

    if (modifiers?.length) {
      throw invalidParameter(parameter, sourceFile, template, offset, 'cannot have modifiers or decorators');
    }

    // A written type is empty when only its `:` is
    const typed = type?.getWidth(sourceFile) ? type : undefined;
    if (!typed && (type || questionToken)) {
      throw invalidParameter(parameter, sourceFile, template, offset, questionToken ? `needs a type, e.g. ${name.text}?: string` : `needs a type after its colon, e.g. ${name.text}: string`);
    }

    if (questionToken || initializer) {
      omittable ??= parameter;
    } else if (omittable) {
      throw invalidParameter(parameter, sourceFile, template, offset, `must be optional or have a default value, as '${omittable.getText(sourceFile)}' before it: a @render leaves out only the last arguments`);
    }

    const nameSpan = toTemplateSpan(offset, name.getStart(sourceFile), name.getEnd());
    assertDeclaredName(name.text, nameSpan, 'parameter');
    if (names.has(name.text)) {
      throw new Error(`Template "${template}" declares the parameter "${name.text}" more than once`, { cause: nameSpan });
    }

    names.add(name.text);
    const node: TemplateParameterNode = { name: name.text, nameSpan };
    if (typed) {
      // Nested deeper than an expression may be, the type would exhaust the stack of the type-check
      assertNestingDepth(typed, offset);
      node.type = typed.getText(sourceFile);
      node.typeSpan = toTemplateSpan(offset, typed.getStart(sourceFile), typed.getEnd());
    }

    if (questionToken) {
      node.optional = true;
    }

    if (initializer) {
      const { start } = toTemplateSpan(offset, initializer.getStart(sourceFile), initializer.getEnd());
      node.initializer = validateExpression(initializer.getText(sourceFile), start).node;
    }

    parameters.push(node);
  }

  return parameters;
}

/**
 * Tells whether the parameters of a function were parsed from a well-formed list, ending where expected: TypeScript
 * recovers from a missing or a doubled comma, or a `;` between two parameters, which the list cannot hold.
 *
 * @param sourceFile - The source file of the function.
 * @param parameters - The parameters of the function.
 * @param end - The offset the list is expected to end at, before the `)` closing it.
 * @returns `true` if a single comma separates each parameter from the next one, a comma can only trail the last one,
 *   and only whitespace and comments surround them up to `end`.
 */
function isParameterList(sourceFile: SourceFile, parameters: NodeArray<ParameterDeclaration>, end: number): boolean {
  let start = FUNCTION_PREFIX.length;
  for (let i = 0; i < parameters.length; i++) {
    if (countCommas(sourceFile.text, start, parameters[i].getStart(sourceFile)) !== (i ? 1 : 0)) {
      return false;
    }

    start = parameters[i].getEnd();
  }

  const trailing = countCommas(sourceFile.text, start, end);
  return trailing === 0 || (trailing === 1 && !!parameters.length);
}

/**
 * Counts the commas in a part of a text holding only commas, whitespace and comments.
 *
 * @param text - The text.
 * @param start - The offset the part starts at.
 * @param end - The offset the part ends at, excluded.
 * @returns The number of commas, `undefined` if the part holds anything else.
 */
function countCommas(text: string, start: number, end: number): number | undefined {
  const scanner = createScanner(ScriptTarget.ESNext, true, LanguageVariant.Standard, text.slice(start, end));
  let commas = 0;
  for (let token = scanner.scan(); token !== SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token !== SyntaxKind.CommaToken) {
      return undefined;
    }

    commas++;
  }

  return commas;
}

/**
 * Maps a range of the source file holding the parameters onto the template.
 *
 * @param offset - The offset of the template the parameters start at.
 * @param start - Where the range starts in the source file.
 * @param end - Where the range ends in the source file.
 * @returns The span of the range in the template.
 */
function toTemplateSpan(offset: number, start: number, end: number): Span {
  return { start: offset + start - FUNCTION_PREFIX.length, end: offset + end - FUNCTION_PREFIX.length };
}

/**
 * Creates the error of a parameter of a template that cannot be declared as written.
 *
 * @param parameter - The parameter.
 * @param sourceFile - The source file holding the parameters.
 * @param template - The name of the template.
 * @param offset - The offset of the template the parameters start at.
 * @param reason - Why the parameter cannot be declared, e.g. `cannot have modifiers or decorators`.
 * @returns The error, spanning the parameter.
 */
function invalidParameter(parameter: ParameterDeclaration, sourceFile: SourceFile, template: string, offset: number, reason: string): Error {
  return new Error(`The parameter '${parameter.getText(sourceFile)}' of template "${template}" ${reason}`, { cause: toTemplateSpan(offset, parameter.getStart(sourceFile), parameter.getEnd()) });
}
