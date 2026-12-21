import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import { EventToken } from '../../../lexer/types/tokens/event-token.type';
import type { Span } from '../../../types/span.type';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNodeType } from '../../types/node.enum';
import { getTemplateSpan } from '../../utils/expression-validator/expression-validator';
import { parseEvent } from './parse-event.state';

const runTokens = (tokens: Token[], template = '') => {
  const cursor = new ParserCursor(template, tokens);
  return parseEvent(cursor, () => undefined, cursor.peek() as EventToken);
};

// Skips the TAG_OPEN_NAME token so the cursor starts on the EVENT token
const run = (template: string) => runTokens(new Lexer(template).tokenize().slice(1), template);

describe('parseEvent', () => {
  it('parses an event without parameters', () => {
    const node = run('<div (click)="onClick()"></div>');
    expect(node).toMatchObject({ type: ASTNodeType.Event, name: 'click', handler: 'onClick', parameters: [] });
  });

  it('parses an event with parameters', () => {
    const node = run('<div (click)="onClick(a, b + 1)"></div>');
    expect(node.parameters.map(p => p.getText())).toEqual(['a', 'b + 1']);
  });

  it('parses the casts of the parameters, by the index of the parameter', () => {
    const template = '<div (click)="onClick($event as MouseEvent, a, b + 1 as number)"></div>';
    const node = run(template);

    expect(node.parameters.map(p => p.getText())).toEqual(['$event', 'a', 'b + 1']);
    expect(node.casts).toEqual(new Map([
      [0, { text: 'MouseEvent', span: { start: template.indexOf('MouseEvent'), end: template.indexOf(', a') } }],
      [2, { text: 'number', span: { start: template.indexOf('number'), end: template.indexOf(')"') } }]
    ]));
    expect(node.span.end).toBe(template.indexOf('></div>'));
  });

  it('parses an event without casts', () => {
    expect(run('<div (click)="onClick(a)"></div>')).not.toHaveProperty('casts');
  });

  it('reads the key of a key event, keeping the name as written', () => {
    expect(run('<input (keydown.Enter)="save()" />')).toMatchObject({ name: 'keydown.Enter', key: { event: 'keydown', key: 'enter', modifiers: 0 } });
    expect(run('<input (keyup.control.shift.z)="redo()" />')).toMatchObject({ key: { event: 'keyup', key: 'z', modifiers: 10 } });
    expect(run('<input (keydown.code.keyA)="select()" />').key).toEqual({ event: 'keydown', key: 'keya', modifiers: 0, code: true });
  });

  it('reads no key for any other event', () => {
    expect(run('<input (keydown)="press()" />')).not.toHaveProperty('key');
    expect(run('<x-a (done.x)="press()" />')).not.toHaveProperty('key');
  });

  it('throws for a key event naming no key or a modifier that does not exist, on the name', () => {
    const template = '<input (keydown.ctrl.s)="save()" />';
    let error: Error | undefined;
    try {
      run(template);
    } catch (thrown) {
      error = thrown as Error;
    }

    expect(error?.message).toBe('"ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code');
    expect(error?.cause).toEqual({ start: template.indexOf('keydown'), end: template.indexOf(')=') });
    expect(() => run('<input (keydown.)="save()" />')).toThrow('The key event "keydown." names no key: write it after the last dot, e.g. keydown.enter');
  });

  it('throws for an event name holding a character no name can hold, on the character', () => {
    const template = '<x-a (a\\b)="press()" />';
    let error: Error | undefined;
    try {
      run(template);
    } catch (thrown) {
      error = thrown as Error;
    }

    expect(error?.message).toBe('\'\\\' cannot be part of an event name');
    expect(error?.cause).toEqual({ start: template.indexOf('\\'), end: template.indexOf('\\') + 1 });
  });

  it('reads any key of a key event, the ones no name can hold included', () => {
    expect(run('<input (keydown.\\)="press()" />').key).toEqual({ event: 'keydown', key: '\\', modifiers: 0 });
    expect(run('<input (keydown.<)="press()" />').key).toEqual({ event: 'keydown', key: '<', modifiers: 0 });
  });

  it.each([
    ['a.', 'Identifier expected.', { start: 14, end: 14 }],
    ['a++', '\'++\' and \'--\' are not allowed', { start: 12, end: 15 }]
  ])('throws for the handler %s the generators could not write, where it is written', (handler, message, cause) => {
    expect(() => run(`<a (click)="${handler}(1)">`)).toThrow(expect.objectContaining({ message: expect.stringContaining(message), cause }));
  });

  it('reads a handler named like a reserved word as a member, throwing where it is written', () => {
    expect(run('<a (click)="delete(1)">').handler).toBe('delete');
    expect(run('<a (click)="delete!.run(1)">').handler).toBe('delete!.run');
    expect(run('<a (click)="delete/*row*/.run(1)">').handler).toBe('delete/*row*/.run');
    expect(run('<a (click)="/*row*/delete(1)">').handler).toBe('/*row*/delete');
    expect(() => run('<a (click)="delete.(1)">')).toThrow(expect.objectContaining({ message: expect.stringContaining('Identifier expected.'), cause: { start: 19, end: 19 } }));
  });

  it.each([
    ['delete.run++', '\'++\' and \'--\' are not allowed inside template expressions: they assign.', { start: 12, end: 24 }],
    ['/*row*/delete.run++', '\'++\' and \'--\' are not allowed inside template expressions: they assign.', { start: 12, end: 31 }],
    ['delete.run<a>', '\'ExpressionWithTypeArguments\' is not allowed inside template expressions.', { start: 12, end: 25 }],
    ['delete?.run`a`', 'An optional chain cannot tag a template literal, e.g. a?.b`text`.', { start: 12, end: 26 }],
    ['delete`', '\'delete`\' is not a valid expression: Unterminated template literal.', { start: 19, end: 19 }],
    ['delete[]', '\'delete[]\' is not a valid expression: An element access expression should take an argument.', { start: 19, end: 19 }],
    ['delete.run/**/save', '\'delete.run/**/save\' must be a single expression, got \'/**/save\' after \'delete.run\'.', { start: 22, end: 30 }]
  ])('throws for the handler %s headed by a reserved word inside the handler, quoting it as written: its receiver is not', (handler, message, cause) => {
    expect(() => run(`<a (click)="${handler}(1)">`)).toThrow(expect.objectContaining({ message, cause }));
  });

  it.each([
    ['this', 'this.save', { start: 12, end: 16 }],
    ['this', 'this', { start: 12, end: 16 }],
    ['this', 'this[0]', { start: 12, end: 16 }],
    ['super', 'super.save', { start: 12, end: 17 }],
    ['super', 'super', { start: 12, end: 17 }],
    ['super', 'super?.save', { start: 12, end: 17 }],
    ['super', 'super!.save', { start: 12, end: 17 }],
    ['super', '/*base*/super.save', { start: 20, end: 25 }],
    ['super', 'super/*base*/.save', { start: 12, end: 17 }],
    ['this', 'this/*host*/.save', { start: 12, end: 16 }]
  ])('rejects %s heading a handler, where it is written: it read a member named so', (keyword, handler, cause) => {
    expect(() => run(`<a (click)="${handler}(1)">`)).toThrow(expect.objectContaining({
      message: `'${keyword}' is not written in templates, which read the members of the component by their name, e.g. { label } or (click)="save()".`,
      cause
    }));
  });

  it('reads a handler that does not start with a name as the expression it is, an operator before a reserved word reading no member', () => {
    expect(run('<a (click)="!save(1)">').handler).toBe('!save');
    expect(run('<a (click)="-item.count(1)">').handler).toBe('-item.count');
    expect(() => run('<a (click)="!delete(1)">')).toThrow('\'!delete\' misses an expression.');
    expect(() => run('<a (click)="delete/*row*/item.run(1)">')).toThrow('\'DeleteExpression\' is not allowed inside template expressions.');
  });

  it('throws when the event is not followed by a handler', () => {
    expect(() => runTokens([{ type: TokenType.EVENT, parts: ['click'], span: { start: 0, end: 5 } }])).toThrow('Invalid event format for click');
  });

  it('locates the event name, the handler and the parameters in the template', () => {
    const template = '<a (click)="cart.save(item, $event)">';
    const node = run(template);
    const textOf = (template: string, span: Span | undefined) => span && template.slice(span.start, span.end);

    expect(textOf(template, node.nameSpan)).toBe('click');
    expect(textOf(template, node.handlerSpan)).toBe('cart.save');
    expect(node.parameters.map(parameter => textOf(template, getTemplateSpan(parameter)))).toEqual(['item', '$event']);
  });
});
