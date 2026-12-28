import { describe, expect, it } from 'vitest';
import type { LayoutAtom } from '../../types/template-layout/layout-atom.type';
import { parseTemplateLayout } from './template-layout.utils';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { LexerState } from '../../types/lexer-state.enum';

/**
 * The atom of an element.
 */
type ElementAtom = Extract<LayoutAtom, { kind: 'element' }>;

describe('parseTemplateLayout', () => {
  it.each([
    ['the content of elements', (depth: number) => `${'<div>'.repeat(depth)}x${'</div>'.repeat(depth)}`, 519],
    ['the content of blocks', (depth: number) => `${'@if (a) {'.repeat(depth)}x${'}'.repeat(depth)}`, 519],
    ['the braces of conditional bindings', (depth: number) => `<div ${'@if (a) {'.repeat(depth)}title="x"${'}'.repeat(depth)}></div>`, 518],
    ['the parentheses of directives', (depth: number) => `<div ${'@@a('.repeat(depth)}b="x"${')'.repeat(depth)}></div>`, 518]
  ])('reads %s nested into one another up to a limit, past which the layout is not read', (_name, nest, deepest) => {
    expect(parseTemplateLayout(nest(deepest))).toBeDefined();
    expect(parseTemplateLayout(nest(deepest + 1))).toBeUndefined();
  });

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

  it('reads an @await with its resources and the blocks following it in any order, each one once', () => {
    const text = (value: string) => [{ kind: 'text', value }];
    expect(parseTemplateLayout('@await (user, posts) {a} @error (error) {c} @loading {b}')).toEqual([{
      kind: 'block',
      keyword: 'await',
      branches: [
        { keyword: 'await', condition: 'user, posts', body: text('a') },
        { keyword: 'error', condition: 'error', body: text('c') },
        { keyword: 'loading', body: text('b') }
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

  it('reads a @ and a * written in a name as the lexer does: characters of the name, which open an item only where one starts', () => {
    expect(parseTemplateLayout('<p a@@tip @@tip@@tip @@a*b(x="1") *when@x c*d="3" id="a"@@e\u00A0@@f></p>')).toEqual([{
      kind: 'element',
      name: 'p',
      selfClosing: false,
      items: [
        { kind: 'attribute', name: 'a@@tip' },
        { kind: 'directive', prefix: '@@', name: 'tip@@tip' },
        { kind: 'directive', prefix: '@@', name: 'a*b', items: [{ kind: 'attribute', name: 'x', value: '1' }] },
        { kind: 'directive', prefix: '*', name: 'when@x' },
        { kind: 'attribute', name: 'c*d', value: '3' },
        { kind: 'attribute', name: 'id', value: 'a' },
        { kind: 'directive', prefix: '@@', name: 'e\u00A0@@f' }
      ],
      children: []
    }]);
    expect(parseTemplateLayout('<p class="x"\u00A0@@tip @if (a) { b@c }></p>')).toEqual([{
      kind: 'element',
      name: 'p',
      selfClosing: false,
      items: [
        { kind: 'attribute', name: 'class', value: 'x' },
        { kind: 'attribute', name: '\u00A0@@tip' },
        { kind: 'block', keyword: 'if', branches: [{ keyword: 'if', condition: 'a', body: [{ kind: 'attribute', name: 'b@c' }] }] }
      ],
      children: []
    }]);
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

  describe('a comment written where the lexer passes over it', () => {
    it('reads the comments written among the items of a tag, each with the spaces between it and the item it follows on its line', () => {
      const [element] = parseTemplateLayout('<p <!-- first -->\n a="1"   <!-- after a -->\n <!-- own line --> b <!-- after b -->\n c="2"<!-- glued -->></p>') as [ElementAtom];

      expect(element.items).toEqual([
        // After the name of the tag: on the first line of the items
        { kind: 'comment', value: '<!-- first -->' },
        { kind: 'attribute', name: 'a', value: '1' },
        { kind: 'comment', value: '<!-- after a -->', gap: '   ' },
        { kind: 'comment', value: '<!-- own line -->' },
        { kind: 'attribute', name: 'b' },
        { kind: 'comment', value: '<!-- after b -->', gap: ' ' },
        { kind: 'attribute', name: 'c', value: '2' },
        { kind: 'comment', value: '<!-- glued -->', gap: '' }
      ]);
    });

    it('reads the ones in the parentheses of a directive and in the braces of a conditional binding', () => {
      const [element] = parseTemplateLayout('<p @@tip(<!-- a --> text="x" <!-- b -->) @if (c) { <!-- d -->\n hidden\t<!-- e -->\n } (click)="go()"<!-- f --> #ref <!-- g --> />') as [ElementAtom];

      expect(element.items).toEqual([
        {
          kind: 'directive',
          prefix: '@@',
          name: 'tip',
          items: [{ kind: 'comment', value: '<!-- a -->' }, { kind: 'attribute', name: 'text', value: 'x' }, { kind: 'comment', value: '<!-- b -->', gap: ' ' }]
        },
        {
          kind: 'block',
          keyword: 'if',
          branches: [{
            keyword: 'if',
            condition: 'c',
            body: [{ kind: 'comment', value: '<!-- d -->' }, { kind: 'attribute', name: 'hidden' }, { kind: 'comment', value: '<!-- e -->', gap: '\t' }]
          }]
        },
        { kind: 'event', name: 'click', value: 'go()' },
        { kind: 'comment', value: '<!-- f -->', gap: '' },
        { kind: 'ref', name: 'ref' },
        { kind: 'comment', value: '<!-- g -->', gap: ' ' }
      ]);
    });

    it.each([
      ['an attribute', '<p a<!-- c -->b="1"></p>'],
      ['an attribute followed by a space', '<p a<!-- c --> b></p>'],
      ['an attribute followed by its value', '<p a<!-- c -->="1"></p>'],
      ['an element ref', '<p #a<!-- c -->></p>'],
      ['an attribute of a directive', '<p @@tip(a<!-- c -->)></p>'],
      ['an attribute of a conditional binding', '<p @if (a) { hidden<!-- c --> }></p>']
    ])('does not read one written right after the name of %s, which the lexer reads on after it', (_name, source) => {
      expect(parseTemplateLayout(source)).toBeUndefined();
    });

    it('reads the ones between the cases of a @switch with the case they precede, the ones after the last case with the block', () => {
      const source = [
        '@switch (a) {   <!-- first -->',
        '  <!-- second -->',
        '  @case (1)  <!-- stacked -->',
        '  @case (2) { x }\t<!-- after 2 --> <!-- again -->',
        '  @default never;  <!-- after never -->',
        '  <!-- last -->',
        '}'
      ].join('\n');

      expect(parseTemplateLayout(source)).toEqual([{
        kind: 'block',
        keyword: 'switch',
        expression: 'a',
        branches: [
          // After the { of the @switch: on the first line of its cases
          { keyword: 'case', condition: '1', comments: [{ kind: 'comment', value: '<!-- first -->' }, { kind: 'comment', value: '<!-- second -->' }], newLine: true },
          { keyword: 'case', condition: '2', body: [{ kind: 'text', value: ' x ' }], comments: [{ kind: 'comment', value: '<!-- stacked -->', gap: '  ' }], newLine: true },
          {
            keyword: 'default',
            never: true,
            comments: [{ kind: 'comment', value: '<!-- after 2 -->', gap: '\t' }, { kind: 'comment', value: '<!-- again -->', gap: ' ' }],
            newLine: true
          }
        ],
        trailingComments: [{ kind: 'comment', value: '<!-- after never -->', gap: '  ' }, { kind: 'comment', value: '<!-- last -->' }]
      }]);
    });

    it('reads the ones between the cases of a @switch that is a conditional binding', () => {
      const [element] = parseTemplateLayout('<p @switch (a) { <!-- b --> @case (1) { hidden } <!-- c --> @default { id="x" } <!-- d --> }></p>') as [ElementAtom];

      expect(element.items).toEqual([{
        kind: 'block',
        keyword: 'switch',
        expression: 'a',
        branches: [
          { keyword: 'case', condition: '1', body: [{ kind: 'attribute', name: 'hidden' }], comments: [{ kind: 'comment', value: '<!-- b -->' }], newLine: false },
          { keyword: 'default', body: [{ kind: 'attribute', name: 'id', value: 'x' }], comments: [{ kind: 'comment', value: '<!-- c -->', gap: ' ' }], newLine: false }
        ],
        trailingComments: [{ kind: 'comment', value: '<!-- d -->', gap: ' ' }]
      }]);
    });

    it('reads the ones between the branches of a block with the branch they precede, and whether it is written on a new line', () => {
      expect(parseTemplateLayout('@if (a) {x} <!-- b --> @else if (c) {y}\n<!-- d -->\n@else {z}')).toEqual([{
        kind: 'block',
        keyword: 'if',
        branches: [
          { keyword: 'if', condition: 'a', body: [{ kind: 'text', value: 'x' }] },
          { keyword: 'else if', condition: 'c', body: [{ kind: 'text', value: 'y' }], comments: [{ kind: 'comment', value: '<!-- b -->', gap: ' ' }], newLine: false },
          { keyword: 'else', body: [{ kind: 'text', value: 'z' }], comments: [{ kind: 'comment', value: '<!-- d -->' }], newLine: true }
        ]
      }]);
    });

    it.each([
      ['a @for', '@for (a of b; track a) {x}', 'for', 'a of b; track a', 'empty'],
      ['a @client', '@client {x}', 'client', undefined, 'placeholder'],
      ['a @try', '@try {x}', 'try', undefined, 'catch'],
      ['a @defer', '@defer {x}', 'defer', undefined, 'loading']
    ])('reads the ones before the branch following %s', (_name, first, keyword, condition, following) => {
      expect(parseTemplateLayout(`${first} <!-- a -->\n@${following} {y}`)).toEqual([{
        kind: 'block',
        keyword,
        branches: [
          condition === undefined ? { keyword, body: [{ kind: 'text', value: 'x' }] } : { keyword, condition, body: [{ kind: 'text', value: 'x' }] },
          { keyword: following, body: [{ kind: 'text', value: 'y' }], comments: [{ kind: 'comment', value: '<!-- a -->', gap: ' ' }], newLine: true }
        ]
      }]);
    });

    it('leaves the ones after a block that no branch follows to what holds the block', () => {
      expect(parseTemplateLayout('@if (a) {x} <!-- b --> <i></i>@for (c of d) {y}<!-- e -->')).toEqual([
        { kind: 'block', keyword: 'if', branches: [{ keyword: 'if', condition: 'a', body: [{ kind: 'text', value: 'x' }] }] },
        { kind: 'text', value: ' ' },
        { kind: 'comment', value: '<!-- b -->' },
        { kind: 'text', value: ' ' },
        { kind: 'element', name: 'i', selfClosing: false, items: [], children: [] },
        { kind: 'block', keyword: 'for', branches: [{ keyword: 'for', condition: 'c of d', body: [{ kind: 'text', value: 'y' }] }] },
        { kind: 'comment', value: '<!-- e -->' }
      ]);

      const [element] = parseTemplateLayout('<p @if (a) { hidden } <!-- b --> id="x"></p>') as [ElementAtom];

      expect(element.items).toEqual([
        { kind: 'block', keyword: 'if', branches: [{ keyword: 'if', condition: 'a', body: [{ kind: 'attribute', name: 'hidden' }] }] },
        { kind: 'comment', value: '<!-- b -->', gap: ' ' },
        { kind: 'attribute', name: 'id', value: 'x' }
      ]);
    });

    it('ends a comment where the lexer does, at the first --> written after its <!--', () => {
      expect(parseTemplateLayout('<!--> a --><p <!---> b --> c></p>')).toEqual([
        { kind: 'comment', value: '<!--> a -->' },
        { kind: 'element', name: 'p', selfClosing: false, items: [{ kind: 'comment', value: '<!---> b -->' }, { kind: 'attribute', name: 'c' }], children: [] }
      ]);
      expect(parseTemplateLayout('<!-->')).toBeUndefined();
      expect(parseTemplateLayout('<!--->')).toBeUndefined();
    });
  });

  it('reads the closing tag of an element naming a scope, written with the scope or with its name alone', () => {
    expect(parseTemplateLayout('<legacy:acme-button>a</acme-button><legacy:acme-button>b</legacy:acme-button>')).toEqual([
      { kind: 'element', name: 'legacy:acme-button', closingName: 'acme-button', selfClosing: false, items: [], children: [{ kind: 'text', value: 'a' }] },
      { kind: 'element', name: 'legacy:acme-button', selfClosing: false, items: [], children: [{ kind: 'text', value: 'b' }] }
    ]);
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
    ['an element naming a scope closed by another one', '<legacy:acme-button></acme-link>'],
    ['an element naming a scope closed by the one of another scope', '<legacy:acme-button></other:acme-button>'],
    ['an element naming a scope closed by its scope', '<legacy:acme-button></legacy>'],
    ['a closing tag that is not closed', '<p></p'],
    ['a closing tag that is not terminated', '<p></p <b>'],
    ['a name that is missing', '<>'],
    ['a comment that is not closed', '<!-- note'],
    ['a comment that is not closed among the items of a tag', '<p a="1" <!-- note ></p>'],
    ['a comment that is not closed after a block', '@if (a) { } <!-- note'],
    ['a comment that is not closed after the values of a case', '@switch (a) { @case (1) <!-- note'],
    ['a comment between a keyword and its condition', '@if <!-- note --> (a) { }'],
    ['a comment between a condition and its braces', '@if (a) <!-- note --> { }'],
    ['a comment between the values of a case and its braces', '@switch (a) { @case (1) <!-- note --> { } }'],
    ['a comment between a keyword and its braces', '@if (a) { } @else <!-- note --> { }'],
    ['a comment between an attribute and its value', '<p a=<!-- note -->"1"></p>'],
    ['a comment in the name of a directive', '<p @@ti<!-- note -->p></p>'],
    ['a comment after the name of a directive', '<p @@tip<!-- a > b -->></p>'],
    ['a comment after the name of a directive, before its bindings', '<p *whe<!-- note -->n(value="{ok}")></p>'],
    ['a comment after the name of a directive, before another item', '<p @@tip<!-- a > b --> id="a"></p>'],
    ['a comment after an @ written in a name', '<p a@<!-- note -->b></p>'],
    ['a comment between the type arguments of a directive and its bindings', '<p @@tip<string><!-- note -->(a="1")></p>'],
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
    ['an @await without its resources', '@await { a }'],
    ['an @await as a conditional binding', '<p @await (a) { id="x" }></p>'],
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

describe('parseTemplateLayout with extensions', () => {
  const noop = () => [];
  const registry = createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: {
      blocks: [
        { keyword: 'own', state: 'own', branches: [{ keyword: 'tail' }] },
        { keyword: 'mine', parameters: 'optional', branches: [{ keyword: 'end', parameters: 'optional' }, { keyword: 'cond', parameters: 'required' }] }
      ],
      states: { own: () => ({ state: LexerState.TEXT }) }
    },
    parser: { own: () => ({}) as never },
    typeCheck: { own: noop, mine: noop },
    clientGenerator: { own: async () => undefined, mine: async () => undefined },
    editor: { layout: { own: {} } }
  }]);

  it('reads the block of an extension as the ones of the compiler, with the parameters and the branches the extension declares', () => {
    const [block] = parseTemplateLayout('@mine { a } @end (b) { c } @cond (d) { e }', registry) as Array<Extract<LayoutAtom, { kind: 'block' }>>;

    expect(block.keyword).toBe('mine');
    expect(block.branches.map(({ keyword, condition }) => [keyword, condition])).toEqual([['mine', undefined], ['end', 'b'], ['cond', 'd']]);
    expect(parseTemplateLayout('@mine (a) { } @end { }', registry)).toBeDefined();
  });

  it('requires the parameters the extension requires, and rejects the keywords it does not declare', () => {
    expect(parseTemplateLayout('@mine { } @cond { }', registry)).toBeUndefined();
    expect(parseTemplateLayout('@mine { } @unknown { }', registry)).toBeUndefined();
    expect(parseTemplateLayout('@mine { }', undefined)).toBeUndefined();
  });

  it('reads the layout an extension describes for a block reading its own lexer state, with no parameters and no branch by default', () => {
    expect(parseTemplateLayout('@own { a }', registry)).toBeUndefined();
    expect(parseTemplateLayout('@own (b) { a }', registry)).toBeDefined();
  });
});

describe('parseTemplateLayout with a block of an extension holding only its branches', () => {
  const noop = () => [];
  const registry = createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'pick', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'few' }, { keyword: 'rest' }] }] },
    typeCheck: { pick: noop },
    clientGenerator: { pick: async () => undefined }
  }]);
  const read = (source: string) => parseTemplateLayout(source, registry) as Array<Extract<LayoutAtom, { kind: 'block' }>> | undefined;

  it('reads the parameters as the expression of the block and the branches, with their comments, as the cases of a @switch', () => {
    const [block] = read('@pick (n, \'a\') {\n  @case (1) { one } <!-- a --> @few { f }\n  @rest { r }\n  <!-- end -->\n}')!;

    expect(block).toMatchObject({ keyword: 'pick', expression: 'n, \'a\'', trailingComments: [{ kind: 'comment', value: '<!-- end -->' }] });
    expect(block.branches.map(({ keyword, condition, comments }) => [keyword, condition, comments?.map(({ value }) => value)])).toEqual([['case', '1', undefined], ['few', undefined, ['<!-- a -->']], ['rest', undefined, undefined]]);
  });

  it('rejects what a branch of the block is not, in the cases of a @switch too', () => {
    expect(read('@pick (n) { @case { } }')).toBeUndefined();
    expect(read('@pick (n) { @default { } }')).toBeUndefined();
    expect(read('@pick (n) { text }')).toBeUndefined();
    expect(read('@pick { @few { } }')).toBeUndefined();
    expect(read('@pick (n) { @few { }')).toBeUndefined();
  });
});

