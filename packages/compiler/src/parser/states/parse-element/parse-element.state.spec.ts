import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { Token } from '../../../lexer/types/token.type';
import { Parser } from '../../parser/parser';
import { ASTNodeType } from '../../types/node.enum';
import { ElementNode } from '../../types/nodes/element-node.type';
import type { TemplateNode } from '../../types/nodes/template-node.type';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();
const parseTokens = (tokens: Token[]) => new Parser('', tokens).parse();

describe('parseElement', () => {
  it('parses an element with children', () => {
    const [node] = parse('<div>text<span></span></div>') as ElementNode[];
    expect(node.tagName).toBe('div');
    expect(node.children.map(c => c.type)).toEqual([ASTNodeType.Text, ASTNodeType.Element]);
  });

  it.each([
    ['a <script>', '<script>run()</script>', '<script> cannot be written in a template: the code of a component goes in its class, the scripts of the page in its HTML'],
    ['a <style>', '<style>p { color: red }</style>', '<style> cannot be written in a template: the styles of a component go in its stylesheet (styleUrl)'],
    ['a <SCRIPT> in upper case', '<SCRIPT src="a.js"></SCRIPT>', '<SCRIPT> cannot be written in a template'],
    ['a <style> in an <svg>', '<svg><style>{ css }</style></svg>', '<style> cannot be written in a template'],
    ['a <script> in a standard <template>', '<template><script>run()</script></template>', '<script> cannot be written in a template'],
    ['a <plaintext>', '<plaintext>x</plaintext><p>y</p>', '<plaintext> cannot be written in a template: the parser of the browser never closes it, reading as its text whatever follows it, the rest of the page included. Show a preformatted text with <pre>'],
    ['a <PLAINTEXT> in an <svg>', '<svg><PLAINTEXT>x</PLAINTEXT></svg>', '<PLAINTEXT> cannot be written in a template: the parser of the browser never closes it']
  ])('throws for %s, wherever it is', (_description, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it.each([
    ['a <math> in an <svg>', '<svg><math><mtext><xmp>{ v }</xmp></mtext></math></svg>', '<math> cannot be written inside SVG content: the parser of the browser reads it as an SVG element, not as MathML. Write it inside a <foreignObject>'],
    ['an <svg> in a <math>', '<math><svg><foreignObject><xmp>{ v }</xmp></foreignObject></svg></math>', '<svg> cannot be written inside MathML content: the parser of the browser reads it as a MathML element, not as SVG. Write it inside an <annotation-xml>'],
    ['an <svg> below an element of a <math>', '<math><mrow><svg></svg></mrow></math>', '<svg> cannot be written inside MathML content'],
    ['an <xmp> in an <mglyph>', '<math><mtext><mglyph><xmp>{ v }</xmp></mglyph></mtext></math>', '<xmp> cannot be written inside <mglyph>: the parser of the browser reads its content as markup there, not as text, so a value interpolated in it would be elements of the page. Write it out of the <mglyph>'],
    ['an <iframe> below an <malignmark>', '<math><mi><malignmark><b><iframe></iframe></b></malignmark></mi></math>', '<iframe> cannot be written inside <malignmark>'],
    ['an <xmp> in a <select>', '<select><xmp>{ v }</xmp></select>', '<xmp> cannot be written inside <select>'],
    ['a <noembed> below an <option> of a <select>', '<select><option>@if (a) {<noembed>{ v }</noembed>}</option></select>', '<noembed> cannot be written inside <select>'],
    ['a <noframes> in a <select>', '<select><noframes></noframes></select>', '<noframes> cannot be written inside <select>'],
    ['a component in an <svg>', '<svg><x-inner></x-inner></svg>', '<x-inner> cannot be written inside SVG content: the parser of the browser creates no custom element there, and reads what the server writes for it as markup. Write it inside an element whose content is HTML, as a <foreignObject>'],
    ['a component in a <math>', '<math><mrow><x-inner /></mrow></math>', '<x-inner> cannot be written inside MathML content'],
    ['a component in an <mglyph>', '<math><mtext><mglyph><x-inner></x-inner></mglyph></mtext></math>', '<x-inner> cannot be written inside <mglyph>'],
    ['a component in a <select> of an <malignmark>', '<math><mi><malignmark><select><x-inner></x-inner></select></malignmark></mi></math>', '<x-inner> cannot be written inside <malignmark>'],
    ['a <div> in an <svg>', '<svg><circle /><div>x</div></svg>', '<div> cannot be written inside SVG content: it is an HTML element, which the browser does not render there. Write it inside a <foreignObject>'],
    ['an <img> in a block of an <svg>', '<svg><g>@if (a) {<img src="a.png" />}</g></svg>', '<img> cannot be written inside SVG content'],
    ['an <input>, which does not close the <svg>', '<svg><input /></svg>', '<input> cannot be written inside SVG content'],
    ['a <DIV> in upper case in an <svg>', '<svg><DIV>x</DIV></svg>', '<DIV> cannot be written inside SVG content'],
    ['a <font> in an <svg>', '<svg><font color="red"><title><xmp>{ v }</xmp></title></font></svg>', '<font> cannot be written inside SVG content'],
    ['a <p> holding a <title> in an <svg>', '<svg><p><title><xmp>{ v }</xmp></title></p></svg>', '<p> cannot be written inside SVG content'],
    ['a <span> in a <template> declared in an <svg>', '<svg><template t()><span>x</span></template></svg>', '<span> cannot be written inside SVG content'],
    ['a <b> in a <math>', '<math><mrow><b>x</b></mrow></math>', '<b> cannot be written inside MathML content: it is an HTML element, which the browser does not render there. Write it inside an <mtext>'],
    ['a <title> in a <math>', '<math><title><mtext><xmp>{ v }</xmp></mtext></title></math>', '<title> cannot be written inside MathML content: it is an HTML element'],
    ['an <xmp> in the <title> of an <svg> a table part closes', '<table><svg><foreignObject><tr></tr></foreignObject><title>@if (a) {<xmp>{ v }</xmp>}</title></svg></table>', '<xmp> cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only'],
    ['a component in the <title> of an <svg>', '<select><svg><title><x-inner></x-inner></title></svg></select>', '<x-inner> cannot be written inside the <title> of an <svg>'],
    ['a @render in the <title> of an <svg>', '<svg><title>@render t()</title></svg>', '@render cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only'],
    ['a <p> in an <annotation-xml> with no encoding of HTML', '<math><annotation-xml><p>x</p></annotation-xml></math>', '<p> cannot be written inside MathML content'],
    ['a @render in an <mglyph>', '<template t()><p>a</p></template><math><mtext><mglyph>@render t()</mglyph></mtext></math>', '@render cannot be written inside <mglyph>: the parser of the browser reads what it writes there as MathML, not as HTML. Write it out of the <mglyph>'],
    ['an <xmp> holding an interpolation in a <template>', '<template t()><div><xmp>a { v }</xmp></div></template><select>@render t()</select>', '<xmp> cannot hold an interpolation inside a <template>: a @render may write it where the parser of the browser reads its content as markup, as below a <select>, so its value would be elements of the page. Write the element where it is shown']
  ])('throws for %s, which the parser of the browser reads otherwise', (_description, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it.each([
    ['an <iframe> in a <foreignObject>', '<svg><foreignObject><iframe>{ v }</iframe></foreignObject></svg>'],
    ['an <svg> in an <annotation-xml>', '<math><annotation-xml encoding="image/svg+xml"><svg><circle /></svg></annotation-xml></math>'],
    ['an <svg> in an <mtext>', '<math><mtext><svg></svg></mtext></math>'],
    ['a <math> in a <foreignObject>', '<svg><foreignObject><math><mi>x</mi></math></foreignObject></svg>'],
    ['an <xmp> after a <select>', '<div><select><option>a</option></select><xmp>{ v }</xmp></div>'],
    ['an <xmp> after an <mglyph>', '<math><mtext><mglyph></mglyph><xmp>{ v }</xmp></mtext></math>'],
    ['an <a> and a <title> in an <svg>', '<svg><a href="/x"><title>x</title><text>x</text></a></svg>'],
    ['the elements of an <svg> in a <foreignObject>', '<svg><foreignObject><div><svg><circle /></svg><img src="a.png" /></div></foreignObject></svg>'],
    ['a component in a <foreignObject>', '<svg><foreignObject><x-inner></x-inner></foreignObject></svg>'],
    ['a component in a <select>', '<select><x-inner></x-inner></select>'],
    ['a @render in a <select>', '<template t()><option>a</option></template><select>@render t()</select>'],
    ['a static <xmp> in a <template>', '<template t()><xmp>a</xmp></template>@render t()'],
    ['an <xmp> holding an interpolation after a <template>', '<template t()><p>a</p></template><xmp>{ v }</xmp>'],
    ['a <font-face> in an <svg>', '<svg><font-face></font-face></svg>']
  ])('parses %s, which the parser of the browser reads as written', (_description, template) => {
    expect(() => parse(template)).not.toThrow();
  });

  it.each([
    ['a stylesheet holding an at-rule', '<style>@media (max-width: 1px) { a { color: red } }</style>', 'style', 1],
    ['a stylesheet holding a rule', '<p>x</p><style>a { color: red; } b > c { }</style>', 'style', 9],
    ['a script holding a comparison and a block', '<script>if (a < b) { run(`${a}`) } // @x</script>', 'script', 1],
    ['a script holding a tag in a string', '<div><script>document.write("<p>{")</script></div>', 'script', 6],
    ['a script never closed', '<div><script>if (a) {</div>', 'script', 6],
    ['a <STYLE> closed in another case', '<STYLE>@x {</style>', 'STYLE', 1],
    ['a <plaintext> holding what the template would not read', '<plaintext>a @b { <p', 'plaintext', 1]
  ])('throws for %s at its tag, whatever its content holds', (_description, template, tagName, start) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: expect.stringContaining(`<${tagName}> cannot be written in a template`),
      span: { start, end: start + tagName.length }
    }));
  });

  it.each([
    ['holding a text', '<br>x</br>', 'br'],
    ['holding nothing', '<input></input>', 'input']
  ])('throws for a void element %s, which only closes with />', (_description, template, tagName) => {
    expect(() => parse(template)).toThrow(`<${tagName}> is a void element, which holds no content: close it with />, as <${tagName} />`);
  });

  it.each([
    ['an HTML element in upper case', '<DIV>x</DIV>', 'DIV', 'div'],
    ['a void element', '<p><IMG /></p>', 'IMG', 'img'],
    ['an element reading its content as text', '<TEXTAREA>@if (a) { x }</TEXTAREA>', 'TEXTAREA', 'textarea'],
    ['a custom element', '<My-Card></My-Card>', 'My-Card', 'my-card'],
    ['a custom element of a scope', '<legacy:Acme-Button></legacy:Acme-Button>', 'Acme-Button', 'acme-button'],
    ['an <svg>', '<SVG><circle /></SVG>', 'SVG', 'svg'],
    ['an SVG element', '<svg><TITLE>t</TITLE></svg>', 'TITLE', 'title'],
    ['an SVG element holding upper-case letters', '<svg><clippath id="c" /></svg>', 'clippath', 'clipPath'],
    ['a <foreignObject>', '<svg><foreignobject><p>x</p></foreignobject></svg>', 'foreignobject', 'foreignObject'],
    ['a MathML element', '<math><MI>x</MI></math>', 'MI', 'mi'],
    ['an element named like an SVG element in HTML', '<clipPath></clipPath>', 'clipPath', 'clippath']
  ])('throws for %s written otherwise than the parser of the browser names it, as the server writes it', (_description, template, written, name) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: `<${written}> is read by the parser of the browser as <${name}>: write <${name}>`,
      span: { start: template.indexOf(written), end: template.indexOf(written) + written.length }
    }));
  });

  it.each([
    ['the class of an imported component', '@import { UserCard } from "./user-card"; <UserCard />', 'UserCard', 'names what the template imports as UserCard', '<user-card>'],
    ['an imported component named like an element', '@import { Button } from "./button"; <Button>x</Button>', 'Button', 'names what the template imports as Button', '<my-button>'],
    ['the class of a component not imported', '<UserCard></UserCard>', 'UserCard', 'is no element of HTML', '<user-card>'],
    ['a class of a single word', '<Card />', 'Card', 'is no element of HTML', '<my-card>'],
    ['a class after a scope', '<legacy:UserCard />', 'UserCard', 'is no element of HTML', '<legacy:user-card>']
  ])('tells to write the selector for %s', (_description, template, written, reason, tag) => {
    const start = template.indexOf(written, template.indexOf('<'));
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: `<${written}> ${reason}: a component is written with the tag its selector gives it, e.g. ${tag}`,
      span: { start, end: start + written.length }
    }));
  });

  it.each(['Button', 'A', 'Title'])('tells to write <%s>, not imported, in lower case: it names an element', tagName => {
    expect(() => parse(`<${tagName}>x</${tagName}>`)).toThrow(`<${tagName}> is read by the parser of the browser as <${tagName.toLowerCase()}>`);
  });

  it('parses the children of the elements the parser of the browser reads HTML in as HTML elements', () => {
    const [svg, math] = parse('<svg><desc><b>x</b></desc></svg><math><mtext><b>y</b></mtext><annotation-xml encoding="text/html"><p>z</p></annotation-xml><annotation-xml><mi>w</mi></annotation-xml></math>') as ElementNode[];
    const [mtext, html, mathml] = math.children as ElementNode[];

    expect(((svg.children[0] as ElementNode).children[0] as ElementNode).tagName).toBe('b');
    expect(() => parse('<svg><desc><textarea><b>x</b></textarea></desc></svg>')).toThrow('<b> cannot be written inside <textarea>');
    expect((mtext.children[0] as ElementNode).tagName).toBe('b');
    expect(() => parse('<math><mtext><BR /></mtext></math>')).toThrow('<BR> is read by the parser of the browser as <br>');
    expect((html.children[0] as ElementNode).tagName).toBe('p');
    expect(() => parse('<math><annotation-xml encoding="text/html"><input></input></annotation-xml></math>')).toThrow('<input> is a void element');
    expect((mathml.children[0] as ElementNode).tagName).toBe('mi');
  });

  it.each([
    ['bound', '<math><annotation-xml encoding="{ encoding }"></annotation-xml></math>'],
    ['written by a branch', '<math><annotation-xml @if (html) { encoding="text/html" }></annotation-xml></math>'],
    ['written by a nested branch, with attr.', '<math><annotation-xml @if (a) { @if (b) { attr.encoding="text/html" } }></annotation-xml></math>']
  ])('rejects the encoding of an <annotation-xml> %s, which decides how the browser reads its content', (_description, template) => {
    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: 'The encoding of an <annotation-xml> decides whether the browser reads its content as HTML or as MathML: write it as a static attribute, e.g. encoding="text/html"',
      span: expect.objectContaining({ start: template.indexOf('encoding') - (template.includes('attr.encoding') ? 5 : 0) })
    }));
  });

  it('accepts a bound encoding on an element of HTML, and a static one on an <annotation-xml> with branches writing other attributes', () => {
    expect(() => parse('<div encoding="{ encoding }"></div>')).not.toThrow();
    expect(() => parse('<math><annotation-xml encoding="text/html" @if (a) { @if (b) { title="x" } }></annotation-xml></math>')).not.toThrow();
  });

  it('parses the elements of an SVG by the names holding upper-case letters', () => {
    const [svg] = parse('<svg><clipPath id="c"><foreignObject><p>x</p></foreignObject></clipPath><linearGradient /></svg>') as ElementNode[];

    expect(svg.children.map(child => (child as ElementNode).tagName)).toEqual(['clipPath', 'linearGradient']);
  });

  it('parses a void element self-closed', () => {
    const [input] = parse('<input />') as ElementNode[];

    expect(input.children).toEqual([]);
  });

  it('parses the scope a tag names, closed by its tag name or by the tag as written', () => {
    const template = '<legacy:acme-button>a</acme-button><my-scope:acme-card></my-scope:acme-card>';
    const [node, closed] = parse(template) as ElementNode[];
    const close = template.lastIndexOf('acme-card');

    expect(node).toMatchObject({ tagName: 'acme-button', scope: 'legacy', scopeSpan: { start: 1, end: 7 }, nameSpan: { start: 8, end: 19 }, closeNameSpan: { start: 23, end: 34 } });
    expect(closed).toMatchObject({ tagName: 'acme-card', scope: 'my-scope', closeNameSpan: { start: close, end: close + 9 } });
    expect((parse('<acme-card></acme-card>')[0] as ElementNode).scope).toBeUndefined();
  });

  it.each([
    ['an invalid name of scope', '<le.gacy:acme-button></acme-button>', 'Scope name "le.gacy" is invalid'],
    ['a native element', '<legacy:div></div>', '<legacy:div> names a scope, which holds only components: div is not a custom element name']
  ])('throws for a tag naming a scope with %s', (_description, template, message) => {
    expect(() => parse(template)).toThrow(message);
  });

  it('parses a self-closing element', () => {
    const [node] = parse('<input />') as ElementNode[];
    expect(node).toMatchObject({ tagName: 'input', children: [] });
  });

  it('parses attributes, events and conditional bindings', () => {
    const [node] = parse('<div class="a" (click)="f()" @if (cond()) { title="x" } @switch (mode()) { @case (1) { id="y" } }></div>') as ElementNode[];
    expect(node.attributes).toHaveLength(1);
    expect(node.events).toHaveLength(1);
    expect(node.conditionalBindings.map(({ type }) => type)).toEqual([ASTNodeType.IfBinding, ASTNodeType.SwitchBinding]);
  });

  it('parses the conditional bindings of a self-closing element', () => {
    const [node] = parse('<input @if (cond()) { disabled } />') as ElementNode[];
    expect(node.conditionalBindings).toHaveLength(1);
    expect(node.children).toEqual([]);
  });

  it('parses the type arguments following the tag name, with their span in the template', () => {
    const template = '<my-list(string, Map<string, number>) items="{rows}"></my-list>';
    const [node] = parse(template) as ElementNode[];

    expect(node.tagName).toBe('my-list');
    expect(node.nameSpan).toEqual({ start: 1, end: 8 });
    expect(node.typeArguments).toEqual([
      { text: 'string', span: { start: 9, end: 15 } },
      { text: 'Map<string, number>', span: { start: template.indexOf('Map'), end: template.indexOf(') items') } }
    ]);
    expect(node.closeNameSpan).toEqual({ start: template.lastIndexOf('my-list'), end: template.lastIndexOf('>') });
  });

  it('parses the type arguments of a self-closing element', () => {
    const [node] = parse('<my-list(string)/>') as ElementNode[];

    expect(node).toMatchObject({ tagName: 'my-list', typeArguments: [{ text: 'string' }], children: [] });
  });

  it('parses directives', () => {
    const [node] = parse('<div @@first @@second(display="block")></div>') as ElementNode[];
    expect(node.directives.map(({ selector }) => selector)).toEqual(['first', 'second']);
  });

  it('parses the directives of a self-closing element', () => {
    const [node] = parse('<input @@myDirective />') as ElementNode[];
    expect(node.directives).toHaveLength(1);
  });

  it('throws when a directive is applied more than once', () => {
    expect(() => parse('<div @@myDirective @@myDirective(display="block")></div>')).toThrow('Directive "myDirective" is applied more than once on <div>');
  });

  it('throws when a directive property is bound more than once', () => {
    expect(() => parse('<div @@myDirective(display="block" display="{none()}")></div>')).toThrow('Property "display" of directive "myDirective" is bound more than once on <div>');
  });

  it.each([
    ['on the element and inside a conditional binding', '<div @@myDirective @if (cond()) { @@myDirective }></div>'],
    ['inside a conditional binding and on the element after it', '<div @if (cond()) { @@myDirective } @@myDirective></div>'],
    ['inside two conditional bindings', '<div @if (first()) { @@myDirective } @if (second()) { @@myDirective }></div>'],
    ['inside a nested conditional binding', '<div @if (first()) { @@myDirective @if (second()) { @@myDirective } }></div>'],
    ['in a branch of a switch and inside another conditional binding', '<div @switch (mode()) { @case (1) { @@other } @default { @@myDirective } } @if (cond()) { @@myDirective }></div>']
  ])('throws when a directive is applied more than once %s', (_description, template) => {
    expect(() => parse(template)).toThrow('Directive "myDirective" is applied more than once on <div>');
  });

  it.each([
    ['in the directive and inside one of its conditional bindings', '<div @@myDirective(display="block" @if (cond()) { display="none" })></div>'],
    ['inside two conditional bindings of the directive', '<div @@myDirective(@if (first()) { display="block" } @if (second()) { display="none" })></div>'],
    ['in a directive applied inside a conditional binding', '<div @if (cond()) { @@myDirective(display="block" display="none") }></div>']
  ])('throws when a directive property is bound more than once %s', (_description, template) => {
    expect(() => parse(template)).toThrow('Property "display" of directive "myDirective" is bound more than once on <div>');
  });

  it('allows a directive property to share its name with an element attribute or another directive property', () => {
    const [node] = parse('<div title="a" @@first(title="b") @@second(title="c")></div>') as ElementNode[];
    expect(node.directives).toHaveLength(2);
  });

  it('allows the same event to be bound more than once', () => {
    const [node] = parse('<div (click)="f()" (click)="g()" @if (cond()) { (click)="h()" }></div>') as ElementNode[];
    expect(node.events).toHaveLength(2);
  });

  it.each([
    ['on the element', '<div title="a" title="{b}"></div>'],
    ['on the element and in a conditional binding', '<div title="a" @if (cond()) { title="b" }></div>'],
    ['in a conditional binding and on the element after it', '<div @if (cond()) { title="b" } title="a"></div>'],
    ['on the element and in the last branch of a conditional binding', '<div title="a" @if (cond()) { id="b" } @else if (other()) { id="c" } @else { title="d" }></div>'],
    ['in two conditional bindings', '<div @if (cond()) { title="a" } @if (other()) { title="b" }></div>'],
    ['in a branch of a switch and in a following conditional binding', '<div @switch (mode()) { @case (1) { title="a" } @default { id="b" } } @if (cond()) { title="c" }></div>'],
    ['in a nested conditional binding', '<div @if (cond()) { title="a" @if (other()) { title="b" } }></div>'],
    ['in a branch and in the branches of a conditional binding nested in it', '<div @if (cond()) { @if (other()) { title="a" } @else { title="b" } title="c" }></div>'],
    ['twice in the same branch', '<div @if (cond()) { id="a" } @else { title="b" title="c" }></div>']
  ])('throws when an attribute is bound more than once %s', (_description, template) => {
    expect(() => parse(template)).toThrow('Attribute "title" is bound more than once on <div>');
  });

  describe('the case of the names of the attributes', () => {
    it.each([
      ['Style="color: red"', 'Style', 'style', 'style'],
      ['CLASS="a"', 'CLASS', 'class', 'class'],
      ['Part="a"', 'Part', 'part', 'part'],
      ['Class="{ a() }"', 'Class', 'class', 'class'],
      ['Class.active="{ a() }"', 'Class.active', 'class', 'class.active'],
      ['STYLE.width.px="{ a() }"', 'STYLE.width.px', 'style', 'style.width.px'],
      ['pArt.Selected="{ a() }"', 'pArt.Selected', 'part', 'part.Selected'],
      ['ATTR.title="a"', 'ATTR.title', 'attr', 'attr.title'],
      ['Attr.Title="{ a() }"', 'Attr.Title', 'attr', 'attr.Title']
    ])('rejects %s, which the parser of the browser reads in lower case, pointing to the name', (written, name, expected, fixed) => {
      for (const template of [`<p ${written}></p>`, `<my-el ${written}></my-el>`, `<p @if (c()) { ${written} }></p>`, `<p @if (c()) { @switch (m()) { @case (1) { ${written} } } }></p>`]) {
        expect(() => parse(template)).toThrow(expect.objectContaining({
          detail: `"${name}" is read by the parser of the browser in lower case, and a template names ${expected} so: write ${fixed}`,
          span: { start: template.indexOf(name), end: template.indexOf(name) + name.length }
        }));
      }
    });

    it('accepts the names starting like them, the inputs of a directive and the other attributes in any case', () => {
      const [node] = parse('<p Classes="a" Styled="b" Parts="c" Attr="d" TITLE="e" @@tip(Class="f" Style="{ g() }")></p>') as ElementNode[];
      expect(node.attributes.map(({ name }) => name)).toEqual(['Classes', 'Styled', 'Parts', 'Attr', 'TITLE']);
      expect(node.directives[0].attributes.map(({ name }) => name)).toEqual(['Class', 'Style']);
    });

    it('accepts the inputs of a directive in any case in the branches of its conditional bindings, nested ones included', () => {
      const [node] = parse('<p @@tip(@if (c()) { Class="{ g() }" @switch (m()) { @case (1) { Style="a" } } } @else { Part="b" ATTR.title="c" })></p>') as ElementNode[];
      const [binding] = node.directives[0].conditionalBindings;

      expect(binding.branches.map(({ attributes }) => attributes.map(({ name }) => name))).toEqual([['Class'], ['Part', 'ATTR.title']]);
      expect(binding.branches[0].conditionalBindings[0].branches[0].attributes.map(({ name }) => name)).toEqual(['Style']);
    });

    it.each([
      ['two attributes', '<p id="a" ID="b"></p>', 'ID'],
      ['an attribute and the one attr. writes', '<p Title="a" attr.title="b"></p>', 'title'],
      ['an attribute of a branch', '<p lang="a" @if (c()) { LANG="b" }></p>', 'LANG']
    ])('rejects %s of a native element differing by their case, of which the browser keeps the first', (_description, template, name) => {
      expect(() => parse(template)).toThrow(`Attribute "${name}" is bound more than once on <${template.slice(1, template.indexOf(' '))}>`);
    });

    it.each([
      ['an SVG attribute holding upper-case letters', '<svg viewbox="0 0 1 1"></svg>', '"viewbox" is read by the parser of the browser as viewBox on an SVG element: write viewBox', 'viewbox'],
      ['a bound one', '<svg><linearGradient gradienttransform="{ t() }" /></svg>', 'as gradientTransform on an SVG element: write gradientTransform', 'gradienttransform'],
      ['one written with attr.', '<svg><marker attr.refx="1" /></svg>', '"refx" is read by the parser of the browser as refX on an SVG element: write attr.refX', 'attr.refx'],
      ['one of a branch', '<svg @if (c()) { @switch (m()) { @case (1) { PreserveAspectRatio="none" } } }></svg>', 'write preserveAspectRatio', 'PreserveAspectRatio'],
      ['one the parser reads in lower case', '<svg><path Fill="red" /></svg>', '"Fill" is read by the parser of the browser as fill on an SVG element: write fill', 'Fill'],
      ['a presentation attribute without its hyphen', '<svg><path strokeWidth="1" /></svg>', '"strokeWidth" is no attribute of SVG: write stroke-width', 'strokeWidth'],
      ['one of them written with attr.', '<svg><g attr.clipPath="{ c() }" /></svg>', '"clipPath" is no attribute of SVG: write attr.clip-path', 'attr.clipPath'],
      ['the property of an aria-* attribute', '<svg ariaLabel="x"></svg>', '"ariaLabel" is no attribute of SVG: write aria-label', 'ariaLabel'],
      ['the one of a <foreignObject>', '<svg><foreignObject requiredextensions="x"></foreignObject></svg>', 'write requiredExtensions', 'requiredextensions'],
      ['the one of MathML', '<math><mi definitionurl="x"></mi></math>', '"definitionurl" is read by the parser of the browser as definitionURL on a MathML element: write definitionURL', 'definitionurl']
    ])('rejects %s not named as the parser of the browser names it, since setAttribute keeps it as written', (_description, template, message, written) => {
      const start = template.indexOf(written);
      expect(() => parse(template)).toThrow(expect.objectContaining({ message: expect.stringContaining(message), span: { start, end: start + written.length } }));
    });

    it('accepts the names the parser of the browser gives, and in any case what it reads in HTML or no attribute is named after', () => {
      const template = `<svg viewBox="0 0 1 1" xlink:href="#a" class.isOn="{ on() }" @@tip(ViewBox="a")>
        <foreignObject requiredExtensions="x"><input maxLength="3" viewbox="a" /></foreignObject>
      </svg><p viewbox="a"></p><math><mi definitionURL="x">a</mi></math>`;

      expect(() => parse(template)).not.toThrow();
    });

    it.each([
      ['letters beyond ASCII', '<p data-É="a" data-é="b"></p>', ['data-É', 'data-é']],
      ['the Kelvin sign and a k', '<p \u212A="a" k="b"></p>', ['\u212A', 'k']]
    ])('tells apart the attributes of a native element differing by the case of %s, which the parser of the browser keeps apart', (_description, template, names) => {
      const [node] = parse(template) as ElementNode[];
      expect(node.attributes.map(({ name }) => name)).toEqual(names);
    });

    it('tells apart the attributes of a custom element differing by their case, which may be inputs', () => {
      const [node] = parse('<my-el userName="a" username="b"></my-el>') as ElementNode[];
      expect(node.attributes.map(({ name }) => name)).toEqual(['userName', 'username']);
    });
  });

  describe('attributes written with attr.', () => {
    it('keeps the name as written and the attribute it writes, static, bound or bare, in the branches too', () => {
      const [node] = parse('<my-el attr.title="Close" attr.aria-label="{ label() }" attr.hidden @if (cond()) { attr.id="x" }></my-el>') as ElementNode[];
      expect(node.attributes.map(({ name, attribute }) => [name, attribute])).toEqual([['attr.title', 'title'], ['attr.aria-label', 'aria-label'], ['attr.hidden', 'hidden']]);
      expect(node.attributes[0].nameSpan).toEqual({ start: 7, end: 17 });
      expect(node.conditionalBindings[0].branches[0].attributes[0].attribute).toBe('id');
    });

    it.each([
      ['attr.', 'attr. names no attribute: write attr. followed by the name of the attribute'],
      ['attr.class', 'attr.class cannot be written: class is merged with the directives and the component writing it, bound with class="…" and class.name="{ expression }"'],
      ['attr.style', 'attr.style cannot be written: style is merged'],
      ['attr.Class', 'attr.Class cannot be written: class is merged with the directives and the component writing it, bound with class="…" and class.name="{ expression }"']
    ])('rejects %s, whose name is read in any case', (name, message) => {
      expect(() => parse(`<div ${name}="x"></div>`)).toThrow(message);
    });

    it('counts x and attr.x as the same attribute of a native element, in the branches too', () => {
      expect(() => parse('<div title="a" attr.title="b"></div>')).toThrow('Attribute "title" is bound more than once on <div>');
      expect(() => parse('<div attr.title="a" @if (cond()) { title="b" }></div>')).toThrow('Attribute "title" is bound more than once on <div>');
    });

    it('tells x and attr.x apart on a custom element, whose x may be an input, but not attr.x twice', () => {
      expect(() => parse('<my-el title="a" attr.title="b"></my-el>')).not.toThrow();
      expect(() => parse('<my-el attr.title="a" attr.title="b"></my-el>')).toThrow('Attribute "attr.title" is bound more than once on <my-el>');
    });

    it.each([
      ['in the parentheses of a directive', '<div @@tip(attr.title="x")></div>', 'attr.title cannot be bound inside a directive: bind it on the element'],
      ['in a branch of a directive', '<div @@tip(@if (cond()) { attr.title="x" })></div>', 'attr.title cannot be bound inside a directive: bind it on the element'],
      ['in a structural directive', '<div *when(attr.title="x")></div>', 'attr.title cannot be bound inside a directive: bind it on the element'],
      ['in a two-way binding', '<my-el [(attr.title)]="title"></my-el>', '[(attr.title)] binds a model of a component or of a directive, while attr. writes an attribute of the element']
    ])('rejects one %s', (_description, template, message) => {
      expect(() => parse(template)).toThrow(message);
    });
  });

  describe('customized built-in elements', () => {
    it('takes the static is attribute out of the attributes, as the selector of the component the element is', () => {
      const [node] = parse('<button is="copy-button" title="Copy" type="button">Copy</button>') as ElementNode[];

      expect(node.is).toBe('copy-button');
      expect(node.isSpan).toEqual({ start: 8, end: 24 });
      expect(node.attributes.map(({ name }) => name)).toEqual(['title', 'type']);
    });

    it('reads the name of the is attribute in any case, as the parser of the browser reads it', () => {
      const [node] = parse('<button IS="copy-button">Copy</button>') as ElementNode[];

      expect(node.is).toBe('copy-button');
      expect(node.attributes).toEqual([]);
    });

    it('tells x and attr.x apart on a customized built-in element, whose x may be an input', () => {
      expect(() => parse('<button is="copy-button" title="a" attr.title="b"></button>')).not.toThrow();
      expect(() => parse('<button title="a" attr.title="b"></button>')).toThrow('Attribute "title" is bound more than once on <button>');
    });

    it.each([
      ['bound', '<button is="{ name() }"></button>', 'The is attribute of <button> must be a static selector, e.g. is="copy-button": it decides the class of the element when it is created'],
      ['without a value', '<button is></button>', 'The is attribute of <button> must be a static selector'],
      ['on a custom element', '<my-el is="copy-button"></my-el>', '<my-el> is a custom element: is="…" names the customized built-in element a native element is, e.g. <button is="copy-button">'],
      ['that is not a custom element name', '<button is="copy"></button>', '"copy" is not a valid custom element name: is="…" names the selector of a customized built-in element'],
      ['in a branch', '<button @if (cond()) { is="copy-button" }></button>', 'The is attribute of <button> cannot be written by a branch: it decides the class of the element when it is created'],
      ['in a nested branch', '<button @if (cond()) { @if (other()) { is="copy-button" } }></button>', 'The is attribute of <button> cannot be written by a branch'],
      ['written with attr.', '<button attr.is="copy-button"></button>', 'attr.is cannot be written: is decides the class of a customized built-in element when it is created'],
      ['written with attr. in upper case', '<button attr.IS="copy-button"></button>', 'attr.IS cannot be written: is decides the class of a customized built-in element when it is created'],
      ['written twice', '<button is="copy-button" is="paste-button"></button>', 'Attribute "is" is bound more than once on <button>'],
      ['written twice, the second one bound', '<button is="copy-button" is="{ name() }"></button>', 'Attribute "is" is bound more than once on <button>'],
      ['written twice in another case', '<button is="copy-button" IS="paste-button"></button>', 'Attribute "is" is bound more than once on <button>'],
      ['bound in upper case', '<button IS="{ name() }"></button>', 'The is attribute of <button> must be a static selector'],
      ['in upper case in a branch', '<button @if (cond()) { IS="copy-button" }></button>', 'The is attribute of <button> cannot be written by a branch'],
      ['on a <template> declaring a template', '<template row() is="copy-button"></template>', 'A <template> declares only its name, its parameters and static attributes']
    ])('rejects an is attribute %s', (_description, template, message) => {
      expect(() => parse(template)).toThrow(message);
    });
  });

  it.each([
    ['an @if chain', '<div @if (a()) { title="x" } @else if (b()) { title="y" } @else { title="z" }></div>'],
    ['a @switch', '<div @switch (mode()) { @case (1) { title="x" } @case (2) { title="y" } @default { title="z" } }></div>'],
    ['nested conditional bindings', '<div @if (a()) { @if (b()) { title="x" } @else { title="y" } } @else { title="z" }></div>']
  ])('allows an attribute to be bound in every branch of %s, since only one of them is applied at a time', (_description, template) => {
    expect(() => parse(template)).not.toThrow();
  });

  it.each([
    ['on the element', '<div class.on="{a}" class.on="{b}"></div>'],
    ['on the element and in a conditional binding', '<div class.on="{a}" @if (cond()) { class.on="{b}" }></div>'],
    ['in two conditional bindings', '<div @if (cond()) { class.on="{a}" } @switch (mode()) { @default { class.on="{b}" } }></div>'],
    ['in a nested conditional binding', '<div @if (cond()) { class.on="{a}" @if (other()) { class.on="{b}" } }></div>']
  ])('throws when a class is bound more than once %s', (_description, template) => {
    expect(() => parse(template)).toThrow('Class "on" is bound more than once on <div>');
  });

  it('allows a class to be bound in every branch of a conditional binding, and next to an attribute named like it', () => {
    expect(() => parse('<div class="on" on="x" class.on="{a}" class.off="{b}"></div>')).not.toThrow();
    expect(() => parse('<div @if (a()) { class.on="{x}" } @else { class.on="{y}" }></div>')).not.toThrow();
  });

  it('allows a directive to be applied, and its properties to be bound, in every branch of a conditional binding', () => {
    expect(() => parse('<div @if (a()) { @@myDirective(display="block") } @else { @@myDirective(display="none") }></div>')).not.toThrow();
    expect(() => parse('<div @@myDirective(@switch (mode()) { @case (1) { display="block" } @default { display="none" } })></div>')).not.toThrow();
  });

  describe('structural directives', () => {
    it('parses structural directives, keeping them apart from the directives', () => {
      const [node] = parse('<div *first @@myDirective *second(role="admin")></div>') as ElementNode[];
      expect(node.structuralDirectives.map(({ selector }) => selector)).toEqual(['first', 'second']);
      expect(node.directives.map(({ selector }) => selector)).toEqual(['myDirective']);
    });

    it('parses the structural directives of a self-closing element', () => {
      const [node] = parse('<input *hasRole />') as ElementNode[];
      expect(node.structuralDirectives).toHaveLength(1);
    });

    it('parses a valueless attribute followed by a structural directive, on the element and in a conditional binding', () => {
      const [node] = parse('<span hidden *hasRole(role="admin") @if (cond()) { disabled *visible }></span>') as ElementNode[];
      expect(node.attributes).toMatchObject([{ name: 'hidden', value: '', bare: true }]);
      expect(node.structuralDirectives.map(({ selector }) => selector)).toEqual(['hasRole']);
      expect(node.conditionalBindings[0].branches[0]).toMatchObject({ attributes: [{ name: 'disabled', value: '', bare: true }], structuralDirectives: [{ selector: 'visible' }] });
    });

    it.each([
      ['on the element', '<div *hasRole *hasRole(role="admin")></div>'],
      ['on the element and inside a conditional binding', '<div *hasRole @if (cond()) { *hasRole }></div>'],
      ['inside two conditional bindings', '<div @if (first()) { *hasRole } @if (second()) { *hasRole }></div>'],
      ['inside a nested conditional binding', '<div @if (first()) { *hasRole @if (second()) { *hasRole } }></div>']
    ])('throws when a structural directive is applied more than once %s', (_description, template) => {
      expect(() => parse(template)).toThrow('Structural directive "hasRole" is applied more than once on <div>');
    });

    it('throws when a structural directive property is bound more than once', () => {
      expect(() => parse('<div *hasRole(role="admin" role="{other()}")></div>')).toThrow('Property "role" of structural directive "hasRole" is bound more than once on <div>');
    });

    it('allows a structural directive to be applied in every branch of a conditional binding', () => {
      expect(() => parse('<div @if (a()) { *hasRole(role="admin") } @else { *hasRole(role="user") }></div>')).not.toThrow();
    });

    it('allows a structural directive to share its selector with a directive applied to the same element', () => {
      expect(() => parse('<div @@shared *shared></div>')).not.toThrow();
    });
  });

  describe('element refs', () => {
    it('parses the element ref naming the element, with the span of its name and of the whole of it', () => {
      const template = '<input disabled #field type="text" />';
      const [node] = parse(template) as ElementNode[];
      expect(node.ref).toEqual({
        name: 'field',
        nameSpan: { start: template.indexOf('field'), end: template.indexOf('field') + 5 },
        span: { start: template.indexOf('#'), end: template.indexOf('field') + 5 }
      });
      expect(node.attributes.map(({ name }) => name)).toEqual(['disabled', 'type']);
    });

    it('leaves the variable out of an element declaring none', () => {
      const [node] = parse('<input />') as ElementNode[];
      expect(node).not.toHaveProperty('ref');
    });

    it('throws when an element declares more than one element ref, pointing to the second one', () => {
      const template = '<input #first #second />';
      expect(() => parse(template)).toThrow('<input> declares more than one element ref (#first, #second): an element has a single name');
      expect(() => parse(template)).toThrow(expect.objectContaining({ span: { start: template.indexOf('#second'), end: template.indexOf(' />') } }));
    });

    it.each([
      ['directly', '<div #panel *hasRole(role="admin")></div>'],
      ['by a conditional binding', '<div #panel @if (cond()) { title="a" } @else { *hasRole }></div>'],
      ['by a nested conditional binding', '<div #panel @if (cond()) { @switch (mode()) { @case (1) { *hasRole } } }></div>']
    ])('throws for an element ref on an element a structural directive is applied to %s', (_description, template) => {
      expect(() => parse(template)).toThrow('<div> cannot declare #panel: its structural directives may not render it');
    });

    it('allows an element ref on an element whose conditional bindings apply no structural directive', () => {
      expect(() => parse('<div #panel @if (cond()) { title="a" @if (other()) { @@tint } }></div>')).not.toThrow();
    });

    it.each([
      ['not an identifier', '<input #2fields />', '\'2fields\' is not a valid name for an element ref'],
      ['reserved', '<input #root />', '\'root\' is reserved in templates']
    ])('throws for a name %s', (_description, template, message) => {
      expect(() => parse(template)).toThrow(message);
    });
  });

  describe('templates', () => {
    it('parses a <template> into the declaration of a template, with its name, its parameters and its content', () => {
      const template = '<template row(item: Item, index: number)><li>{ item }</li></template>';
      const [node] = parse(template) as TemplateNode[];
      const at = (text: string) => ({ start: template.indexOf(text), end: template.indexOf(text) + text.length });
      expect(node).toMatchObject({
        type: ASTNodeType.Template,
        nameSpan: { start: 1, end: 9 },
        closeNameSpan: { start: template.lastIndexOf('template'), end: template.lastIndexOf('template') + 8 },
        declaration: { name: 'row', nameSpan: at('row') },
        parameters: [
          { name: 'item', nameSpan: at('item'), type: 'Item', typeSpan: at('Item') },
          { name: 'index', nameSpan: at('index'), type: 'number', typeSpan: at('number') }
        ],
        span: { start: 0, end: template.length }
      });
      expect(node.children.map(({ type }) => type)).toEqual([ASTNodeType.Element]);
    });

    it('parses a self-closing template without parameters', () => {
      const [node] = parse('<template empty() />') as TemplateNode[];
      expect(node).toMatchObject({ type: ASTNodeType.Template, parameters: [], children: [] });
      expect(node).not.toHaveProperty('closeNameSpan');
    });

    it('throws for a template without parameters, pointing to its name', () => {
      const tokens: Token[] = [
        { type: TokenType.TAG_OPEN_NAME, parts: ['template'], span: { start: 0, end: 9 } },
        { type: TokenType.TEMPLATE_DECLARATION, parts: ['row'], span: { start: 10, end: 13 } },
        { type: TokenType.TAG_OPEN_END, parts: [], span: { start: 13, end: 14 } }
      ];
      expect(() => new Parser('<template row>', tokens).parse()).toThrow('A template lists its parameters in parentheses after its name, even when it has none: <template row()>');
      expect(() => new Parser('<template row>', tokens).parse()).toThrow(expect.objectContaining({ span: { start: 10, end: 13 } }));
    });

    describe('standard <template> elements', () => {
      it('parses a <template> without a declaration into an element, its static content serialized as HTML', () => {
        const [node] = parse('<template id="row" #row><li class="item &amp; more">A &lt; b</li><br /><pre>x</pre><xmp>a > b</xmp></template>') as ElementNode[];
        expect(node).toMatchObject({ type: ASTNodeType.Element, tagName: 'template', attributes: [{ name: 'id', value: 'row' }], ref: { name: 'row' } });
        expect(node.content).toBe('<li class="item &amp; more">A &lt; b</li><br><pre>\nx</pre><xmp>a > b</xmp>');
        expect(node.children.map(({ type }) => type)).toEqual([ASTNodeType.Element, ASTNodeType.Element, ASTNodeType.Element, ASTNodeType.Element]);
      });

      it('parses a <template> with a boolean attribute, and one with attributes bound to expressions', () => {
        const [boolean, bound] = parse('<template row></template><template id="{ name() }" class.on="{ on() }"></template>') as ElementNode[];
        expect(boolean).toMatchObject({ tagName: 'template', attributes: [{ name: 'row' }], content: '' });
        expect(bound).toMatchObject({ tagName: 'template', classBindings: [{ className: 'on' }], content: '' });
      });

      it('parses a self-closing <template>, without content', () => {
        const [node] = parse('<template id="empty" />') as ElementNode[];
        expect(node).toMatchObject({ tagName: 'template', content: '', children: [] });
      });

      it('keeps the is of a customized built-in element in the content, so that its clones are that element', () => {
        const [node] = parse('<template><button title="Copy" is="copy-button">x</button></template>') as ElementNode[];
        expect(node.content).toBe('<button is="copy-button" title="Copy">x</button>');
      });

      it('writes an attribute written with attr. in the content by the name of the attribute', () => {
        const [node] = parse('<template><p attr.title="Hi" attr.hidden></p></template>') as ElementNode[];
        expect(node.content).toBe('<p title="Hi" hidden=""></p>');
      });

      it('parses a <template> of an <svg> or of a <math> as an element of that namespace, without content, its children bound as any', () => {
        const [svg, math] = parse('<svg><template shadowrootmode="open"><g>{ label() }</g></template><foreignObject><template><b></b></template></foreignObject></svg><math><template /></math>') as ElementNode[];
        const [foreign, object] = svg.children as ElementNode[];
        expect(foreign).toMatchObject({ tagName: 'template', children: [{ tagName: 'g', children: [{ type: ASTNodeType.Interpolation }] }] });
        expect(foreign.content).toBeUndefined();
        expect((object.children[0] as ElementNode).content).toBe('<b></b>');
        expect((math.children[0] as ElementNode).content).toBeUndefined();
      });

      it.each([
        ['<TEMPLATE shadowrootmode="open"><p>{ a }</p></TEMPLATE>', 'TEMPLATE'],
        ['<p><Template></Template></p>', 'Template']
      ])('throws for %s, which the browser reads as a <template>', (template, tagName) => {
        expect(() => parse(template)).toThrow(`<${tagName}> is written in lower case, <template>: the parser of the browser reads it as a <template> whatever its case`);
      });

      it('parses a <template> of an <svg> as any element of the namespace', () => {
        const [svg] = parse('<svg><template><text>{ a }</text></template></svg>') as ElementNode[];
        expect(svg.children[0]).toMatchObject({ tagName: 'template', children: [{ tagName: 'text' }] });
        expect((svg.children[0] as ElementNode).content).toBeUndefined();
      });

      it('serializes a nested standard <template>', () => {
        const [node] = parse('<template><template id="inner"><b>x</b></template></template>') as ElementNode[];
        expect(node.content).toBe('<template id="inner"><b>x</b></template>');
      });

      it.each([
        ['shadowrootmode', '<template shadowrootmode="open"></template>'],
        ['shadowrootclonable', '<template shadowrootclonable></template>'],
        ['shadowrootslotassignment', '<template shadowrootslotassignment="manual"></template>'],
        ['ShadowRootMode', '<template ShadowRootMode="open"></template>'],
        ['attr.shadowrootmode', '<template attr.shadowrootmode="open"><p>x</p></template>']
      ])('throws for a <template> declaring a shadow root with %s, pointing to it', (name, template) => {
        expect(() => parse(template)).toThrow(`A <template> cannot declare a shadow root with "${name}": the server writes the shadow root of each component`);
        expect(() => parse(template)).toThrow(expect.objectContaining({ span: expect.objectContaining({ start: template.indexOf(name) }) }));
      });

      it.each([
        ['an interpolation', '<template><b>{ name() }</b></template>', 'name()'],
        ['a block', '<template>@if (on()) { <b></b> }</template>', '@if'],
        ['the declaration of a template', '<template><template row()></template></template>', '<template row()>']
      ])('throws for content holding %s, pointing to it', (_description, template, node) => {
        expect(() => parse(template)).toThrow('The content of a <template> is static HTML, which the code using the template clones: it cannot interpolate values, render blocks or declare templates. Declare a template with <template name(…)> and render it with @render to bind values');
        expect(() => parse(template)).toThrow(expect.objectContaining({ span: expect.objectContaining({ start: template.indexOf(node) }) }));
      });

      it.each([
        ['an element ref', '<template><b #name></b></template>', '#name'],
        ['type arguments', '<template><my-list(string)></my-list></template>', 'string'],
        ['a class binding', '<template><b class.on="{ on() }"></b></template>', 'class.on'],
        ['an event', '<template><b (click)="go()"></b></template>', '(click)'],
        ['a conditional binding', '<template><b @if (on()) { title="a" }></b></template>', '@if'],
        ['a directive', '<template><b @@tint></b></template>', 'tint'],
        ['a structural directive', '<template><b *hasRole></b></template>', 'hasRole'],
        ['an attribute bound to an expression', '<template><b title="{ title() }"></b></template>', 'title=']
      ])('throws for an element of the content declaring %s, pointing to it', (_description, template, binding) => {
        expect(() => parse(template)).toThrow(/<(b|my-list)> is in the content of a <template>, static HTML which the code using the template clones: it takes only static attributes/);
        expect(() => parse(template)).toThrow(expect.objectContaining({ span: expect.objectContaining({ start: template.indexOf(binding) }) }));
      });
    });

    it.each([
      ['type arguments', '<template(string) row()></template>', 'string'],
      ['an attribute bound to an expression', '<template row() title="{a}"></template>', 'title="{a}"'],
      ['an attr. binding', '<template row() attr.title="a"></template>', 'attr.title="a"'],
      ['a class binding', '<template row() class.on="{a}"></template>', 'class.on'],
      ['an event', '<template row() (click)="go()"></template>', '(click)="go()"'],
      ['a conditional binding', '<template row() @if (on()) { title="a" }></template>', '@if (on()) { title="a" }'],
      ['a directive', '<template row() @@tint></template>', 'tint'],
      ['a structural directive', '<template row() *hasRole></template>', 'hasRole']
    ])('throws for a template declaring %s, pointing to it', (_description, template, binding) => {
      expect(() => parse(template)).toThrow('A <template> declares only its name, its parameters and static attributes, e.g. <template column(order: Order) header="Total">: it renders nothing where it is declared, but where a @render calls it');
      expect(() => parse(template)).toThrow(expect.objectContaining({ span: expect.objectContaining({ start: template.indexOf(binding) }) }));
    });

    it('keeps the static attributes of a template, the ones a component given it as content reads', () => {
      const template = '<template column(order: Order) header="Total" sortable></template>';
      const node = parse(template)[0] as TemplateNode;

      expect(node.attributes?.map(({ name, value, bare }) => [name, value, bare])).toEqual([['header', 'Total', undefined], ['sortable', '', true]]);
      expect((parse('<template row()></template>')[0] as TemplateNode).attributes).toBeUndefined();
    });

    it('keeps the static attributes of a template as written, keys of a record no browser parses, before its name too', () => {
      const node = parse('<template Part="end" column() header="a" Header="b" Class="numeric" STYLE="c"></template>')[0] as TemplateNode;

      expect(node.attributes?.map(({ name }) => name)).toEqual(['Part', 'header', 'Header', 'Class', 'STYLE']);
      expect(() => parse('<template column() header="a" header="b"></template>')).toThrow('Attribute "header" is bound more than once on <template>');
    });

    it('names class, style, part and attr. in lower case on a standard <template>, an element whose attributes the browser parses', () => {
      expect(() => parse('<template id="a" Class="b"></template>')).toThrow(expect.objectContaining({
        detail: '"Class" is read by the parser of the browser in lower case, and a template names class so: write class',
        span: { start: 17, end: 22 }
      }));
      expect(() => parse('<template id="a" ID="b"></template>')).toThrow('Attribute "ID" is bound more than once on <template>');
    });

    it('throws for invalid parameters', () => {
      expect(() => parse('<template row(item?)></template>')).toThrow('The parameter \'item?\' of template "row" needs a type, e.g. item?: string');
    });
  });

  it.each([
    ['@else', '<div @else { title="x" }></div>', 'must follow the block of an @if or of an @else if'],
    ['@else', '<div @if (cond()) { title="x" } id="y" @else { title="z" }></div>', 'must follow the block of an @if or of an @else if'],
    ['@else', '<p @if (a) { title="x" } @else { title="y" } @else { title="z" }></p>', 'must follow the block of an @if or of an @else if'],
    ['@else if', '<div @else if (b) { title="x" }></div>', 'must follow the block of an @if or of an @else if'],
    ['@case', '<div hidden @case (1) { title="x" }></div>', 'must be written inside the braces of a @switch'],
    ['@default', '<div @default { title="x" }></div>', 'must be written inside the braces of a @switch']
  ])('rejects %s among the attributes, going on with no conditional binding, on the keyword', (keyword, template, reason) => {
    const start = template.lastIndexOf(keyword);

    expect(() => parse(template)).toThrow(expect.objectContaining({ detail: `${keyword} ${reason}`, span: { start, end: start + keyword.length + 1 } }));
  });

  it.each([
    ['p', '@if (a) { <p>a } b</p> }'],
    ['li', '@for (item of items; track item) { <ul><li>} </li></ul> }']
  ])('rejects a } closing the block holding <%s> while it is open, on the brace', (name, template) => {
    const start = template.indexOf('}');

    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: `'}' closes the block holding <${name}>, which is still open: write </${name}> before it, or the brace as text, &rbrace; or { '}' }`,
      span: { start, end: start + 1 }
    }));
  });

  it('skips children for which parseNode returns nothing', () => {
    const tokens: Token[] = [
      { type: TokenType.TAG_OPEN_NAME, parts: ['div'], span: { start: 0, end: 4 } },
      { type: TokenType.TAG_OPEN_END, parts: [], span: { start: 4, end: 5 } },
      { type: TokenType.TAG_CLOSE_NAME, parts: ['div'], span: { start: 5, end: 11 } }
    ];
    expect(parseTokens(tokens)).toHaveLength(1);
  });

  it('throws when the opening tag is not terminated', () => {
    const tokens: Token[] = [{ type: TokenType.TAG_OPEN_NAME, parts: ['div'], span: { start: 0, end: 4 } }];
    expect(() => parseTokens(tokens)).toThrow('Unexpected token');
  });

  it('throws when the closing tag is missing', () => {
    const tokens: Token[] = [
      { type: TokenType.TAG_OPEN_NAME, parts: ['div'], span: { start: 0, end: 4 } },
      { type: TokenType.TAG_OPEN_END, parts: [], span: { start: 4, end: 5 } }
    ];
    expect(() => parseTokens(tokens)).toThrow('Expected closing tag div while file is over');
  });

  it('throws when the closing tag does not match', () => {
    expect(() => parse('<div></span>')).toThrow('Expected closing tag div, found span');
  });

  it.each([
    ['span', '</span>'],
    ['div', 'a </div> b'],
    ['p', '<p>{ a }</p></p>'],
    ['br', '<br/></br>'],
    ['DIV', '@if (a) { b </DIV> }']
  ])('rejects an end tag closing no element, on the end tag: </%s>', (name, template) => {
    const start = template.lastIndexOf(`</${name}>`);

    expect(() => parse(template)).toThrow(expect.objectContaining({
      detail: `</${name}> closes no element: no <${name}> is open where it is written`,
      span: { start, end: expect.any(Number) }
    }));
  });

  it('locates the tag name in the opening and in the closing tag', () => {
    const template = '<docs-search a="b"><i /></docs-search>';
    const [node] = parse(template) as ElementNode[];
    const [child] = node.children as ElementNode[];

    expect(node.nameSpan).toEqual({ start: 1, end: 12 });
    expect(node.closeNameSpan).toEqual({ start: 26, end: 37 });
    expect(template.slice(node.closeNameSpan!.start, node.closeNameSpan!.end)).toBe('docs-search');
    // A self-closing tag has no closing tag
    expect(child.nameSpan).toEqual({ start: 20, end: 21 });
    expect(child.closeNameSpan).toBeUndefined();
  });
});
