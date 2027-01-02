import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../../internals/src/testing/time-growth.testing';
import { getExpressionContext } from './expression-context.utils';

const PLACEHOLDER = '__xaendarCompletion__';

/**
 * Returns the expression context at the `|` marking the offset of a template, as `kind@start-end: source`.
 */
const contextOf = (template: string) => {
  const context = getExpressionContext(template.replace('|', ''), template.indexOf('|'));
  return context && `${context.kind}@${context.span.start}-${context.span.end}: ${context.source.replaceAll(PLACEHOLDER, 'P')}`;
};

describe('getExpressionContext', () => {
  it('finds the start of the identifier in linear time, after a long run of identifier characters', () => {
    const name = 'a'.repeat(50_000);

    expect(contextOf(`<b>{ ${name} + $b_1|</b>`)).toBe(`interpolation@${name.length + 8}-${name.length + 12}: <b>{ ${name} + $b_1 }</b>`);
    expect(contextOf(`<b>{ ${name}|</b>`)).toBe(`interpolation@5-${name.length + 5}: <b>{ ${name} }</b>`);
    expect(isLinear(name => contextOf(`<b>{ ${name} + $b_1|</b>`), 6_250, length => 'a'.repeat(length))).toBe(true);
    expect(isLinear(name => contextOf(`<b>{ ${name}|</b>`), 6_250, length => 'a'.repeat(length))).toBe(true);
  });

  it.each([
    ['nothing written yet', '<b>{|</b>', 'interpolation@4-4: <b>{P }</b>'],
    ['nothing written in a closed interpolation', '<b>{ | }</b>', 'interpolation@5-5: <b>{ P }</b>'],
    ['a partial identifier', '<b>{ ti|</b>', 'interpolation@5-7: <b>{ ti }</b>'],
    ['a member after a dot', '<b>{ item.| }</b>', 'interpolation@10-10: <b>{ item.P }</b>'],
    ['the rest of the expression dropped', '<b>{ ti|tle + 1 }</b>{ x }', 'interpolation@5-7: <b>{ ti }</b>{ x }'],
    ['the constructs left open closed', '<b>{ pick([a, { b: c(|</b>', 'interpolation@21-21: <b>{ pick([a, { b: c(P)}]) }</b>'],
    ['a substitution of a template literal', '<b>{ `a${ b| }` }</b>', 'interpolation@10-11: <b>{ `a${ b}` }</b>'],
    ['the braces and strings after the offset', '<b>{ a| + { b: \'}\' }.b }</b>', 'interpolation@5-6: <b>{ a }</b>'],
    ['an escaped quote after the offset', '<b>{ a| + \'\\\'}\' }</b>', 'interpolation@5-6: <b>{ a }</b>'],
    ['an escaped backtick after the offset', '<b>{ a| + `\\`}` }</b>', 'interpolation@5-6: <b>{ a }</b>'],
    ['the value of an attribute', '<b title="{ ti|"></b>', 'interpolation@12-14: <b title="{ ti }"></b>'],
    ['the value of an attribute of a directive', '<b @@tooltip(text="{ |")></b>', 'interpolation@21-21: <b @@tooltip(text="{ P }")></b>'],
    ['an interpolation after text', '<b>hello { |</b>', 'interpolation@11-11: <b>hello { P }</b>'],
    ['an interpolation starting the template', '{ |', 'interpolation@2-2: { P }'],
    ['a parenthesis closing nothing', '<b>{ a) + |</b>', 'interpolation@10-10: <b>{ a) + P }</b>'],
    ['the cast after the offset dropped', '<b>{ ti| as string }</b>', 'interpolation@5-7: <b>{ ti }</b>'],
    ['the first half of a conditional operator', '<b>{ busy() ? to| : \'x\' }</b>', 'interpolation@14-16: <b>{ busy() ? to : undefined }</b>'],
    ['nothing written after the ? of a conditional operator', '<b>{ busy() ? | }</b>', 'interpolation@14-14: <b>{ busy() ? P : undefined }</b>'],
    ['a conditional operator in a group', '<b>{ pick(busy() ? a : ok ? to|, b) }</b>', 'interpolation@28-30: <b>{ pick(busy() ? a : ok ? to : undefined) }</b>'],
    ['the second half of a conditional operator', '<b>{ busy() ? \'x\' : to| }</b>', 'interpolation@20-22: <b>{ busy() ? \'x\' : to }</b>'],
    ['the first half of a conditional operator in an attribute', '<b class.on="{ busy() ? to| : 1 }"></b>', 'interpolation@24-26: <b class.on="{ busy() ? to : undefined }"></b>']
  ])('closes an interpolation: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written yet', '<b (click)="|">x</b>', 'handler@12-12: <b (click)="P($event)">x</b>'],
    ['a partial name', '<b (click)="se|">x</b>', 'handler@12-14: <b (click)="se($event)">x</b>'],
    ['the arguments after the offset dropped', '<b (click)="se|lect($event)">x</b>', 'handler@12-14: <b (click)="se($event)">x</b>'],
    ['the event of a directive', '<b @@tooltip((shown)="|")>x</b>', 'handler@22-22: <b @@tooltip((shown)="P($event)")>x</b>'],
    ['nothing written after a dot', '<b (click)="busy.|">x</b>', 'handler@17-17: <b (click)="busy.P($event)">x</b>'],
    ['a partial name after a dot', '<b (click)="cart.items.se|">x</b>', 'handler@23-25: <b (click)="cart.items.se($event)">x</b>'],
    ['the dot of a call written already', '<b (click)="busy.|(true)">x</b>', 'handler@17-17: <b (click)="busy.P($event)">x</b>'],
    ['the member of a name beyond ASCII', '<b (click)="menù.ap|">x</b>', 'handler@17-19: <b (click)="menù.ap($event)">x</b>'],
    ['the member of $event', '<b (click)="$event.|">x</b>', 'handler@19-19: <b (click)="$event.P($event)">x</b>'],
    ['the member of a value that may be missing', '<b (click)="dialog?.|">x</b>', 'handler@20-20: <b (click)="dialog?.P($event)">x</b>'],
    ['the member of a value read by its key', '<b (click)="handlers[kind].|">x</b>', 'handler@27-27: <b (click)="handlers[kind].P($event)">x</b>'],
    ['the member of what a call returns', '<b (click)="dialog().cl|">x</b>', 'handler@21-23: <b (click)="dialog().cl($event)">x</b>'],
    ['the member of what a call with arguments returns', '<b (click)="find(a, \')\')?.items[0].|()">x</b>', 'handler@35-35: <b (click)="find(a, \')\')?.items[0].P($event)">x</b>']
  ])('closes the call of an event on its method: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written yet', '<b (click)="pick(|)">x</b>', 'argument@17-17: <b (click)="pick(P, $event)">x</b>'],
    ['nothing written in an unclosed call', '<b (click)="pick(|">x</b>', 'argument@17-17: <b (click)="pick(P, $event)">x</b>'],
    ['the beginning of $event', '<b (click)="pick($e|)">x</b>', 'argument@17-19: <b (click)="pick($e, $event)">x</b>'],
    ['a following argument', '<b (click)="pick(a, |)">x</b>', 'argument@20-20: <b (click)="pick(a, P, $event)">x</b>'],
    ['a call in an argument', '<b (click)="pick(fn(|)">x</b>', 'argument@20-20: <b (click)="pick(fn(P), $event)">x</b>'],
    ['an argument after a closed call', '<b (click)="pick(fn(a), |)">x</b>', 'argument@24-24: <b (click)="pick(fn(a), P, $event)">x</b>'],
    ['an argument after a cast', '<b (click)="pick(a as A, |)">x</b>', 'argument@25-25: <b (click)="pick(a as A, P, $event)">x</b>'],
    ['the first half of a conditional operator', '<b (click)="pick(busy() ? to| : 1)">x</b>', 'argument@26-28: <b (click)="pick(busy() ? to : undefined, $event)">x</b>'],
    ['the key of the method', '<b (click)="handlers[ki|]()">x</b>', 'argument@21-23: <b (click)="handlers[ki]($event)">x</b>'],
    ['the argument of a call before the last one', '<b (click)="find(ro|).go()">x</b>', 'argument@17-19: <b (click)="find(ro, $event)">x</b>'],
    ['the argument of a call after another', '<b (click)="find(a).go(b, ro|)">x</b>', 'argument@26-28: <b (click)="find(a).go(b, ro, $event)">x</b>'],
    ['the argument of a call in the key of the method', '<b (click)="handlers[find(ro|)]()">x</b>', 'argument@26-28: <b (click)="handlers[find(ro)]($event)">x</b>'],
    ['nothing written in the key of a member', '<b (click)="lists[|">x</b>', 'argument@18-18: <b (click)="lists[P]($event)">x</b>']
  ])('closes the arguments of the method of an event: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written in a @if without block', '@if (|', 'condition@5-5: @if (P) {}'],
    ['a partial identifier, the rest of the condition dropped', '@if (ti|tle && ok) {\n}', 'condition@5-7: @if (ti) {\n}'],
    ['the template after a condition without block', '@if (|)\n<p></p>', 'condition@5-5: @if (P) {}\n<p></p>'],
    ['a @else if', '@if (a) {\n} @else if (|', 'condition@22-22: @if (a) {\n} @else if (P) {}'],
    ['the iterable of a @for', '@for (item of |', 'condition@14-14: @for (item of P) {}'],
    ['the track of a @for', '@for (item of items; track |) {\n}', 'condition@27-27: @for (item of items; track P) {\n}'],
    ['the track of a @for without item', '@for (10; track |) {\n}', 'condition@16-16: @for (10; track P) {\n}'],
    ['a @switch', '@switch (|) {\n}', 'condition@9-9: @switch (P) {\n}'],
    ['the resources of an @await', '@await (user, po|', 'condition@14-16: @await (user, po) {}'],
    ['a call left open', '@if (fn(|', 'condition@8-8: @if (fn(P)) {}'],
    ['a conditional binding', '<b @if (|) { title="x" }></b>', 'condition@8-8: <b @if (P) { title="x" }></b>'],
    ['the expression of the when of a @defer', '@defer (idle, when re|', 'condition@19-21: @defer (idle, when re) {}'],
    ['the expression of the when following prefetch', '@hydrate (prefetch when |) {\n}', 'condition@24-24: @hydrate (prefetch when P) {\n}'],
    ['the element ref a trigger watches', '@defer (hover(|', 'condition@14-14: @defer (hover(P)) {}'],
    ['the options of visible', '@defer (visible(more, { rootMargin: |', 'condition@36-36: @defer (visible(more, { rootMargin: P})) {}'],
    ['the first half of a conditional operator', '@if (busy() ? to| : ok) {\n}', 'condition@14-16: @if (busy() ? to : undefined) {\n}'],
    ['nothing written in a @case', '@switch (a) { @case (|) { b } }', 'condition@21-21: @switch (a) { @case (P) { b } }'],
    ['a value of a @case, the ones after it dropped', '@switch (a) { @case (1, ti|tle, 3) { b } }', 'condition@24-26: @switch (a) { @case (1, ti) { b } }'],
    ['nothing written before the value of a @case', '@switch (a) { @case (|1) { b } }', 'condition@21-21: @switch (a) { @case (P) { b } }'],
    ['a @case without block', '@switch (a) { @case (|', 'condition@21-21: @switch (a) { @case (P) {}'],
    ['a @case sharing the block of the one after it', '@switch (a) { @case (|)\n@case (2) { b } }', 'condition@21-21: @switch (a) { @case (P)\n@case (2) { b } }'],
    ['a @case after another one', '@switch (a) { @case (1) @case (user.|) { b } }', 'condition@36-36: @switch (a) { @case (1) @case (user.P) { b } }'],
    ['a @case among the bindings of an element', '<b @switch (a) { @case (|) { title="b" } }></b>', 'condition@24-24: <b @switch (a) { @case (P) { title="b" } }></b>']
  ])('closes the condition of a block: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written', '@render row(|', 'render@12-12: @render row(P)'],
    ['a partial identifier, the rest of the arguments dropped', '@render row(a, ti|tle, b)\n<p></p>', 'render@15-17: @render row(a, ti)\n<p></p>'],
    ['a call left open', '@render row(fn(|', 'render@15-15: @render row(fn(P))'],
    ['the first half of a conditional operator', '@render row(ok ? ti| : a)', 'render@17-19: @render row(ok ? ti : undefined)']
  ])('closes the arguments of a @render: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['nothing written', '@let total =|', 'let@12-12: @let total =P;'],
    ['a partial identifier, the rest of the value dropped', '@let total = pr|ice() * f(\';\', [1; 2]);\n<p></p>', 'let@13-15: @let total = pr;\n<p></p>'],
    ['the constructs left open closed', '@let total = f([a, |', 'let@19-19: @let total = f([a, P]);'],
    ['a semicolon inside a construct before the offset', '@let total = { a: 1; b: |', 'let@24-24: @let total = { a: 1; b: P};'],
    ['the first half of a conditional operator', '@let total = ok ? pr| : 0;', 'let@18-20: @let total = ok ? pr : undefined;']
  ])('closes the value of a @let: %s', (_name, template, expected) => {
    expect(contextOf(template)).toBe(expected);
  });

  it.each([
    ['plain text', 'hello|'],
    ['the name of an attribute', '<b ti|'],
    ['a static attribute value', '<b title="a|"></b>'],
    ['a template that cannot be lexed', '<b (click="|'],
    ['a string in an interpolation', '<b>{ \'a| }</b>'],
    ['an escaped quote in a string', '<b>{ \'\\\'| }</b>'],
    ['the text of a template literal', '<b>{ `a| }</b>'],
    ['an escaped backtick in a template literal', '<b>{ `\\`| }</b>'],
    ['a string in the key of the method of an event', '<b (click)="handlers[\'a|\']()">x</b>'],
    ['a string in an argument', '<b (click)="pick(\'a|\')">x</b>'],
    ['the type of the cast of an interpolation', '<b>{ value() as Str|</b>'],
    ['the type of the cast of an argument', '<b (click)="pick(a as Str|)">x</b>'],
    ['a block keyword before its condition', '@if  |'],
    ['the item of a @for', '@for (|'],
    ['the partial item of a @for', '@for (ite|'],
    ['the name of the error of a @catch', '@try { a } @catch (err|'],
    ['the name of the error of an @error', '@defer (idle) { a } @error (err|'],
    ['the name of the error of the @error of an @await', '@await (a) { a } @error (err|'],
    ['the name of a trigger', '@defer (idle, ho|'],
    ['the name of a trigger following prefetch', '@hydrate (prefetch |'],
    ['the name of a trigger after the arguments of another one', '@defer (hover(more)|'],
    ['a string in the options of a trigger', '@defer (visible({ rootMargin: \'1(|'],
    ['the times of a @placeholder', '@defer { a } @placeholder (min|'],
    ['the times of a @loading', '@defer { a } @loading (after |'],
    ['the item of a @for before its of', '@for (item |'],
    ['a string in a condition', '@if (\'a|'],
    ['a string in a value of a @case', '@switch (a) { @case (\'b|\') { c } }'],
    ['the name of the template of a @render', '@render ro|'],
    ['a string in the arguments of a @render', '@render row(\'a|'],
    ['the name of a @let', '@let total|'],
    ['a string in the value of a @let', '@let total = \'a|']
  ])('finds no expression in %s', (_name, template) => {
    expect(contextOf(template)).toBeUndefined();
  });

  it.each([
    ['an interpolation', '<img src="a"><p>{ ti| }</p><div>', '<p>{ ti }</p>'],
    ['nothing written yet', '<p>{ | }</p><div>', '<p>{ P }</p>'],
    ['the value of an attribute', '<b title="{ ti|" (click)=\'a()\'>x</b>', '<b title="{ ti }" />'],
    ['the value of an attribute of a directive', '<b @@tip(text="{ ti|" b)>x</b>', '<b @@tip(text="{ ti }") />'],
    ['a condition', '<b>@if (ok| { <div> }', '<b>@if (ok) {}</b>'],
    ['a value of a @case', '@switch (a) { @case (b|) @case (', '@switch (a) { @case (b) {}}'],
    ['the arguments of a @render', '<b>@render row(it|)<div>', '<b>@render row(it)</b>'],
    ['the value of a @let', '<b>@let a = it|;<div>', '<b>@let a = it;</b>'],
    ['the method of an event', '<b (click)="se|">x</i>', '<b (click)="se($event)" />'],
    ['the method of an event, its double quote not written yet', '<b (click)="se|>x</b>', '<b (click)="se($event)" />'],
    ['an argument of the method of an event', '<b (click)="pick(a|)">x</i>', '<b (click)="pick(a, $event)" />']
  ])('outlines the template around %s, closed right after it', (_name, template, expected) => {
    const { outline, span } = getExpressionContext(template.replace('|', ''), template.indexOf('|'))!;

    expect(outline.trimStart().replaceAll(PLACEHOLDER, 'P')).toBe(expected);
    // The offsets are the ones of the template
    expect(outline.slice(span.start, span.end)).toBe(template.slice(span.start, span.end));
  });
});
