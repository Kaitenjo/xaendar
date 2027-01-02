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
      text!: import('@xaendar/core').InputSignal<string | undefined>;
      tags!: import('@xaendar/core').InputSignal<string[] | undefined>;
      service!: string | undefined;
      flag!: boolean;
      rows!: import('@xaendar/core').InputSignal<({ name: string } | null)[]>;
      items!: import('@xaendar/core').InputSignal<string[]>;
      show!: (text: string) => void;
      isAddress!: (value: unknown) => value is { city: string };
      store!: { user: import('@xaendar/core').InputSignal<{ name: string, save: () => void } | null>, shape: () => { kind: 'circle', radius: number } | { kind: 'square', side: number } };
      maybe?: { user: () => { name: string } | null };
      either!: { ok: true, value: () => number | null } | { ok: false };
      alias = this.store.user;
    `;
    const check = async (template: string) => (await checkWith([], template, { members })).diagnostics.map(({ message, span }) => [message, span && template.slice(span.start, span.end)]);

    it.each([
      ['of a service', '@if (store.user()) { @for (item of items(); track item) { { store.user().name } } <b (click)="store.user().save()"></b> }'],
      ['of a service, in the @else of its negation', '@if (!store.user()) { a } @else if (index() === null) { { store.user().name } } @else { { store.user().name } }'],
      ['of a service that may be missing', '@if (maybe && maybe.user()) { { maybe.user().name } }'],
      ['of a service, in a conditional binding', '<p @if (store.user()) { title="{ store.user().name }" }></p>'],
      ['of a field holding the one of a service', '@if (alias()) { { alias().name } }'],
      ['of a variable of the template', '@let s = store; @if (s.user()) { { s.user().name } }'],
      ['of one type of a union', '@if (either.ok && either.value()) { { either.value().toFixed() } }'],
      ['the discriminant of a @switch of its own', '@switch (shape()?.kind) { @case (\'circle\') { { shape().radius } } @case (\'square\') { { shape().side } } }'],
      ['the discriminant of a @switch of a service', '@switch (store.shape().kind) { @case (\'circle\') { { store.shape().radius } } @case (\'square\') { { store.shape().side } } @default never; }'],
      ['the discriminant of a @switch in a tag', '<p @switch (store.shape().kind) { @case (\'circle\') { title="{ store.shape().radius }" } @default { title="{ store.shape().side }" } }></p>'],
      ['the value of a @switch', '@switch (user()) { @case (null) { a } @default { { user().name } } }'],
      ['one expression', '<p title="{ user() ? user().name : null }" class.a="{ store.user() && store.user().name }">{ !user() || user().name }{ store.user()\n ? store.user().name : 1 }</p>'],
      ['the arguments of a listener', '<button (click)="show(user() ? user().name : \'\')"></button>'],
      ['the iterable of a @for', '@for (tag of tags() ? tags() : []; track tag) { { tag.trim() } }'],
      ['in a @for', '@if (user()?.address) { @for (item of items(); track item) { <p>{ user().address.city + user()?.address.city + (user()).address.city }</p> } }'],
      ['after a @for', '@if (user()?.address) { @for (item of items(); track item) { { item } } { user().address.city } }'],
      ['in a listener in a @for', '@if (user()?.address) { @for (item of items(); track item) { <button (click)="show(user().address.city)"></button> } }'],
      ['an operand of the condition', '@if (user() && user().address) { @for (item of items(); track item) { { user().address.city } } }'],
      ['the element of a list', '@if (index() !== null && rows()[index()]) { @for (item of items(); track item) { { rows()[index()].name } } }'],
      ['the argument of a type guard', '@if (isAddress(user()?.address)) { { user().name + user().address.city } }'],
      ['the discriminant of a @switch', '@if (shape()) { @switch ((shape().kind)) { @case (\'circle\') { { shape().radius } } @default { { shape().side } } } }'],
      ['the discriminant of an exhaustive @switch', '@if (shape()) { @switch (shape().kind) { @case (\'circle\') { { shape().radius } } @case (\'square\') { { shape().side } } @default never; } }'],
      ['an optional call', '@if (text()?.trim()) { @for (item of items(); track item) { { text().length } } { text().length } }'],
      ['an optional call, in the @else of its negation', '@if (!text()?.trim()) { a } @else { { text().length } }'],
      ['an optional call, an operand of the condition', '@if (text()?.trim() && text().length) { a }'],
      ['an optional call in parentheses, with others after it', '@if ((tags()?.at(0)?.trim().toUpperCase())) { @for (tag of tags(); track tag) { { tag } } }'],
      ['an optional call, in a conditional binding', '<p @if (text()?.trim()) { title="{ text().length }" }></p>'],
      ['an optional call on a member', '@if (user()?.address?.city.trim()) { @for (item of items(); track item) { { user().address.city } } }'],
      ['an optional call on a member the condition around it tells', '@if (user()?.address) { @for (item of items(); track item) { @if (user().address.city?.trim()) { { user().address.city } } } }'],
      ['an optional call given another signal', '@if (index() !== null && tags()?.at(index())) { { tags().length } }'],
      ['an optional call on a member that is no signal, given one', '@if (index() !== null && service?.at(index())) { { service.length } }'],
      ['an optional call compared, or followed by a member', '@if (text()?.trim() === \'a\' || text()?.trim().length) { { text().length } }'],
      ['two members, one after ??', '@if (user()?.address ?? user()?.name) { @for (item of items(); track item) { { user().name } } { user().name } }'],
      ['members after ??, in parentheses, negated and among other operands', '@if (index() !== null && !!((user()?.address?.city) ?? user()?.name)) { { user().name } }'],
      ['members after ??, before an operand they tell something to', '@if (flag || ((user()?.address ?? user()?.name) && user().name)) { a }'],
      ['members after ??, in the condition of a choice', '@if (user() || flag) { { (user()?.address ?? user()?.name) ? user().name : 1 } }'],
      ['members after ??, in an @else if', '@if (flag) { a } @else if (user()?.address ?? user()?.name) { { user().name } }'],
      ['a member of an optional chain in parentheses', '@if ((user()?.address)?.city) { @for (item of items(); track item) { { user().name } } }'],
      ['an optional call on an optional chain in parentheses', '@if ((tags()?.at(0))?.trim()) { { tags().length } }'],
      ['an element of an optional chain in parentheses, read with another signal', '@if (index() !== null && (tags()?.slice(1))?.[index()]) { { tags().length } }']
    ])('keeps what the condition tells of the value of a signal: %s', async (_case, template) => {
      expect(await check(template)).toEqual([]);
    });

    it.each([
      ['{ user()?.address.city.trim() }'],
      ['{ user()?.address.city ?? \'none\' }'],
      ['{ show((user()?.address.city)?.trim() ?? \'none\') }'],
      ['<p title="{ !user()?.address.city.trim() }"></p>']
    ])('keeps in a @for what the condition tells of an optional chain that is no condition itself: %s', async content => {
      expect(await check(`@if (user()?.address) { @for (item of items(); track item) { ${content} } }`)).toEqual([]);
    });

    it('reports what the condition does not tell, naming the signal as the template does', async () => {
      expect(await check('@if (user()) { @for (item of items(); track item) { { user().address.city } } } @else { { user().name } }')).toEqual([
        ['\'user().address\' is possibly \'null\'.', 'user().address'],
        ['\'user()\' is possibly \'null\'.', 'user()']
      ]);
    });
  });
});
