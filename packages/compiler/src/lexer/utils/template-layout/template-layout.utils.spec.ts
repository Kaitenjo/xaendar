import { describe, expect, it } from 'vitest';
import type { LayoutAtom } from '../../types/template-layout/layout-atom.type';
import { parseTemplateLayout } from './template-layout.utils';

/**
 * The atom of an element.
 */
type ElementAtom = Extract<LayoutAtom, { kind: 'element' }>;

describe('parseTemplateLayout', () => {
  it('reads text, interpolations and comments, with the whitespace as written', () => {
    expect(parseTemplateLayout('  Hello { name }!\n<!-- note -->\n')).toEqual([
      { kind: 'text', value: '  Hello ' },
      { kind: 'interpolation', expression: ' name ' },
      { kind: 'text', value: '!\n' },
      { kind: 'comment', value: '<!-- note -->' },
      { kind: 'text', value: '\n' }
    ]);
  });

  it('reads an interpolation whose expression holds braces and strings', () => {
    expect(parseTemplateLayout('{ { a: \'}\' } }')).toEqual([{ kind: 'interpolation', expression: ' { a: \'}\' } ' }]);
  });

  it('reads an element with its attributes, events and children', () => {
    expect(parseTemplateLayout('<a class="x" disabled (click)="go($event)" title=\'he said "hi"\'>text<b>bold</b></a>')).toEqual([{
      kind: 'element',
      name: 'a',
      selfClosing: false,
      items: [
        { kind: 'attribute', name: 'class', value: 'x' },
        { kind: 'attribute', name: 'disabled' },
        { kind: 'event', name: 'click', value: 'go($event)' },
        { kind: 'attribute', name: 'title', value: 'he said "hi"' }
      ],
      children: [
        { kind: 'text', value: 'text' },
        { kind: 'element', name: 'b', selfClosing: false, items: [], children: [{ kind: 'text', value: 'bold' }] }
      ]
    }]);
  });

  it('reads the name of a two-way binding with its brackets and parentheses, and rejects one that is not closed', () => {
    expect(parseTemplateLayout('<x-counter [(value)]="count" @@tracked([(on)]="flag") />')).toEqual([{
      kind: 'element',
      name: 'x-counter',
      selfClosing: true,
      items: [
        { kind: 'attribute', name: '[(value)]', value: 'count' },
        { kind: 'directive', prefix: '@@', name: 'tracked', items: [{ kind: 'attribute', name: '[(on)]', value: 'flag' }] }
      ]
    }]);
    expect(parseTemplateLayout('<x-counter [(value="count" />')).toBeUndefined();
  });

  it('reads a self-closing element and a void element without content', () => {
    expect(parseTemplateLayout('<br/><input type="text">')).toEqual([
      { kind: 'element', name: 'br', selfClosing: true, items: [] },
      { kind: 'element', name: 'input', selfClosing: false, items: [{ kind: 'attribute', name: 'type', value: 'text' }] }
    ]);
  });

  it('keeps the content of <pre>, <textarea>, <script> and <style> as written', () => {
    expect(parseTemplateLayout('<pre>  a\n  { b }\n</pre>')).toEqual([{ kind: 'element', name: 'pre', selfClosing: false, items: [], raw: '  a\n  { b }\n' }]);
    expect(parseTemplateLayout('<style>a { color: red }</style>')).toEqual([{ kind: 'element', name: 'style', selfClosing: false, items: [], raw: 'a { color: red }' }]);
  });

  it('reads the directives and structural directives of a tag, with their type arguments and bindings', () => {
    const [element] = parseTemplateLayout('<p @@tooltip<Map<string, number>>(text="a" (shown)="log()") @@plain *each(of="{ rows }")></p>') as [ElementAtom];

    expect(element.items).toEqual([
      {
        kind: 'directive',
        prefix: '@@',
        name: 'tooltip',
        typeArguments: 'Map<string, number>',
        items: [{ kind: 'attribute', name: 'text', value: 'a' }, { kind: 'event', name: 'shown', value: 'log()' }]
      },
      { kind: 'directive', prefix: '@@', name: 'plain' },
      { kind: 'directive', prefix: '*', name: 'each', items: [{ kind: 'attribute', name: 'of', value: '{ rows }' }] }
    ]);
  });

  it('reads the element ref of an element, and the one of a <template> with its parameters', () => {
    expect(parseTemplateLayout('<input #field type="text" /><template row(item: Item, render: (value: \')\') => void)></template>')).toEqual([
      { kind: 'element', name: 'input', selfClosing: true, items: [{ kind: 'ref', name: 'field' }, { kind: 'attribute', name: 'type', value: 'text' }] },
      { kind: 'element', name: 'template', selfClosing: false, items: [{ kind: 'declaration', name: 'row', parameters: 'item: Item, render: (value: \')\') => void' }], children: [] }
    ]);
  });

  it('reads the render of a template, with its arguments as written', () => {
    expect(parseTemplateLayout('<p></p>@render  row( item, \')\' )text')).toEqual([
      { kind: 'element', name: 'p', selfClosing: false, items: [], children: [] },
      { kind: 'render', callee: 'row', args: ' item, \')\' ' },
      { kind: 'text', value: 'text' }
    ]);
  });

  it('reads a @let, with its value as written', () => {
    expect(parseTemplateLayout('<p></p>@let   total =  f(\';\', { a; }) ;text')).toEqual([
      { kind: 'element', name: 'p', selfClosing: false, items: [], children: [] },
      { kind: 'let', name: 'total', value: '  f(\';\', { a; }) ' },
      { kind: 'text', value: 'text' }
    ]);
  });

  it('reads the type arguments of an element, between the parentheses following its tag name', () => {
    expect(parseTemplateLayout('<ex-list(Map<string, number>, (value: string) => void) items="a"></ex-list>')).toEqual([
      {
        kind: 'element',
        name: 'ex-list',
        typeArguments: 'Map<string, number>, (value: string) => void',
        selfClosing: false,
        items: [{ kind: 'attribute', name: 'items', value: 'a' }],
        children: []
      }
    ]);
  });

  it('reads the conditional bindings of a tag, the @else branches and the cases of a @switch included', () => {
    const [element] = parseTemplateLayout('<p @if ( a ) { id="x" } @else if (b) { hidden } @else { lang="it" } @switch (c) { @case (1) @case (2) { dir="ltr" } @default { } }></p>') as [ElementAtom];

    expect(element.items).toEqual([
      {
        kind: 'block',
        keyword: 'if',
        branches: [
          { keyword: 'if', condition: 'a', body: [{ kind: 'attribute', name: 'id', value: 'x' }] },
          { keyword: 'else if', condition: 'b', body: [{ kind: 'attribute', name: 'hidden' }] },
          { keyword: 'else', body: [{ kind: 'attribute', name: 'lang', value: 'it' }] }
        ]
      },
      {
        kind: 'block',
        keyword: 'switch',
        expression: 'c',
        branches: [
          { keyword: 'case', condition: '1' },
          { keyword: 'case', condition: '2', body: [{ kind: 'attribute', name: 'dir', value: 'ltr' }] },
          { keyword: 'default', body: [] }
        ]
      }
    ]);
  });

  it('reads the blocks between elements: @if with its branches, @for, @switch', () => {
    const atoms = parseTemplateLayout('@if (a) {x} @else {y}@for (item of items; track item.id) {<i></i>}@switch (s) { @case (\'a\') { z } }');

    expect(atoms).toEqual([
      { kind: 'block', keyword: 'if', branches: [{ keyword: 'if', condition: 'a', body: [{ kind: 'text', value: 'x' }] }, { keyword: 'else', body: [{ kind: 'text', value: 'y' }] }] },
      { kind: 'block', keyword: 'for', branches: [{ keyword: 'for', condition: 'item of items; track item.id', body: [{ kind: 'element', name: 'i', selfClosing: false, items: [], children: [] }] }] },
      { kind: 'block', keyword: 'switch', expression: 's', branches: [{ keyword: 'case', condition: '\'a\'', body: [{ kind: 'text', value: ' z ' }] }] }
    ]);
  });

  it('reads a @client, with its @placeholder if it has one, leaving the spaces after the block to what follows', () => {
    expect(parseTemplateLayout('@client {a} @placeholder {b}')).toEqual([{
      kind: 'block',
      keyword: 'client',
      branches: [{ keyword: 'client', body: [{ kind: 'text', value: 'a' }] }, { keyword: 'placeholder', body: [{ kind: 'text', value: 'b' }] }]
    }]);
    expect(parseTemplateLayout('@client {a} text')).toEqual([
      { kind: 'block', keyword: 'client', branches: [{ keyword: 'client', body: [{ kind: 'text', value: 'a' }] }] },
      { kind: 'text', value: ' text' }
    ]);
  });

  it('reads a @try with its @catch, the name of its error as a condition, and one without a name', () => {
    expect(parseTemplateLayout('@try {a} @catch (error) {b}')).toEqual([{
      kind: 'block',
      keyword: 'try',
      branches: [{ keyword: 'try', body: [{ kind: 'text', value: 'a' }] }, { keyword: 'catch', condition: 'error', body: [{ kind: 'text', value: 'b' }] }]
    }]);
    expect(parseTemplateLayout('@try {a} @catch {b}')).toEqual([{
      kind: 'block',
      keyword: 'try',
      branches: [{ keyword: 'try', body: [{ kind: 'text', value: 'a' }] }, { keyword: 'catch', body: [{ kind: 'text', value: 'b' }] }]
    }]);
  });

  it('reads a @defer with its triggers and the blocks following it in any order, each one once', () => {
    const text = (value: string) => [{ kind: 'text', value }];
    expect(parseTemplateLayout('@defer (idle, when ready()) {a} @error (error) {d} @placeholder {b} @loading {c}')).toEqual([{
      kind: 'block',
      keyword: 'defer',
      branches: [
        { keyword: 'defer', condition: 'idle, when ready()', body: text('a') },
        { keyword: 'error', condition: 'error', body: text('d') },
        { keyword: 'placeholder', body: text('b') },
        { keyword: 'loading', body: text('c') }
      ]
    }]);
  });

  it('reads a @hydrate with its triggers as written', () => {
    expect(parseTemplateLayout('@hydrate (idle, when ready()) {x}')).toEqual([
      { kind: 'block', keyword: 'hydrate', branches: [{ keyword: 'hydrate', condition: 'idle, when ready()', body: [{ kind: 'text', value: 'x' }] }] }
    ]);
  });

  it('reads a @hydrate and a @defer without triggers, waiting for the browser to be idle', () => {
    expect(parseTemplateLayout('@hydrate {x}@defer {y}')).toEqual([
      { kind: 'block', keyword: 'hydrate', branches: [{ keyword: 'hydrate', body: [{ kind: 'text', value: 'x' }] }] },
      { kind: 'block', keyword: 'defer', branches: [{ keyword: 'defer', body: [{ kind: 'text', value: 'y' }] }] }
    ]);
  });

  it('leaves the whitespace after an @if that is not followed by an @else to the content', () => {
    expect(parseTemplateLayout('@if (a) { x }\n<b></b>')).toEqual([
      { kind: 'block', keyword: 'if', branches: [{ keyword: 'if', condition: 'a', body: [{ kind: 'text', value: ' x ' }] }] },
      { kind: 'text', value: '\n' },
      { kind: 'element', name: 'b', selfClosing: false, items: [], children: [] }
    ]);
  });

  it('reads a no-break space as the lexer does: a character of a name, the content of a text, never a space of the layout', () => {
    expect(parseTemplateLayout('<p a\u00A0b="1"\tc\n#d>\u00A0</p >')).toEqual([{
      kind: 'element',
      name: 'p',
      selfClosing: false,
      items: [{ kind: 'attribute', name: 'a\u00A0b', value: '1' }, { kind: 'attribute', name: 'c' }, { kind: 'ref', name: 'd' }],
      children: [{ kind: 'text', value: '\u00A0' }]
    }]);
    expect(parseTemplateLayout('@switch (a) {\f@default never\t; }')).toEqual([{ kind: 'block', keyword: 'switch', expression: 'a', branches: [{ keyword: 'default', never: true }] }]);
    // The text between the } of an @if and an @else makes the @else an orphan, and a text is no case of a @switch
    expect(parseTemplateLayout('@if (a) { x }\u00A0@else { y }')).toBeUndefined();
    expect(parseTemplateLayout('@switch (a) {\u00A0@case (1) { x } }')).toBeUndefined();
    expect(parseTemplateLayout('@switch (a) { @default\u00A0never; }')).toBeUndefined();
  });

  it('reads a template that does not compile as long as its tags and blocks are closed', () => {
    expect(parseTemplateLayout('<p>{ 1 +', )).toBeUndefined();
    expect(parseTemplateLayout('<unknown-tag nope="{ }">{ ?? }</unknown-tag>')).toBeDefined();
  });

  it.each([
    ['a } that closes no block', '<p>}</p>'],
    ['a closing tag that closes no element', '</p>'],
    ['an element that is not closed', '<p>text'],
    ['an element closed by another one', '<p></b>'],
    ['a closing tag that is not closed', '<p></p'],
    ['a closing tag that is not terminated', '<p></p <b>'],
    ['a name that is missing', '<>'],
    ['a comment that is not closed', '<!-- note'],
    ['an interpolation that is not closed', '{ a'],
    ['a block that is not closed', '@if (a) { text'],
    ['a keyword that opens no block', '@foo (a) { }'],
    ['an @else without an @if', '@else { }'],
    ['something other than an @else after an @if', '@if (a) { } @elsewhere { }'],
    ['a condition that is missing', '@if { }'],
    ['a @hydrate as a conditional binding', '<p @hydrate (idle) { id="x" }></p>'],
    ['a @client as a conditional binding', '<p @client { id="x" }></p>'],
    ['a @try as a conditional binding', '<p @try { id="x" } @catch { }></p>'],
    ['a @defer as a conditional binding', '<p @defer (idle) { id="x" }></p>'],
    ['a @loading declared twice', '@defer (idle) { a } @loading { b } @loading { c }'],
    ['a @placeholder without a @client', '@placeholder { a }'],
    ['a condition that is not between parentheses', '@switch a { }'],
    ['a condition that is not closed', '@if (a { }'],
    ['a { that is missing', '@if (a) text'],
    ['something other than a case in a @switch', '@switch (a) { <p></p> }'],
    ['a keyword other than a case in a @switch', '@switch (a) { @if (b) { } }'],
    ['a case that is not closed', '@switch (a) { @case (1) { x }'],
    ['an attribute value that is not quoted', '<p a=b></p>'],
    ['an attribute value whose quote is not closed', '<p a="b></p>'],
    ['an event that is not followed by its handler', '<p (click)></p>'],
    ['an element ref without a name', '<p # title="a"></p>'],
    ['the parameters of a template that are not closed', '<template row(item: Item></template>'],
    ['a @render without a name', '@render (a)'],
    ['a @render without arguments', '@render row <p></p>'],
    ['a @render whose arguments are not closed', '@render row(a'],
    ['a @let without =', '@let total 1;'],
    ['a @let without ;', '@let total = 1'],
    ['an event whose parenthesis is not closed', '<p (click="x"></p>'],
    ['a directive whose type arguments are not closed', '<p @@a<b(c="d")'],
    ['an element whose type arguments are not closed', '<ex-a(b c="d"></ex-a>'],
    ['a directive whose bindings are not closed', '<p @@a(b="c"></p>'],
    ['a tag that is not closed', '<p a="b"'],
    ['a @for in a tag', '<p @for (a of b) { c="d" }></p>'],
    ['an @ in a tag that opens no block', '<p @ ></p>'],
    ['a / in a tag that does not close it', '<p / ></p>'],
    ['a <pre> that is not closed', '<pre>text'],
    ['an @import after the header', '<p></p>@import { A } from \'./a\';']
  ])('finds no layout for %s', (_name, source) => {
    expect(parseTemplateLayout(source)).toBeUndefined();
  });
});
