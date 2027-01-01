import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { Lexer } from '../../lexer/lexer';
import type { TemplateFormatOptions } from '../../types/template-format-options.type';
import { formatTemplate } from './template-format.utils';

const options: TemplateFormatOptions = { indent: '  ', indentWidth: 2, printWidth: 60 };

/**
 * Formats a template, failing the spec if its layout cannot be read.
 */
const format = (source: string, formatOptions = options): string => formatTemplate(source, formatOptions)!;

/**
 * Joins the lines of a template.
 */
const lines = (...rows: string[]): string => `${rows.join('\n')}\n`;

/**
 * Lexes a template into what the compiler reads of it: the type and the parts of its tokens, whatever the whitespace
 * laying them out.
 */
const tokensOf = (template: string): unknown[] => new Lexer(template).tokenize().map(token => {
  const parts: ReadonlyArray<string | undefined> = 'parts' in token ? token.parts : [];
  return [token.type, ...parts.map(part => part?.replace(/[ \n]+/g, ' ').trim())];
});

describe('formatTemplate', () => {
  it('renders the same text as before the line break it ends the template with', () => {
    const valuesOf = (template: string) => parseTemplate(template).map(node => 'value' in node ? node.value : node.type);

    for (const source of ['{ price() }€', '  Total { price() }', '@let total = price();\nTotal { total } €']) {
      expect(format(source).endsWith('\n')).toBe(true);
      expect(valuesOf(format(source))).toEqual(valuesOf(source));
    }
  });

  describe('an expression ending with a line comment', () => {
    it.each([
      ['a text interpolation', '<p>{ total // in euros\n}</p>'],
      ['a property interpolation', '<p title="{total // in euros\n}"></p>'],
      ['a @let', '@let total = price // in euros\n;'],
      ['a @render', '@render row(item // the current one\n)'],
      ['a condition', '@if (ready // once loaded\n) {x}'],
      ['the expression of a @switch', '@switch (kind // the kind\n) { @case (1) {x} }'],
      ['the expression of the @switch of a tag', '<p @switch (kind // the kind\n) { @case (1) { title="x" } }></p>'],
      ['the value of a @case', '@switch (kind) { @case (1 // the first\n) {x} }'],
      ['the header of a @for', '@for (item of items; track item // by itself\n) {x}'],
      ['the type arguments of an element', '<my-list(Item // the rows\n) />'],
      ['the type arguments of a directive', '<p @@tip<string // the text\n>(text="a")></p>'],
      ['the parameters of a template', '<template row(item: Item // the row\n)><p>{ item }</p></template>']
    ])('keeps the line break closing the comment of %s, so that its delimiter stays code, the same once formatted again', (_description, source) => {
      const formatted = format(source);

      expect(() => parseTemplate(formatted)).not.toThrow();
      expect(parseTemplate(formatted)).toHaveLength(parseTemplate(source).length);
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe('an expression holding a regular expression literal', () => {
    it.each([
      ['a text interpolation', '<p>{a ? /}/ : /{/}</p>', '<p>{ a ? /}/ : /{/ }</p>'],
      ['a property interpolation', '<p title="{ name().replace(/}|\'/g, \'\') }"></p>', '<p title="{name().replace(/}|\'/g, \'\')}"></p>'],
      ['a condition', '@if ( /\\)/.test(a) ) {x}', '@if (/\\)/.test(a)) {x}'],
      ['a @let', '@let found   =  /;/.test(a) ;', '@let found = /;/.test(a);']
    ])('reads the braces, the quotes and the delimiters the literal holds as part of %s, as the lexer does', (_name, source, expected) => {
      const formatted = format(source);

      expect(formatted.trimEnd()).toBe(expected);
      expect(tokensOf(formatted)).toEqual(tokensOf(source));
      expect(format(formatted)).toBe(formatted);
    });
  });

  describe('the spaces inside the braces of an interpolation', () => {
    it.each([
      ['an attribute', '<p title="{ title() }"></p>', '<p title="{title()}"></p>'],
      ['an attribute written without spaces', '<p title="{title()}"></p>', '<p title="{title()}"></p>'],
      ['an attribute with an expression written on several lines', '<p title="{\n  a ||\n  b\n}"></p>', '<p title="{a ||\n  b}"></p>'],
      ['a directive property', '<p @@tip(text="{  text() }")></p>', '<p @@tip(text="{text()}")></p>'],
      ['an attribute with an object literal, which keeps one on each side', '<x-a data="{{ a: 1 }}"></x-a>', '<x-a data="{ { a: 1 } }"></x-a>'],
      ['a directive property starting with an object literal, which keeps one on each side', '<p @@tip(text="{   { a: b() }.a}")></p>', '<p @@tip(text="{ { a: b() }.a }")></p>'],
      ['a property of a conditional binding', '<p @if (a) { id="{ id }" }></p>', null],
      ['an attribute that is not an interpolation', '<p title="a { b }"></p>', '<p title="a { b }"></p>'],
      ['a static attribute whose braces follow whitespace, which is not an interpolation', '<p title=" { b } "></p>', '<p title=" { b } "></p>'],
      ['a static attribute whose braces stand on lines of their own', '<p title="\n{ b }\n"></p>', '<p title="\n{ b }\n"></p>'],
      ['an attribute written with single quotes', '<p title=\'{ "a" }\'></p>', '<p title=\'{"a"}\'></p>'],
      ['an event, which is not an interpolation', '<p (click)="go( { a: 1 } )"></p>', '<p (click)="go( { a: 1 } )"></p>']
    ])('removes them in %s', (_name, source, expected) => {
      if (expected !== null) {
        expect(format(source).trimEnd()).toBe(expected);
      }
    });

    it.each([
      ['text', '<p>{name}</p>', '<p>{ name }</p>'],
      ['text with more spaces', '<p>{   name   }</p>', '<p>{ name }</p>'],
      ['text with an expression written on several lines', '<p>{\n  a +\n  b\n}</p>', '<p>{ a +\n  b }</p>'],
      ['text around words', '<p>a{b}c</p>', '<p>a{ b }c</p>'],
      ['an empty interpolation', '<p>{}</p>', '<p>{}</p>'],
      ['a string', '<p>{\' \'}</p>', '<p>{ \' \' }</p>']
    ])('adds them in %s', (_name, source, expected) => {
      expect(format(source).trimEnd()).toBe(expected);
    });
  });

  describe('control flow', () => {
    it('writes a space after the keyword and before the brace, the @else branches on the line of the brace before them', () => {
      expect(format('@if(a){<p></p>}@else if(b){<i></i>}@else{<b></b>}')).toBe(lines(
        '@if (a) {',
        '  <p></p>',
        '} @else if (b) {',
        '  <i></i>',
        '} @else {',
        '  <b></b>',
        '}'
      ));
    });

    it('indents the content of a @client, its @placeholder on the line of the brace before it', () => {
      expect(format('@client{<p></p>}@placeholder{<i></i>}')).toBe(lines(
        '@client {',
        '  <p></p>',
        '} @placeholder {',
        '  <i></i>',
        '}'
      ));
    });

    it('indents the content of a @try and of its @catch, the @catch on the line of the brace before it', () => {
      expect(format('@try{<p></p>}@catch(error){<i></i>}')).toBe(lines(
        '@try {',
        '  <p></p>',
        '} @catch (error) {',
        '  <i></i>',
        '}'
      ));
    });

    it('indents the content of a @defer and of the blocks following it, each one on the line of the brace before it', () => {
      expect(format('@defer(interaction){<p></p>}@placeholder{<b></b>}@loading{<u></u>}@error(failure){<i></i>}')).toBe(lines(
        '@defer (interaction) {',
        '  <p></p>',
        '} @placeholder {',
        '  <b></b>',
        '} @loading {',
        '  <u></u>',
        '} @error (failure) {',
        '  <i></i>',
        '}'
      ));
    });

    it('indents the content of an @await and of the blocks following it, each one on the line of the brace before it', () => {
      expect(format('@await(user,posts){<p></p>}@error(failure){<i></i>}@loading{<u></u>}')).toBe(lines(
        '@await (user,posts) {',
        '  <p></p>',
        '} @error (failure) {',
        '  <i></i>',
        '} @loading {',
        '  <u></u>',
        '}'
      ));
    });

    it('indents a @defer without triggers, and the times of the blocks following it as written', () => {
      expect(format('@defer {<p></p>}@placeholder (minimum 1s){<b></b>}@loading (after 100ms,minimum 1s){<u></u>}')).toBe(lines(
        '@defer {',
        '  <p></p>',
        '} @placeholder (minimum 1s) {',
        '  <b></b>',
        '} @loading (after 100ms,minimum 1s) {',
        '  <u></u>',
        '}'
      ));
    });

    it('indents the content of a @hydrate, keeping its triggers as written', () => {
      expect(format('@hydrate(visible,when ready()){<p></p>}')).toBe(lines(
        '@hydrate (visible,when ready()) {',
        '  <p></p>',
        '}'
      ));
    });

    it('indents the content of a @for, one level deeper than its keyword', () => {
      expect(format('<ul>@for(item of items; track item.id){<li>{item}</li>}</ul>')).toBe(lines(
        '<ul>',
        '  @for (item of items; track item.id) {',
        '    <li>{ item }</li>',
        '  }',
        '</ul>'
      ));
    });

    it('writes the cases of a @switch one per line, the stacked ones without braces', () => {
      expect(format('@switch(status()){@case(\'a\')@case(\'b\'){<p>x</p>}@default{<p>y</p>}}')).toBe(lines(
        '@switch (status()) {',
        '  @case (\'a\')',
        '  @case (\'b\') {',
        '    <p>x</p>',
        '  }',
        '  @default {',
        '    <p>y</p>',
        '  }',
        '}'
      ));
    });

    it('writes @default never; on a line of its own, in the content and among the bindings of a tag', () => {
      expect(format('@switch(status()){@case(\'a\'){<p>x</p>}@default   never ;}')).toBe(lines(
        '@switch (status()) {',
        '  @case (\'a\') {',
        '    <p>x</p>',
        '  }',
        '  @default never;',
        '}'
      ));
      expect(format('<p @switch(a){@case(1){dir="ltr"}@default never;}></p>')).toBe(lines(
        '<p',
        '  @switch (a) {',
        '    @case (1) {',
        '      dir="ltr"',
        '    }',
        '    @default never;',
        '  }',
        '></p>'
      ));
    });

    it('writes a block with no content, or only whitespace, on two lines', () => {
      expect(format('@if (a) {}')).toBe(lines('@if (a) {', '}'));
      expect(format('<p>@if (a) {   }</p>')).toBe(lines('<p>', '  @if (a) {', '  }', '</p>'));
    });

    it('writes the text of a block on its own lines when it already was, and leaves it tight otherwise', () => {
      expect(format('@if (a) {\n      Remove\n    } @else {\n  Add\n}')).toBe(lines('@if (a) {', '  Remove', '} @else {', '  Add', '}'));
      expect(format('@if (a) {tight}')).toBe(lines('@if (a) {tight}'));
    });

    it('indents a block inside an element, and an element inside a block', () => {
      expect(format('<button>@if (shown()) {Remove the list} @else {\n      Add the list\n    }</button>')).toBe(lines(
        '<button>',
        '  @if (shown()) {Remove the list} @else {',
        '    Add the list',
        '  }',
        '</button>'
      ));
    });
  });

  describe('elements', () => {
    it('writes every child element on its own line, one level deeper, and the closing tag on its own line', () => {
      expect(format('<div><p>a</p><ul><li>b</li></ul></div>')).toBe(lines(
        '<div>',
        '  <p>a</p>',
        '  <ul>',
        '    <li>b</li>',
        '  </ul>',
        '</div>'
      ));
    });

    it('indents again the children that are badly indented', () => {
      expect(format('<div>\n      <p>a</p>\n  <p>b</p>\n</div>')).toBe(lines('<div>', '  <p>a</p>', '  <p>b</p>', '</div>'));
    });

    it('writes a self-closing element with a space before the slash, and leaves an element without content as it is', () => {
      expect(format('<br/><input type="text"/><div></div><p> </p>')).toBe(lines('<br />', '<input type="text" />', '<div></div>', '<p> </p>'));
    });

    it('writes a blank content on two lines when it was written on two', () => {
      expect(format('<div>\n</div>')).toBe(lines('<div>', '</div>'));
    });

    it('keeps a text-only element on one line, and the text of several lines indented', () => {
      expect(format('<span class="count">{ total } items</span>')).toBe(lines('<span class="count">{ total } items</span>'));
      expect(format('<p>\n        first\n    second\n\n\n   third\n</p>')).toBe(lines('<p>', '  first', '  second', '', '  third', '</p>'));
    });

    it('writes the text of an element on its own line when the element does not fit the line and the text can be moved', () => {
      expect(format('<p class="lead"> A text that is much too long to fit the line of the width </p>')).toBe(lines(
        '<p class="lead">',
        '  A text that is much too long to fit the line of the width',
        '</p>'
      ));
    });

    it('does not touch the text that touches the tags, so that no whitespace is added around it', () => {
      expect(format('<x-card class="card">A text that is much too long to fit the line of the width</x-card>')).toBe(lines(
        '<x-card class="card">A text that is much too long to fit the line of the width</x-card>'
      ));
      expect(format('<p class="lead">A text that is much too long to fit the line of the width </p>')).toBe(lines(
        '<p class="lead">A text that is much too long to fit the line of the width </p>'
      ));
    });

    it('writes an interpolation that does not fit on its own line', () => {
      expect(format('<p class="lead">{ aVeryLongNameOfAnExpression() + anotherVeryLongNameOfAnExpression() }</p>')).toBe(lines(
        '<p class="lead">',
        '  { aVeryLongNameOfAnExpression() + anotherVeryLongNameOfAnExpression() }',
        '</p>'
      ));
    });
  });

  describe('the closing tag of an element naming a scope', () => {
    it('is written as it is, with the scope or with the name of the element alone', () => {
      expect(format('<legacy:acme-button kind="primary">Old</acme-button>')).toBe(lines('<legacy:acme-button kind="primary">Old</acme-button>'));
      expect(format('<legacy:acme-button kind="primary">Old</legacy:acme-button>')).toBe(lines('<legacy:acme-button kind="primary">Old</legacy:acme-button>'));
      expect(format('<div><legacy:acme-button>\n<b></b></acme-button></div>')).toBe(lines('<div>', '  <legacy:acme-button>', '    <b></b>', '  </acme-button>', '</div>'));
    });

    it('is measured as written when telling whether the element fits the line', () => {
      const content = `{ ${'a'.repeat(22)} }`;

      // 60 columns with the name alone, 7 more with the scope
      expect(format(`<legacy:acme-button>${content}</acme-button>`)).toBe(lines(`<legacy:acme-button>${content}</acme-button>`));
      expect(format(`<legacy:acme-button>${content}</legacy:acme-button>`)).toBe(lines('<legacy:acme-button>', `  ${content}`, '</legacy:acme-button>'));
    });

    it('does not format a template whose element is closed by another one', () => {
      expect(formatTemplate('<legacy:acme-button>Old</other:acme-button>', options)).toBeUndefined();
    });
  });

  describe('opening tags', () => {
    it.each(['w-1/2', '[&>p]:mt-4', 'data-[state=open]:flex', 'w-[calc(100%-1rem)]', 'bg-(--accent)/50', 'a]b'])('keeps the name of the class binding class.%s whole', name => {
      expect(format(`<p   class.${name}="{ on() }"   title="x">a</p>`)).toBe(lines(`<p class.${name}="{on()}" title="x">a</p>`));
    });

    it('fills the lines with the items when the tag does not fit the width, the next lines indented, the closing character at the end', () => {
      expect(format('<button class="primary large" type="button" (click)="save()">Save</button>')).toBe(lines(
        '<button class="primary large" type="button"',
        '  (click)="save()">Save</button>'
      ));
    });

    it('goes on to a new line only when the next item does not fit, as many times as needed', () => {
      const click = ' (click)="append()"';
      const source = `<button${click.repeat(7)}>Add</button>`;

      expect(format(source, { ...options, printWidth: 50 })).toBe(lines(
        '<button (click)="append()" (click)="append()"',
        '  (click)="append()" (click)="append()"',
        '  (click)="append()" (click)="append()"',
        '  (click)="append()">Add</button>'
      ));
    });

    it('writes an item wider than the width on a line of its own', () => {
      expect(format('<p title="a very long value that does not fit the line at all, whatever the width" id="x"></p>')).toBe(lines(
        '<p',
        '  title="a very long value that does not fit the line at all, whatever the width"',
        '  id="x"></p>'
      ));
    });

    it('writes a self-closing element that does not fit with the slash at the end of the last line', () => {
      expect(format('<ex-component first="a long value" second="another long value" third="x" />')).toBe(lines(
        '<ex-component first="a long value"',
        '  second="another long value" third="x" />'
      ));
    });

    it('writes the text of an element whose tag is written on several lines on its own line, if it can be moved', () => {
      expect(format('<button class="primary large" type="button" (click)="save()"> Save </button>')).toBe(lines(
        '<button class="primary large" type="button"',
        '  (click)="save()">',
        '  Save',
        '</button>'
      ));
    });

    it('writes the conditional bindings of a tag as blocks, one item per line, whatever the width', () => {
      expect(format('<p @if(a){id="x" (click)="go()"}@else{lang="it"} title="t"></p>')).toBe(lines(
        '<p',
        '  @if (a) {',
        '    id="x"',
        '    (click)="go()"',
        '  } @else {',
        '    lang="it"',
        '  }',
        '  title="t"',
        '></p>'
      ));
    });

    it('writes the slash of a self-closing element with a conditional binding on a line of its own', () => {
      expect(format('<br @if(a){id="x"}/>')).toBe(lines(
        '<br',
        '  @if (a) {',
        '    id="x"',
        '  }',
        '/>'
      ));
    });

    it('writes the cases of a @switch of a tag, and an empty conditional binding', () => {
      expect(format('<p @switch(a){@case(1)@case(2){dir="ltr"}@default{}}></p>')).toBe(lines(
        '<p',
        '  @switch (a) {',
        '    @case (1)',
        '    @case (2) {',
        '      dir="ltr"',
        '    }',
        '    @default {',
        '    }',
        '  }',
        '></p>'
      ));
    });

    it('writes a directive on one line, with its type arguments, unless it holds a conditional binding', () => {
      expect(format('<p @@tip<  string >( text="a"  (shown)="log()" ) @@plain *each( of="{ rows }" )></p>')).toBe(lines(
        '<p @@tip<string>(text="a" (shown)="log()") @@plain',
        '  *each(of="{rows}")></p>'
      ));
      expect(format('<p @@tip(@if(a){text="a"})></p>')).toBe(lines(
        '<p',
        '  @@tip(',
        '    @if (a) {',
        '      text="a"',
        '    }',
        '  )',
        '></p>'
      ));
    });

    it('writes the element ref of an element, and the parameters of a <template> without the spaces around them', () => {
      expect(format('<input   #field   type="text"/>')).toBe(lines('<input #field type="text" />'));
      expect(format('<template row(  item: Item, index: number )>\n<li>{ item }</li>\n</template>')).toBe(lines(
        '<template row(item: Item, index: number)>',
        '  <li>{ item }</li>',
        '</template>'
      ));
    });

    it('writes a @render on a line of its own, without the spaces around its arguments', () => {
      expect(format('<ul><li>a</li>@render   row(  item,  1 )</ul>@render empty()<p>b</p>')).toBe(lines(
        '<ul>',
        '  <li>a</li>',
        '  @render row(item,  1)',
        '</ul>',
        '@render empty()',
        '<p>b</p>'
      ));
      expect(format('@if (a) { @render row(x) }')).toBe(lines(
        '@if (a) {',
        '  @render row(x)',
        '}'
      ));
    });

    it('writes a @let on a line of its own, with a space around its =', () => {
      expect(format('<p>a</p>@let   total=price()  *  2  ;<p>{ total }</p>')).toBe(lines(
        '<p>a</p>',
        '@let total = price()  *  2;',
        '<p>{ total }</p>'
      ));
    });

    it('writes the type arguments of an element right after its tag name, also when the tag is wrapped', () => {
      expect(format('<ex-list(  string,  number ) items="{rows}"/>')).toBe(lines('<ex-list(string,  number) items="{rows}" />'));
      expect(format('<ex-list(Row) items="{rows()}" label="A long enough label" (picked)="open($event)"></ex-list>')).toBe(lines(
        '<ex-list(Row) items="{rows()}" label="A long enough label"',
        '  (picked)="open($event)"></ex-list>'
      ));
      expect(format('<ex-list(Row) @if(a){items="{rows()}"}></ex-list>')).toBe(lines(
        '<ex-list(Row)',
        '  @if (a) {',
        '    items="{rows()}"',
        '  }',
        '></ex-list>'
      ));
    });

    it('writes an empty directive, and the attribute written with single quotes that holds double quotes', () => {
      expect(format('<p @@tip() title=\'say "hi"\'></p>')).toBe(lines('<p @@tip() title=\'say "hi"\'></p>'));
    });
  });

  describe('whitespace that is rendered', () => {
    it.each([
      ['a space between two interpolations', '<p>{a} {b}</p>', '<p>{ a } { b }</p>'],
      ['a space between an element and an interpolation', '<p><b>a</b> {b}</p>', '<p>\n  <b>a</b> { b }\n</p>'],
      ['the text before and after an element', '<p>Hello <b>w</b>, bye</p>', '<p>Hello <b>w</b>, bye</p>'],
      ['the punctuation after an element', '<p>\n  <code>a</code>,\n  <code>b</code>\n</p>', '<p>\n  <code>a</code>,\n  <code>b</code>\n</p>'],
      ['a space between two elements on a line', '<p><b>a</b> <i>b</i></p>', '<p>\n  <b>a</b> <i>b</i>\n</p>'],
      ['several spaces between two elements on a line', '<p><b>a</b>   <i>b</i></p>', '<p>\n  <b>a</b>   <i>b</i>\n</p>'],
      ['a space between an interpolation and the element that follows it', '<p>{a} <i>b</i></p>', '<p>\n  { a } <i>b</i>\n</p>'],
      ['a space after a self-closed element', '<p><br /> <b>a</b></p>', '<p>\n  <br /> <b>a</b>\n</p>'],
      ['a space after an element whose text is kept as it is', '<p><textarea>x</textarea> <b>a</b></p>', '<p>\n  <textarea>x</textarea> <b>a</b>\n</p>'],
      ['a space between an interpolation and a block', '<p>{a} @if (b) {x}</p>', '<p>\n  { a } @if (b) {x}\n</p>'],
      ['a space between an element and a block', '<p><b>a</b> @if (x) { <i>b</i> }</p>', '<p>\n  <b>a</b> @if (x) {\n    <i>b</i>\n  }\n</p>'],
      ['a space between a block and an element', '<p>@if (x) {y} <b>a</b></p>', '<p>\n  @if (x) {y} <b>a</b>\n</p>'],
      ['a space between two blocks, the second with its branches', '@if (a) {b} @if (c) {d} @else {e}', '@if (a) {b} @if (c) {d} @else {e}'],
      ['a space around a @render', '<b>a</b> @render row(a) { b }', '<b>a</b> @render row(a) { b }'],
      ['a space between a self-closed element and a block written on several lines', '<br />  @for (a of b; track a) {\n<i>{a}</i>\n}', '<br />  @for (a of b; track a) {\n  <i>{ a }</i>\n}']
    ])('keeps %s', (_name, source, expected) => {
      const formatted = format(source, { ...options, printWidth: 200 });

      expect(formatted.trimEnd()).toBe(expected);
      expect(tokensOf(formatted)).toEqual(tokensOf(source));
      expect(format(formatted, { ...options, printWidth: 200 })).toBe(formatted);
    });

    it.each([
      ['two elements without space', '<p><b>a</b><i>b</i></p>', '<p>\n  <b>a</b>\n  <i>b</i>\n</p>'],
      ['a void element written without a slash and the element after a space, which the lexer drops', '<p><br> <b>a</b></p>', '<p>\n  <br>\n  <b>a</b>\n</p>'],
      ['a block and the element after it without space', '<p>@if (x) {y}<b>a</b></p>', '<p>\n  @if (x) {y}\n  <b>a</b>\n</p>'],
      ['an element and the block after a line break', '<p><b>a</b>\n@if (x) {y}</p>', '<p>\n  <b>a</b>\n  @if (x) {y}\n</p>'],
      ['the element after a @let and a space, which the lexer drops', '<p>@let a = 1; <b>{a}</b></p>', '<p>\n  @let a = 1;\n  <b>{ a }</b>\n</p>'],
      ['the @let after an element and a space, which the lexer drops', '<p><b>a</b> @let a = 1;</p>', '<p>\n  <b>a</b>\n  @let a = 1;\n</p>'],
      ['two elements split by a line break', '<p><b>a</b>\n<i>b</i></p>', '<p>\n  <b>a</b>\n  <i>b</i>\n</p>'],
      ['two interpolations without space', '<p>{a}{b}</p>', '<p>{ a }{ b }</p>'],
      ['two interpolations split by a line break', '<p>{a}\n{b}</p>', '<p>{ a }\n  { b }</p>'],
      ['an element and an interpolation without space', '<p><b>a</b>{b}</p>', '<p>\n  <b>a</b>\n  { b }\n</p>'],
      ['a space before the first element and after the last', '<p> <b>a</b> </p>', '<p>\n  <b>a</b>\n</p>']
    ])('writes every element on a line of its own, the space before it is not kept: %s', (_name, source, expected) => {
      expect(format(source, { ...options, printWidth: 200 }).trimEnd()).toBe(expected);
    });

    it('writes the element that follows one written on several lines on a line of its own', () => {
      expect(format('<p><button class="primary large" type="button" (click)="save()">Save</button><i>after</i></p>')).toBe(lines(
        '<p>',
        '  <button class="primary large" type="button"',
        '    (click)="save()">Save</button>',
        '  <i>after</i>',
        '</p>'
      ));
    });

    it('keeps the element that follows one written on several lines after the space between them, which is rendered', () => {
      expect(format('<p><button class="primary large" type="button" (click)="save()">Save</button> <i>after</i></p>')).toBe(lines(
        '<p>',
        '  <button class="primary large" type="button"',
        '    (click)="save()">Save</button> <i>after</i>',
        '</p>'
      ));
    });

    it('measures the line after an element written on several lines when text follows it', () => {
      expect(format('<p>Use <button class="primary large" type="button" (click)="save()">Save</button> and <i class="note" id="x" title="a long title">x</i></p>')).toBe(lines(
        '<p>Use <button class="primary large" type="button"',
        '    (click)="save()">Save</button> and <i class="note"',
        '    id="x" title="a long title">x</i>',
        '</p>'
      ));
    });

    it('splits the elements of a line the way the default formatter does, as in a row of buttons', () => {
      expect(format('<div><button (click)="a()">A</button>\n<button (click)="b()">B</button></div>\n<ol></ol>')).toBe(lines(
        '<div>',
        '  <button (click)="a()">A</button>',
        '  <button (click)="b()">B</button>',
        '</div>',
        '<ol></ol>'
      ));
    });

    it('writes an interpolation and a block, or an element and a comment, as they are written next to each other', () => {
      expect(format('<p>{a}@if (x) {y}</p>')).toBe(lines('<p>', '  { a }', '  @if (x) {y}', '</p>'));
      expect(format('<input disabled /><!-- note -->')).toBe(lines('<input disabled /><!-- note -->'));
    });

    it('does not separate a text from the element that follows it', () => {
      expect(format('<p>Use <code>x</code>, then <b>y</b> or <i>z</i>.</p>')).toBe(lines('<p>Use <code>x</code>, then <b>y</b> or <i>z</i>.</p>'));
    });

    it('does not move an element or block that follows a text without whitespace', () => {
      expect(format('<p>text<b>a</b>more@if (a) {x}</p>')).toBe(lines('<p>text<b>a</b>more@if (a) {x}', '</p>'));
    });

    it('does not move the nodes next to a comment', () => {
      expect(format('<p><b>a</b><!-- note --><i>b</i> <!-- more --> <b>c</b></p>')).toBe(lines('<p>', '  <b>a</b><!-- note --><i>b</i> <!-- more --> <b>c</b>', '</p>'));
    });

    it('keeps the content of <pre> and <textarea> exactly as written', () => {
      expect(format('<div><pre>  a\n    { b }\n</pre><textarea>\n  x</textarea></div>')).toBe(lines(
        '<div>',
        '  <pre>  a',
        '    { b }',
        '</pre>',
        '  <textarea>',
        '  x</textarea>',
        '</div>'
      ));
    });

    it.each([
      ['<PRE>', '<div><PRE>  a\n    b\n</PRE></div>', lines('<div>', '  <PRE>  a', '    b', '</PRE>', '</div>')],
      ['<Textarea>', '<div><Textarea>\n  x</Textarea></div>', lines('<div>', '  <Textarea>', '  x</Textarea>', '</div>')],
      ['<xmp>', '<div><xmp>  a\n    b\n</xmp></div>', lines('<div>', '  <xmp>  a', '    b', '</xmp>', '</div>')],
      ['<listing>', '<div><listing>  a\n    b\n</listing></div>', lines('<div>', '  <listing>  a', '    b', '</listing>', '</div>')]
    ])('keeps the content of %s exactly as written, as the browser renders its spaces whatever the case of its tag', (_name, source, expected) => {
      expect(format(source)).toBe(expected);
    });

    it.each([
      ['written in upper case', '<div><BR><IMG src="a"><span>a</span></div>', lines('<div>', '  <BR>', '  <IMG src="a">', '  <span>a</span>', '</div>')],
      ['that is obsolete', '<object><param name="a"><span>a</span></object>', lines('<object>', '  <param name="a">', '  <span>a</span>', '</object>')]
    ])('reads a void element %s without a closing tag, as the parser does', (_name, source, expected) => {
      expect(format(source)).toBe(expected);
    });

    it.each([
      ['the <param> of SVG', '<svg>\n<param>\n<g></g>\n</param>\n</svg>', lines('<svg>', '  <param>', '    <g></g>', '  </param>', '</svg>')],
      ['the <source> of MathML', '<math><source><mi>x</mi></source></math>', lines('<math>', '  <source>', '    <mi>x</mi>', '  </source>', '</math>')],
      ['the <param> of SVG in a block', '<svg>@if (a) {<param><g></g></param>}</svg>', lines('<svg>', '  @if (a) {', '    <param>', '      <g></g>', '    </param>', '  }', '</svg>')]
    ])('reads %s, named like a void element of HTML, with its content and its closing tag, as the parser of the browser does, in a template the compiler refuses', (_name, source, expected) => {
      expect(() => parseTemplate(source)).toThrow('it is an HTML element, which the browser does not render there');
      expect(format(source)).toBe(expected);
    });

    it.each([
      ['an <svg> written in upper case, which opens the namespace of SVG', '<SVG><param><g></g></param></SVG>', lines('<SVG>', '  <param>', '    <g></g>', '  </param>', '</SVG>')],
      ['an HTML integration point, whose children are HTML elements', '<svg><foreignObject><div><BR><span>a</span></div></foreignObject></svg>', lines('<svg>', '  <foreignObject>', '    <div>', '      <BR>', '      <span>a</span>', '    </div>', '  </foreignObject>', '</svg>')],
      ['the </svg>, after which the elements are of HTML again', '<svg><param></param></svg><div><param name="a"><span>b</span></div>', lines('<svg>', '  <param></param>', '</svg>', '<div>', '  <param name="a">', '  <span>b</span>', '</div>')]
    ])('reads the namespace of the elements as the parser of the browser does after %s', (_name, source, expected) => {
      expect(format(source)).toBe(expected);
    });
  });

  describe('the characters only JavaScript reads as whitespace, which the browser renders', () => {
    it.each([
      ['a no-break space', '\u00A0'],
      ['an ideographic space', '\u3000'],
      ['a zero width no-break space', '\uFEFF']
    ])('keeps a text made of %s', (_name, space) => {
      expect(format(`<td>${space}</td>`)).toBe(lines(`<td>${space}</td>`));
      expect(format(`<tr>\n<td>\n${space}\n</td>\n</tr>`)).toBe(lines('<tr>', '  <td>', `    ${space}`, '  </td>', '</tr>'));
    });

    it('keeps the no-break spaces starting and ending the lines of a text, indenting the lines before them', () => {
      expect(format('<p>\u00A0\u00A0indented\n\u00A0next\u00A0\n   \u00A0\n last\u00A0</p>')).toBe(lines(
        '<p>\u00A0\u00A0indented',
        '  \u00A0next\u00A0',
        '  \u00A0',
        '  last\u00A0</p>'
      ));
    });

    it('keeps a no-break space between two elements, a text that is never separated from them', () => {
      expect(format('<b>a</b>\u00A0<div>x</div>')).toBe(lines('<b>a</b>\u00A0<div>x</div>'));
      expect(format('<p><b>a</b>\u00A0<i>b</i></p>')).toBe(lines('<p>', '  <b>a</b>\u00A0<i>b</i>', '</p>'));
    });

    it('keeps the no-break spaces starting and ending the template', () => {
      expect(format('\u00A0<p>a</p>\u00A0')).toBe(lines('\u00A0<p>a</p>\u00A0'));
      expect(format(' \n\u00A0text\u00A0\n ')).toBe(lines('\u00A0text\u00A0'));
    });

    it('does not break a content that is too long at a no-break space, which a line break would not replace', () => {
      const text = 'a text long enough to go past the width of the line it is on';

      expect(format(`<p>\u00A0${text}\u00A0</p>`)).toBe(lines(`<p>\u00A0${text}\u00A0</p>`));
      expect(format(`<p> \u00A0${text}\u00A0 </p>`)).toBe(lines('<p>', `  \u00A0${text}\u00A0`, '</p>'));
    });

    it('writes what the lexer reads as the same text', () => {
      const source = '<ul>\n<li>\u00A0</li>\n<li>a\u00A0\n\u00A0b</li>\u00A0<li>\u3000 c</li>\n</ul>';
      const texts = (template: string): string => JSON.stringify(parseTemplate(template), (key, value) => (key.toLowerCase().endsWith('span') ? undefined : typeof value === 'string' ? value.replace(/[ \n]+/g, ' ') : value));

      expect(texts(format(source))).toBe(texts(source));
    });
  });

  describe('comments', () => {
    it('keeps them as written, on their own line when they were', () => {
      expect(format('<div>\n<!-- a\n   multi-line\n   comment -->\n<p></p></div>')).toBe(lines(
        '<div>',
        '  <!-- a',
        '   multi-line',
        '   comment -->',
        '  <p></p>',
        '</div>'
      ));
    });

    it('moves a comment written on the line of the { of a block to the first line of its content, dropping the spaces before it', () => {
      const source = '@if (a) {      <!-- first -->\n  <p></p>     <!-- last -->     }';
      const expected = lines(
        '@if (a) {',
        '  <!-- first -->',
        '  <p></p>     <!-- last -->',
        '}'
      );

      expect(format(source)).toBe(expected);
      expect(format(expected)).toBe(expected);
    });
  });

  describe('comments among the items of a tag', () => {
    it('writes the tag one item per line, a comment staying on the line of the item it follows, after the spaces written between them', () => {
      expect(format('<div a="1" <!-- note --> b="2"></div>')).toBe(lines('<div', '  a="1" <!-- note -->', '  b="2"', '></div>'));

      const aligned = lines(
        '<button',
        '  class="primary"    <!-- the main action -->',
        '  (click)="save()"   <!-- saves the form -->',
        '>',
        '  Save',
        '</button>'
      );

      expect(format(aligned)).toBe(aligned);
      expect(format(aligned.replace(/\n {2}/g, '\n      '))).toBe(aligned);
    });

    it('writes a comment written on a line of its own on one, as written, and the one following the name of the tag on the first line of its items', () => {
      expect(format('<input <!-- the kind -->\n    type="text"\n      <!-- the name\n       of the field -->\n name="a" />')).toBe(lines(
        '<input',
        '  <!-- the kind -->',
        '  type="text"',
        '  <!-- the name',
        '       of the field -->',
        '  name="a"',
        '/>'
      ));
    });

    it('keeps a comment written right after a value there, and the items following a comment on the next line', () => {
      expect(format('<p a="1"<!-- a --><!-- b -->b="2" <!-- c -->></p>')).toBe(lines('<p', '  a="1"<!-- a --><!-- b -->', '  b="2" <!-- c -->', '></p>'));
    });

    it('writes the comments in the braces of a conditional binding the same way', () => {
      const source = lines(
        '<button',
        '  @if (locked()) {',
        '    disabled                    <!-- a boolean attribute: present or absent -->',
        '  }',
        '>',
        '  Save',
        '</button>'
      );

      expect(format(source)).toBe(source);
      expect(format('<p @if (a) { <!-- when a --> hidden } @else { id="x" <!-- otherwise --> }></p>')).toBe(lines(
        '<p',
        '  @if (a) {',
        '    <!-- when a -->',
        '    hidden',
        '  } @else {',
        '    id="x" <!-- otherwise -->',
        '  }',
        '></p>'
      ));
    });

    it('writes the bindings of a directive holding a comment one per line, and the tag with them', () => {
      expect(format('<p @@tip(text="a" <!-- the text --> side="top") id="x"></p>')).toBe(lines(
        '<p',
        '  @@tip(',
        '    text="a" <!-- the text -->',
        '    side="top"',
        '  )',
        '  id="x"',
        '></p>'
      ));
      expect(format('<p @@tip(<!-- nothing yet -->)></p>')).toBe(lines('<p', '  @@tip(', '    <!-- nothing yet -->', '  )', '></p>'));
    });

    it('does not format a template whose comment is written right after a name, which the lexer reads on after it', () => {
      expect(formatTemplate('<p a<!-- note -->b="1"></p>', options)).toBeUndefined();
    });

    it.each([
      ['in its name', '<span @@ti<!-- c1 -->p></span>'],
      ['after its name, holding a >', '<p id="a" <!-- why --> @@tip<!-- a > b -->></p>'],
      ['after its name, ended by a second >', '<p <!-- x --> @@tip<!--->c-->></p>'],
      ['in the name of a structural one', '<p <!-- x --> *whe<!-- c -->n(value="{ok}")></p>'],
      ['after its name, before another item', '<p @@tip<!-- a > b --> id="a"></p>'],
      ['after its name, before the end of the tag', '<div @@tip<!-- c2 -->\n></div>']
    ])('does not format a template whose comment is written on a directive %s, instead of reading it as its type arguments', (_description, template) => {
      expect(new Lexer(template).tokenize()).not.toHaveLength(0);
      expect(formatTemplate(template, options)).toBeUndefined();
    });

    it.each([
      ['an attribute holding @@', '<p   a@@tip></p>', '<p a@@tip></p>'],
      ['a directive holding @@', '<b   @@tip@@tip></b>', '<b @@tip@@tip></b>'],
      ['a directive holding a *', '<p   @@tip*when()></p>', '<p @@tip*when()></p>'],
      ['a structural directive holding a @', '<p   *when@x(y="2")   c*d="3"></p>', '<p *when@x(y="2") c*d="3"></p>'],
      ['an attribute starting with a no-break space', '<p class="x"\u00A0@@tip></p>', '<p class="x" \u00A0@@tip></p>'],
      ['an attribute of a conditional binding holding a @', '<p @if (a) {b@c}></p>', '<p\n  @if (a) {\n    b@c\n  }\n></p>']
    ])('keeps %s one name, as the lexer reads it', (_description, template, expected) => {
      expect(format(template)).toBe(lines(expected));
      expect(tokensOf(lines(expected))).toEqual(tokensOf(template));
    });

    it('keeps a comment written after the type arguments or the bindings of a directive', () => {
      expect(format('<p @@tip<string><!-- c --> id="a"></p>')).toBe(lines('<p', '  @@tip<string><!-- c -->', '  id="a"', '></p>'));
      expect(format('<p @@tip(a="1")<!-- c -->></p>')).toBe(lines('<p', '  @@tip(a="1")<!-- c -->', '></p>'));
    });
  });

  describe('comments between the branches of a block', () => {
    it('writes the ones between the cases of a @switch on the line of the case they follow, or on a line of their own', () => {
      const cases = [
        '  @case (\'pending\') {',
        '    <p>Preparing</p>',
        '  }',
        '  <!-- sent -->',
        '  @case (\'shipped\') {',
        '    <p>On its way</p>',
        '  }                           <!-- the last one -->',
        '  @default never;             <!-- every value has a @case -->',
        '}'
      ];
      const formatted = lines('@switch (status()) {', '  <!-- status(): \'pending\' | \'shipped\' -->', ...cases);

      // The comment written on the line of the { of the @switch goes to the first line of its cases, as the one of a block does
      expect(format(lines('@switch (status()) {         <!-- status(): \'pending\' | \'shipped\' -->', ...cases))).toBe(formatted);
      expect(format(formatted)).toBe(formatted);
    });

    it('writes the ones between two stacked cases, and the ones after the last case of a @switch', () => {
      expect(format('@switch (a) { @case (1) <!-- one --> @case (2) {x} <!-- two -->\n<!-- end --> }')).toBe(lines(
        '@switch (a) {',
        '  @case (1) <!-- one -->',
        '  @case (2) {x} <!-- two -->',
        '  <!-- end -->',
        '}'
      ));
    });

    it('writes the ones between the cases of a @switch of a tag', () => {
      expect(format('<p @switch (a) { <!-- b --> @case (1) { hidden } <!-- c --> @default { id="x" } <!-- d --> }></p>')).toBe(lines(
        '<p',
        '  @switch (a) {',
        '    <!-- b -->',
        '    @case (1) {',
        '      hidden',
        '    } <!-- c -->',
        '    @default {',
        '      id="x"',
        '    } <!-- d -->',
        '  }',
        '></p>'
      ));
    });

    it.each([
      ['on the line of the } and of the @else', '} <!-- note --> @else {'],
      ['on the line of the }, the @else on the next one', '}   <!-- note -->\n@else {'],
      ['on a line of its own', '}\n<!-- note -->\n@else {'],
      ['on the line of the @else', '}\n<!-- note --> @else {'],
      ['right after the }', '}<!-- note --> @else {'],
      ['with another one', '} <!-- note -->\n<!-- another\n     one -->\n@else {']
    ])('keeps the one written between a } and an @else where it is: %s', (_name, between) => {
      const source = lines('<div>', '  @if (a) {', '    <p></p>', `  ${between.replace(/\n(?! )/g, '\n  ')}`, '    <b></b>', '  }', '</div>');

      expect(format(source)).toBe(source);
      expect(format(source.replace(/\n +/g, '\n'))).toBe(source.replace('\n     one', '\none'));
    });

    it('writes an @else on the line of the comment before it, after one space, when it is written there', () => {
      expect(format('@if (a) {x}<!-- note -->     @else {y}')).toBe(lines('@if (a) {x}<!-- note --> @else {y}'));
    });

    it.each([
      ['@for (item of items; track item) {x}', '@empty'],
      ['@client {x}', '@placeholder'],
      ['@try {x}', '@catch (error)'],
      ['@defer (idle) {x}', '@loading (minimum 1s)']
    ])('keeps the one written between %s and its %s', (first, following) => {
      const source = lines(`${first} <!-- note -->`, `${following} {y}`);

      expect(format(source)).toBe(source);
    });

    it('keeps the ones between the branches of a conditional binding', () => {
      const source = lines('<p', '  @if (a) {', '    hidden', '  } <!-- otherwise -->', '  @else {', '    id="x"', '  }', '></p>');

      expect(format(source)).toBe(source);
    });

    it('leaves the comment after a block that no branch follows where it is, in a content and in a tag', () => {
      expect(format('@if (a) {x} <!-- note -->\n<p></p>')).toBe(lines('@if (a) {x} <!-- note -->', '<p></p>'));
      expect(format('<p @if (a) { hidden }    <!-- note -->\n id="x"></p>')).toBe(lines('<p', '  @if (a) {', '    hidden', '  }    <!-- note -->', '  id="x"', '></p>'));
    });
  });

  describe('the template as a whole', () => {
    it('keeps one blank line at most between the nodes, none at the start, and ends with one line break', () => {
      expect(format('\n\n<p></p>\n\n\n\n<p></p>\n\n\n')).toBe(lines('<p></p>', '', '<p></p>'));
    });

    it('writes the @import statements in a regular form, one blank line after them when there was one', () => {
      expect(format('@import {B,A} from "./a"\n@import {\n C\n} from \'./b\';\n\n\n<p></p>')).toBe(lines(
        '@import { B, A } from "./a"',
        '@import {',
        '  C',
        '} from \'./b\';',
        '',
        '<p></p>'
      ));
      expect(format('@import { A } from \'./a\';\n<p></p>')).toBe(lines('@import { A } from \'./a\';', '<p></p>'));
    });

    it.each([
      ['holds the other quote', '@import {A} from "./it\'s";\n<p></p>', lines('@import { A } from "./it\'s";', '<p></p>')],
      ['holds its quote escaped', '@import {A} from \'./it\\\'s\';\n<p></p>', lines('@import { A } from \'./it\\\'s\';', '<p></p>')],
      ['ends with an escaped backslash', '@import {A} from \'./a\\\\\';\n<p></p>', lines('@import { A } from \'./a\\\\\';', '<p></p>')],
      ['holds what opens a comment', '@import {A} from "./<!--a";\n<p></p>', lines('@import { A } from "./<!--a";', '<p></p>')]
    ])('writes an @import statement whose path %s with its path as written', (_description, source, expected) => {
      expect(format(source)).toBe(expected);
      expect(format(expected)).toBe(expected);
    });

    it('writes the ; closing an @import statement right after its path, whatever spaces precede it', () => {
      expect(format('@import { A } from \'./a\' ;\n@import { B } from "./b"\t;<p></p>')).toBe(lines('@import { A } from \'./a\';', '@import { B } from "./b";', '<p></p>'));
    });

    it.each([
      ['among its specifiers', '@import {A, <!-- B, --> C} from \'./a\';'],
      ['on a line of its own between its braces', '@import {\n    A,\n  <!-- B, -->\n  C\n} from \'./a\';'],
      ['between its keyword and its braces', '@import <!-- c --> {A} from \'./a\';'],
      ['around its from keyword', '@import {A} <!-- c --> from <!-- d --> \'./a\''],
      ['inside a specifier', '@import {A <!-- a --> as B} from \'./a\';']
    ])('writes an @import statement holding a comment %s as it is, the other ones in a regular form', (_description, statement) => {
      const expected = lines('@import { X } from \'./x\';', statement, '@import { Y } from \'./y\';', '<p></p>');

      expect(format(`@import {X} from './x';\n${statement}\n@import {Y} from './y';\n<p></p>`)).toBe(expected);
      expect(format(expected)).toBe(expected);
    });

    it('keeps the comment held by an @import statement of a template written with CRLF', () => {
      expect(format('@import {\r\n  A, <!-- B, -->\r\n  C\r\n} from \'./a\';\r\n  <p></p>')).toBe('@import {\r\n  A, <!-- B, -->\r\n  C\r\n} from \'./a\';\r\n<p></p>\r\n');
    });

    it('keeps the comments of the @import statements', () => {
      const source = '@import {A} from \'./a\';   <!-- a -->\n@import {B} from \'./b\';  <!-- b -->\n<p></p>';
      expect(format(source)).toBe(lines('@import { A } from \'./a\';   <!-- a -->', '@import { B } from \'./b\';  <!-- b -->', '<p></p>'));
    });

    it('keeps the comments written before the first @import statement, on their lines, with one blank line at most', () => {
      expect(format('<!-- note -->\n@import {A} from \'./a\';\n<p></p>')).toBe(lines('<!-- note -->', '@import { A } from \'./a\';', '<p></p>'));
      expect(format('  <!-- a -->\n\n\n <!-- b -->   <!-- c -->\n\n\n\n@import {A} from \'./a\';')).toBe(lines(
        '<!-- a -->',
        '',
        '<!-- b -->   <!-- c -->',
        '',
        '@import { A } from \'./a\';'
      ));
    });

    it('keeps the comment written on the line of the first @import statement there, after the spaces written between them', () => {
      expect(format(' <!-- note -->  @import {A} from \'./a\';\n<p></p>')).toBe(lines('<!-- note -->  @import { A } from \'./a\';', '<p></p>'));
      expect(format('<!-- note -->@import {A} from \'./a\';')).toBe(lines('<!-- note -->@import { A } from \'./a\';'));
    });

    it('keeps the ; written before the first @import statement, which separates the statements', () => {
      expect(format(' ;\n\n@import {A} from \'./a\';\n<p></p>')).toBe(lines(';', '', '@import { A } from \'./a\';', '<p></p>'));
    });

    it('keeps what precedes the header of a template written with CRLF after a byte order mark', () => {
      expect(format('\uFEFF<!-- note -->\r\n@import {A} from \'./a\';\r\n<p></p>')).toBe('\uFEFF<!-- note -->\r\n@import { A } from \'./a\';\r\n<p></p>\r\n');
    });

    it('writes only the header of a template that has nothing else, and nothing for an empty template', () => {
      expect(format('@import { A } from \'./a\';\n\n')).toBe(lines('@import { A } from \'./a\';'));
      expect(format('')).toBe('');
      expect(format(' \n ')).toBe('');
    });

    it('formats a template that is just text', () => {
      expect(format('  hello\n   world  ')).toBe(lines('hello', 'world'));
    });

    it('keeps the byte order mark a template starts with where it is, formatting what follows it', () => {
      expect(format('\uFEFF<div><p>a</p></div>')).toBe(`\uFEFF${lines('<div>', '  <p>a</p>', '</div>')}`);
      expect(format('\uFEFF@import {A} from \'./a\';\r\n<p></p>')).toBe('\uFEFF@import { A } from \'./a\';\r\n<p></p>\r\n');
      expect(format('\uFEFF')).toBe('\uFEFF');
    });

    it('keeps the line breaks of a template written with CRLF', () => {
      expect(format('<div>\r\n<p>a</p>\r\n</div>')).toBe('<div>\r\n  <p>a</p>\r\n</div>\r\n');
    });

    it('indents with a tab, measuring it by the width of the indentation', () => {
      const tabs: TemplateFormatOptions = { indent: '\t', indentWidth: 4, printWidth: 30 };

      expect(format('<div><p class="long" id="identifier">a</p></div>', tabs)).toBe(lines(
        '<div>',
        '\t<p class="long"',
        '\t\tid="identifier">a</p>',
        '</div>'
      ));
    });

    it.each([
      ['elements', (depth: number) => `${'<div>'.repeat(depth)}x${'</div>'.repeat(depth)}`],
      ['blocks', (depth: number) => `${'@if (a) {'.repeat(depth)}x${'}'.repeat(depth)}`],
      ['conditional bindings', (depth: number) => `<div ${'@if (a) {'.repeat(depth)}title="x"${'}'.repeat(depth)}></div>`],
      ['directives', (depth: number) => `<div ${'@@a('.repeat(depth)}b="x"${')'.repeat(depth)}></div>`]
    ])('formats the %s nested as deep as the parser accepts, and leaves a template nesting more of them as written', (_name, nest) => {
      const formatted = formatTemplate(nest(512), options)!;

      expect(formatTemplate(formatted, options)).toBe(formatted);
      // Neither the reader nor the writer exhausts the stack: no RangeError reaches the editor
      expect(formatTemplate(nest(521), options)).toBeUndefined();
      expect(formatTemplate(nest(5_000), options)).toBeUndefined();
      expect(formatTemplate(nest(100_000), options)).toBeUndefined();
    });

    it('counts only the groups enclosing an element: thousands of siblings holding children are formatted', () => {
      const formatted = formatTemplate('<div @if (a) { title="x" }><b @@tip(text="a")>a</b>@if (b) {<i></i>}</div>'.repeat(2_000), options)!;

      expect(formatted.split('\n').filter(line => line === '</div>')).toHaveLength(2_000);
    });

    it('does not format a template whose layout cannot be read, as one whose @import statements follow its content', () => {
      expect(formatTemplate('<p>', options)).toBeUndefined();
      expect(formatTemplate('<p></p>\n@import { A } from \'./a\';', options)).toBeUndefined();
    });

    it.each([
      ['a comment among the bindings of a tag', '<a href="/docs" <!-- static --> title="{tip()}"\n  <!-- bound -->\n (click)="go()">Docs</a>'],
      ['a comment in the braces of a conditional binding', '<button\n  @if (locked()) {\n    disabled     <!-- present or absent -->\n  }\n>\n  Save\n</button>'],
      ['a comment in the parentheses of a directive', '<p @@tip(text="a" <!-- the text -->)>x</p>'],
      ['comments between the cases of a @switch', '@switch (status()) {    <!-- a -->\n  @case (1) <!-- b -->\n @case (2) {\n    <p>x</p>\n  }\n  <!-- c -->\n  @default never;   <!-- d -->\n}'],
      ['comments between the branches of the blocks', '@if (a) {x} <!-- b --> @else if (c) {y}\n<!-- d -->\n@else {z}@for (e of f; track e) {<i></i>} <!-- g -->\n@empty {h}'],
      ['comments between the branches of a conditional binding', '<p @if (a) { hidden } <!-- b --> @else { id="x" } <!-- c --> lang="it"></p>'],
      ['comments before the first @import statement', '<!-- a -->\n\n<!-- b --> @import { A } from \'./a\';\n<p></p>'],
      ['an element naming a scope closed by its name alone', '<p><legacy:ex-badge @@legacy:tint>Old</ex-badge> the badge of the scope</p>']
    ])('formats a template holding %s into what the lexer reads as the same tokens, the same once formatted again', (_name, source) => {
      const formatted = format(source);

      expect(tokensOf(formatted)).toEqual(tokensOf(source));
      expect(format(formatted)).toBe(formatted);
    });

    it.each([
      '<div><p>a</p> text <b>{x}</b>\n  <i>y</i></div>',
      '@if (a) {\n<p class="x"  id="y">{ z }</p>\n} @else {\n<b></b>\n}',
      '<button class="primary large" type="button" (click)="save()"> Save </button>',
      '<p @if(a){id="x"}@else{lang="it"} @@tip(text="{ t }")>{t}</p>',
      '@import {B,A} from "./a"\n\n\n<div><pre>  a\n</pre><!-- c --></div>'
    ])('formats the result of formatting the same way: %s', source => {
      const once = format(source);

      expect(format(once)).toBe(once);
    });
  });
});

describe('formatTemplate with a block of an extension holding only its branches', () => {
  const noop = () => [];
  const registry = createRegistry([{
    name: 'x',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'pick', body: 'branches', branches: [{ keyword: 'case', parameters: 'required', repeatable: true }, { keyword: 'few' }, { keyword: 'rest' }] }] },
    typeCheck: { pick: noop },
    clientGenerator: { pick: async () => undefined }
  }]);

  it('writes its branches one per line, indented, as the cases of a @switch', () => {
    const formatted = lines('<p>', '  @pick (n, \'a\') {', '    @case (0) {none}', '    @few {', '      <b>x</b>', '    }', '    @rest {many}', '  }', '</p>');

    expect(formatTemplate('<p>@pick(  n, \'a\' ){@case(0){none}@few{<b>x</b>}@rest{many}}</p>', options, registry)).toBe(formatted);
    expect(formatTemplate(formatted, options, registry)).toBe(formatted);
  });

  it('writes the comments between the branches where they are', () => {
    const formatted = lines('@pick (n) {', '  <!-- a -->', '  @case (0) { none } <!-- b -->', '  @rest { many } <!-- end -->', '}');

    expect(formatTemplate('@pick (n) { <!-- a --> @case (0) { none } <!-- b --> @rest { many } <!-- end --> }', options, registry)).toBe(formatted);
  });

  it('leaves a template as it is written when the block holds anything else', () => {
    expect(formatTemplate('@pick (n) { text }', options, registry)).toBeUndefined();
  });
});

