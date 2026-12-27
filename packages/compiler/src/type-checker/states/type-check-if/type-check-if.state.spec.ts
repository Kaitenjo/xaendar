import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import { IfNode } from '../../../parser/types/nodes/if-node.type';
import { checkWith } from '../../../testing/utils/check-with/check-with.utils';
import { TypeCheckContext } from '../../models/context/context';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { typeCheckIf } from './type-check-if.state';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as IfNode;
const processNode: ProcessNode = () => [{ text: 'child;' }];
const run = (template: string) => typeCheckIf(parse(template), processNode, new TypeCheckContext()).map(l => l.text);

describe('typeCheckIf', () => {
  it('emits a single if block', () => {
    expect(run('@if (a) { <b></b> }')).toEqual(['if (root.a) {', '  child;', '}']);
  });

  it('declares the element refs of each branch at its start, in a scope of its own, so that two branches can declare the same name', () => {
    expect(run('@if (a) { <input #field /> } @else if (b) { <p #text></p> } @else { <select #field /> }')).toEqual([
      'if (root.a) {',
      '  let field!: (globalThis.HTMLElementTagNameMap extends { \'input\': infer Type } ? Type : globalThis.HTMLElement);',
      '  child;',
      '}',
      'else if (root.b) {',
      '  let text!: (globalThis.HTMLElementTagNameMap extends { \'p\': infer Type } ? Type : globalThis.HTMLElement);',
      '  child;',
      '}',
      'else {',
      '  let field!: (globalThis.HTMLElementTagNameMap extends { \'select\': infer Type } ? Type : globalThis.HTMLElement);',
      '  child;',
      '}'
    ]);
  });

  it('reads the signals the conditions call through constants declared before the chain, in its conditions and in its branches', () => {
    const context = new TypeCheckContext();
    context.addSignalClassField('user');
    context.addSignalClassField('count');
    // The children read the signals as the nodes of the branches do
    const readSignals: ProcessNode = (_node, branchContext) => [{ text: `${branchContext.getNarrowedSignal('user')} ${branchContext.getNarrowedSignal('count')};` }];

    expect(typeCheckIf(parse('@if (user()) { <b></b> } @else if (count() > 1) { <i></i> } @else { <u></u> }'), readSignals, context).map(l => l.text)).toEqual([
      'const __if0_user = root.user();',
      'const __if0_count = root.count();',
      'if ((root.user(), __if0_user)) {',
      '  __if0_user __if0_count;',
      '}',
      'else if ((root.count(), __if0_count) > 1) {',
      '  __if0_user __if0_count;',
      '}',
      'else {',
      '  __if0_user __if0_count;',
      '}'
    ]);
  });

  it('emits else if and else blocks', () => {
    expect(run('@if (a) { <b></b> } @else if (b) { <i></i> } @else { <u></u> }')).toEqual([
      'if (root.a) {',
      '  child;',
      '}',
      'else if (root.b) {',
      '  child;',
      '}',
      'else {',
      '  child;',
      '}'
    ]);
  });

  describe('narrowing', () => {
    const members = `
      user!: import('@xaendar/core').InputSignal<{ name: string, address: { city: string } | null } | null>;
      shape!: import('@xaendar/core').InputSignal<{ kind: 'circle', radius: number } | { kind: 'square', side: number } | null>;
      index!: import('@xaendar/core').InputSignal<number | null>;
      rows!: import('@xaendar/core').InputSignal<({ name: string } | null)[]>;
      items!: import('@xaendar/core').InputSignal<string[]>;
      show!: (text: string) => void;
      isAddress!: (value: unknown) => value is { city: string };
    `;
    const check = async (template: string) => (await checkWith([], template, { members })).diagnostics.map(({ message, span }) => [message, span && template.slice(span.start, span.end)]);

    it.each([
      ['in a @for', '@if (user()?.address) { @for (item of items(); track item) { <p>{ user().address.city + user()?.address.city + (user()).address.city }</p> } }'],
      ['after a @for', '@if (user()?.address) { @for (item of items(); track item) { { item } } { user().address.city } }'],
      ['in a listener in a @for', '@if (user()?.address) { @for (item of items(); track item) { <button (click)="show(user().address.city)"></button> } }'],
      ['an operand of the condition', '@if (user() && user().address) { @for (item of items(); track item) { { user().address.city } } }'],
      ['the element of a list', '@if (index() !== null && rows()[index()]) { @for (item of items(); track item) { { rows()[index()].name } } }'],
      ['the argument of a type guard', '@if (isAddress(user()?.address)) { { user().name + user().address.city } }'],
      ['the discriminant of a @switch', '@if (shape()) { @switch ((shape().kind)) { @case (\'circle\') { { shape().radius } } @default { { shape().side } } } }'],
      ['the discriminant of an exhaustive @switch', '@if (shape()) { @switch (shape().kind) { @case (\'circle\') { { shape().radius } } @case (\'square\') { { shape().side } } @default never; } }']
    ])('keeps what the condition tells of the value of a signal: %s', async (_case, template) => {
      expect(await check(template)).toEqual([]);
    });

    it('reports what the condition does not tell, naming the signal as the template does', async () => {
      expect(await check('@if (user()) { @for (item of items(); track item) { { user().address.city } } } @else { { user().name } }')).toEqual([
        ['\'user().address\' is possibly \'null\'.', 'user().address'],
        ['\'user()\' is possibly \'null\'.', 'user()']
      ]);
    });
  });
});
