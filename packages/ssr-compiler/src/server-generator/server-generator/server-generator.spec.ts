import { ASTNodeType, parseTemplate, TemplateError, type ASTNode, type ComponentMetadata, type ContextCache, type DirectiveMetadata, type SymbolImport } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { ServerGenerator } from './server-generator';
import { compileWith, fakeExtension } from '@xaendar/compiler/testing';
import { createRegistry } from '@xaendar/compiler';
import { compileServer } from '../../compile-server/compile-server';

const cache = {} as ContextCache;

/**
 * Generates the server code of a template.
 */
const generate = (source: string, signals: string[] = [], shadowingMembers?: string[], customElements?: string[], symbols?: SymbolImport[]) => new ServerGenerator(source, parseTemplate(source), cache).generate(signals, shadowingMembers, customElements, symbols);

/**
 * A symbol a template imports, as `resolveTemplateImports` resolves it.
 */
const symbol = (local: string, reactive = false): SymbolImport => ({
  type: 'symbol',
  imported: local,
  local,
  modulePath: '/src/utils.ts',
  reactive,
  importedSpan: { start: 0, end: 0 },
  localSpan: { start: 0, end: 0 }
});

describe('ServerGenerator', () => {
  it('writes the imports of the runtime helpers, then render creating the root context and writing the template', () => {
    expect(generate('<p>{ title() }</p>', ['title'])).toBe([
      'import { _checkLinkUrl, _checkMediaUrl, _checkUrl, _declare, _forItems, _iterationVariables, _parseStyle, _read, _scope, _set, _setAttribute, _setAttributeInput, _setExpressionAttribute, _setExpressionExposedInput, _setExpressionInput, _setExpressionProperty, _setExpressionStyling, _setExposedInput, _setInput, _setProperty, _setStyling, _templateRef } from \'@xaendar/core\';',
      'import { _escapeRawText, _escapeText, _ssrAttribute, _ssrAwait, _ssrClientComponent, _ssrComponent, _ssrEnterLightDom, _ssrForeignElement, _ssrHydrate, _ssrIsland, _ssrItemMarker, _ssrLeaveLightDom, _ssrRenderTemplate, _ssrRenderTemplateRef, _ssrStartTag, _ssrStructural, _ssrTry } from \'@xaendar/ssr\';',
      'const _layout0 = { size: 5, nodes: 5 };',
      'function render(out) {',
      '  const context = _scope(null, _layout0, undefined, this);',
      '  out.push(\'<p><!---->\' + _escapeText(this.title()) + \'</p>\');',
      '}'
    ].join('\n'));
  });

  it('writes the components rendering only in the browser through _ssrClientComponent, in the blocks too, setting their inputs by the name of their property, the exposed ones by the name they are exposed with', () => {
    const source = '<x-map center="{ here }" hint="h" title="t"></x-map>@if (open) { <x-map></x-map> }<x-card></x-card>';
    const metadata = { type: 'component', selector: 'x-map', clientOnly: { hydrate: 'idle' }, properties: new Map([['center', { name: 'centre', exposed: false }], ['hint', { name: 'tip', exposed: true }]]) } as unknown as ComponentMetadata;
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], new Set(['x-map']), [metadata]);

    expect(code.split('\n').slice(2)).toEqual([
      'const _layout0 = { size: 5, nodes: 5 };',
      'const x_map0$element = {',
      '  tagName: \'x-map\',',
      '  attributes: [',
      '    { name: \'centre\', value: x_map0$centre, setter: _setExpressionInput },',
      '    { name: \'hint\', value: \'h\', setter: _setExposedInput },',
      '    { name: \'title\', value: \'t\', setter: _setProperty }',
      '  ]',
      '};',
      'const x_map0$client = {"island":true,"hydrate":"idle"};',
      'const x_card2$element = { tagName: \'x-card\' };',
      'const if1__x_map0$element = { tagName: \'x-map\' };',
      'const if1__x_map0$client = {"island":true,"hydrate":"idle"};',
      'function render(out) {',
      '  const context = _scope(null, _layout0, undefined, this);',
      '  _ssrClientComponent(out, context, x_map0$element, x_map0$client);',
      '  out.push(\'</x-map>\');',
      '  if (globalThis.open) {',
      '    out.push(\'<!--xd-if:0-->\');',
      '    if1.call(this, out, context);',
      '  } else {',
      '    out.push(\'<!--xd-if-->\');',
      '  }',
      '  out.push(\'<!--/xd-if-->\');',
      '  _ssrComponent(out, context, x_card2$element);',
      '  out.push(\'</x-card>\');',
      '}',
      '',
      'function if1(out, parentContext) {',
      '  const context = _scope(parentContext, _layout0);',
      '  _ssrClientComponent(out, context, if1__x_map0$element, if1__x_map0$client);',
      '  out.push(\'</x-map>\');',
      '}',
      '',
      'function x_map0$centre(context) {',
      '  return this.here;',
      '}'
    ]);
  });

  it('tells _ssrClientComponent a component is not an island and has no trigger', () => {
    const source = '<x-map></x-map>';
    const metadata = { type: 'component', selector: 'x-map', clientOnly: {}, properties: new Map() } as unknown as ComponentMetadata;
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], undefined, [metadata]);

    expect(code).toContain('const x_map0$client = {"island":false};');
    expect(code).toContain('_ssrClientComponent(out, context, x_map0$element, x_map0$client);');
  });

  it('sets the inputs of the components and of the directives the template imports by the name of their property, in their conditional bindings too', () => {
    const source = '<x-card label="a"></x-card><x-card @if (on) { label="b" }></x-card><p @@tip(hint="c")></p><p @if (on) { @@tip(hint="d") }></p><p *only(role="e")></p><p @@tip(hint="{ on }")></p>';
    const card = { type: 'component', selector: 'x-card', properties: new Map([['label', { name: 'text' }]]) } as unknown as ComponentMetadata;
    const tip = { type: 'directive', selector: 'tip', properties: new Map([['hint', { name: 'message' }]]) } as unknown as DirectiveMetadata;
    const only = { type: 'directive', selector: 'only', properties: new Map([['role', { name: 'role' }]]) } as unknown as DirectiveMetadata;
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], undefined, [card, tip, only]);

    expect(code).toContain('{ name: \'text\', value: \'a\', setter: _setInput }');
    expect(code).toContain('{ name: \'text\', value: \'b\', setter: _setInput }');
    expect(code).toContain('{ name: \'message\', value: \'c\', setter: _setInput }');
    expect(code).toContain('{ name: \'message\', value: \'d\', setter: _setInput }');
    expect(code).toContain('{ name: \'role\', value: \'e\', setter: _setInput }');
    // The function of the value of an input of a directive is named after the element, the directive and the property
    expect(code).toContain('{ name: \'message\', value: p5$tip_message, setter: _setExpressionInput }');
    expect(code).toContain('function p5$tip_message(context) {\n  return this.on;\n}');
  });

  it('throws when a directive the template imports does not declare an attribute bound to it', () => {
    const source = '<p @@tip(other="c")></p>';
    const tip = { type: 'directive', selector: 'tip', properties: new Map() } as unknown as DirectiveMetadata;

    expect(() => new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], undefined, [tip])).toThrow('Unable to resolve the metadata of property "other" of @@tip');
  });

  it('writes the events of the template for the event contract, once each, the ones of the blocks and of the conditional bindings included', () => {
    const source = '<button (click)="a()"></button>@if (open) { <i (click)="b()" (focus)="c()"></i> }<p @if (on) { (keydown)="d()" }></p>';
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], []);

    expect(code).toContain('render.events = ["click","keydown","focus"];');
  });

  it('writes the event of a key event for the event contract', () => {
    const source = '<input (keydown.enter)="a()" (keyup.escape)="b()" />';
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], []);

    expect(code).toContain('render.events = ["keydown","keyup"];');
  });

  it('writes no events for a template without listeners', () => {
    const source = '<p></p>';

    expect(new ServerGenerator(source, parseTemplate(source), cache).generate([], [])).not.toContain('render.events');
  });

  it('marks what listens to submit, as HTML or through the runtime', () => {
    const source = '<form (submit)="a()"></form><form class.on="{on}" (submit)="b()"></form><form></form>';
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], []);

    expect(code).toContain('<form data-xd-submit="">');
    expect(code).toContain('{ name: \'data-xd-submit\', value: \'\', setter: _setProperty }');
    expect(code.match(/data-xd-submit/g)).toHaveLength(2);
  });

  it('marks a form when the branch of a conditional binding listens to submit, in that branch only', () => {
    const source = '<form @if (on) { (submit)="a()" } @else { (reset)="b()" }></form>';
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], []);

    expect(code).toContain('_ssrStartTag(');
    expect(code.match(/data-xd-submit/g)).toHaveLength(1);
  });

  it('makes a component the parent of the components its light DOM renders, the blocks included, not one rendering only in the browser', () => {
    const source = '<x-tabs><x-tab></x-tab>@if (open) { <x-tab></x-tab> }</x-tabs><x-map><x-tab></x-tab></x-map><x-card>text { label }</x-card>';
    const metadata = { type: 'component', selector: 'x-map', clientOnly: {}, properties: new Map() } as unknown as ComponentMetadata;
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], new Set(['x-tabs']), [metadata]);
    const render = code.slice(code.indexOf('function render'), code.indexOf('\n}\n') + 2).split('\n');

    expect(render).toEqual([
      'function render(out) {',
      '  const context = _scope(null, _layout0, undefined, this);',
      '  const x_tabs0$parent = _ssrEnterLightDom(_ssrIsland(out, context, x_tabs0$element));',
      '  _ssrComponent(out, context, x_tabs0__x_tab0$element);',
      '  out.push(\'</x-tab>\');',
      '  if (globalThis.open) {',
      '    out.push(\'<!--xd-if:0-->\');',
      '    x_tabs0__if1.call(this, out, context);',
      '  } else {',
      '    out.push(\'<!--xd-if-->\');',
      '  }',
      '  _ssrLeaveLightDom(x_tabs0$parent);',
      '  out.push(\'</x-tabs>\');',
      '  _ssrClientComponent(out, context, x_map1$element, x_map1$client);',
      '  _ssrComponent(out, context, x_map1__x_tab0$element);',
      '  out.push(\'</x-tab></x-map>\');',
      '  _ssrComponent(out, context, x_card2$element);',
      '  out.push(\'text <!---->\' + _escapeText(this.label) + \'</x-card>\');',
      '}'
    ]);
  });

  it('writes the interactive components a static template renders through _ssrIsland, in the blocks too', () => {
    const source = '<x-card></x-card><x-counter></x-counter>@if (open) { <x-counter></x-counter> }';
    const code = new ServerGenerator(source, parseTemplate(source), cache).generate([], [], [], [], new Set(['x-counter']));

    expect(code.match(/_ssrIsland\(out/g)).toHaveLength(2);
    expect(code.match(/_ssrComponent\(out/g)).toHaveLength(1);
  });

  it('declares the element refs, the templates and the @let of each scope, and writes the functions it calls after render', () => {
    const source = '<input #field /><template row(item: string)><b>{ item }</b></template>@if (visible) { @let n = 1; @for (user of users(); track user) { @render row(user) } }';
    const code = generate(source, ['users']);
    expect(code).toContain('const if2__for1Variables = { used: [\'item\'], ids: [3] };');
    expect(code).toContain('const _layout0 = { size: 6, nodes: 6, variables: [\'field\'] };');
    const key = `template_row_${source.indexOf('<template')}`;

    // The template takes no slot: it is read as the function rendering it
    expect(code).toContain([
      'function render(out) {',
      '  const context = _scope(null, _layout0, undefined, this);',
      '  _declare(context, 5);',
      '  _set(context, 0, 5, undefined);',
      '  out.push(\'<input>\');',
      '  if (this.visible) {',
      '    out.push(\'<!--xd-if:0-->\');',
      '    if2.call(this, out, context);',
      '  } else {',
      '    out.push(\'<!--xd-if-->\');',
      '  }',
      '}'
    ].join('\n'));
    expect(code).toContain([
      `function ${key}(out, parentContext, params) {`,
      '  const context = _scope(parentContext, _layout1);',
      '  context[5] = params[0];',
      '  out.push(\'<b><!---->\' + _escapeText(_read(context, 0, 5)) + \'</b>\');',
      '}'
    ].join('\n'));
    expect(code).toContain([
      'function if2(out, parentContext) {',
      '  const context = _scope(parentContext, _layout2);',
      '  _declare(context, 5, \'let\');',
      '  _set(context, 0, 5, 1);',
      '  {'
    ].join('\n'));
    expect(code).toContain([
      'function if2__for1(out, parentContext, items, index) {',
      '  const context = _scope(parentContext, _layout3);',
      '  _iterationVariables(context, items, index, if2__for1Variables);',
      // The template is declared two scopes up, by the root
      `  _ssrRenderTemplate(out, context, ${key}, 2, [_read(context, 0, 5)]);`,
      '}',
      '',
      'function if2__for1$track(context, user) {',
      '  return user;',
      '}'
    ].join('\n'));
    // The functions of the module computing the expressions close it, after the ones rendering the blocks
    expect(code.endsWith('function if2__for1$track(context, user) {\n  return user;\n}')).toBe(true);
  });

  describe('the last block of its parent', () => {
    it('writes no closing marker for the last block of the root and of the children of an element', () => {
      const code = generate('<td>@if (x) { a }</td>@switch (m) { @default { b } }');

      expect(code).not.toContain('<!--/xd-if-->');
      expect(code).not.toContain('<!--/xd-switch-->');
      expect(code).toContain('<!--xd-if:0-->');
      expect(code).toContain('<!--xd-switch:0-->');
    });

    it('writes the closing marker of a block followed by a rendered sibling, and none when only @let and <template> follow it', () => {
      const code = generate('<p>@if (x) { a } text</p><div>@for (i of items; track i) { b }@let n = 1;<template t() /></div>');

      expect(code.match(/<!--\/xd-if-->/g)).toHaveLength(1);
      expect(code).not.toContain('<!--/xd-for-->');
    });

    it('makes the last block of the content of a last block last too, at any depth', () => {
      const code = generate('@if (x) { <b></b>@switch (x) { @case (1) { @hydrate { @client { c } } } } } @else { @try { t } @catch { @defer { d } @placeholder { @if (y) { p } } } }');

      expect(code).not.toMatch(/<!--\/xd-(if|switch|hydrate|client|t|d)-->/);
      expect(code).toContain('_ssrTry(out, context, else0__try0, else0__catch0, true);');
    });

    it('writes the closing marker of the blocks of the body of a @for, whose items move, and of the content of a template', () => {
      const code = generate('<ul>@for (row of rows; track row) { <li>@if (row) { r }</li>@if (row) { i } }</ul><template t()>@if (x) { a }</template>@render t()');

      expect(code).not.toContain('<!--/xd-for-->');
      // The @if of the body and the one of the template
      expect(code.match(/<!--\/xd-if-->/g)).toHaveLength(2);
      expect(code).toContain([
        'function ul0__for0(out, parentContext, items, index) {',
        '  const context = _scope(parentContext, _layout1);',
        '  _iterationVariables(context, items, index, ul0__for0Variables);',
        '  out.push(\'<li>\');',
        '  if (_read(context, 0, 5)) {',
        '    out.push(\'<!--xd-if:0-->\');',
        '    ul0__for0__li0__if0.call(this, out, context);',
        '  } else {',
        '    out.push(\'<!--xd-if-->\');',
        '  }',
        '  out.push(\'</li>\');',
        '  if (_read(context, 0, 5)) {',
        '    out.push(\'<!--xd-if:0-->\');',
        '    ul0__for0__if1.call(this, out, context);',
        '  } else {',
        '    out.push(\'<!--xd-if-->\');',
        '  }',
        '  out.push(\'<!--/xd-if-->\');',
        '}'
      ].join('\n'));
    });
  });

  it('declares the scope of the content of an element a structural directive is applied to, and not the one of any other element', () => {
    const code = generate('<div *guard><input #inner /></div><p><input #outer /></p>');

    expect(code).toContain('function div0Children(out, parentContext) {\n  const context = _scope(parentContext, _layout1);\n  _declare(context, 5);');
    expect(code).toContain('const _layout1 = { size: 6, nodes: 6, variables: [\'inner\'] };');
    expect(code).toContain('  _declare(context, 5);\n  _ssrStructural(');
    // The element is written in the scope of the structural directives, which its children are a scope inside
    expect(code).toContain('function div0$render(out, context) {\n  out.push(\'<div>\');\n  div0Children.call(this, out, context);');
  });

  it('reads the members shadowing a global from the component, and writes the custom elements of other libraries through _ssrForeignElement', () => {
    const code = generate('<sl-icon name="{ name }"></sl-icon>', [], ['name'], ['sl-*']);

    expect(code).toContain('function sl_icon0$name(context) {\n  return this.name;\n}');
    expect(code).toContain('_ssrForeignElement(out, context, sl_icon0$element);');
  });

  it('imports the symbols an expression reads, after the runtime helpers, and reads them through their alias', () => {
    const code = generate('<p>{ format(1) } { count() }</p>', [], [], [], [symbol('format'), symbol('count', true), symbol('unused')]);
    const lines = code.split('\n');

    expect(lines.slice(2, 4)).toEqual([
      'import { format as __import_format } from \'/src/utils.ts\';',
      'import { count as __import_count } from \'/src/utils.ts\';'
    ]);
    expect(code).not.toContain('__import_unused');
    expect(code).toContain('_escapeText(__import_format(1)) + \'<!----> <!---->\' + _escapeText(__import_count())');
  });

  it('writes a marker before each interpolation, and before a text or a @render following a text, an interpolation or a @render, across the nodes writing nothing', () => {
    const code = generate('<template t()>t</template>a{ x() }b@let n = 1;c<i></i>d@render t()e', ['x']);

    expect(code).toContain([
      '  out.push(\'a<!---->\' + _escapeText(this.x()) + \'<!---->b\');',
      '  _set(context, 0, 5, 1);',
      '  out.push(\'<!---->c<i></i>d<!---->\');',
      '  _ssrRenderTemplate(out, context, template_t_0, 0, []);',
      '  out.push(\'<!---->e\');'
    ].join('\n'));
  });

  it('writes no marker in the elements whose content the parser reads as text, but writes them in the foreign elements', () => {
    const code = generate('<textarea>a{ x }</textarea><title>{ x }</title><xmp>{ x }</xmp><svg><text>{ x }</text></svg>');

    expect(code).toContain('\'<textarea>\\na\' + _escapeText(this.x) + \'</textarea><title>\' + _escapeText(this.x) + \'</title><xmp>\' + _escapeRawText(this.x, \'xmp\') + \'</xmp><svg><text><!---->\' + _escapeText(this.x) + \'</text></svg>\'');
  });

  it('writes the children of a <template> of an <svg> as the ones of any element, which the browser parses so', () => {
    const code = generate('<svg><template><g>{ x }</g></template></svg>');

    expect(code).toContain('\'<svg><template><g><!---->\' + _escapeText(this.x) + \'</g></template></svg>\'');
  });

  it('throws a template error naming the server generator when the code of a node cannot be generated', () => {
    const template = '<template note() /><svg>@render note()</svg>';
    expect(() => generate(template)).toThrow(TemplateError);
    expect(() => generate(template)).toThrow('[Server generator] Template "note" is declared among HTML elements');
  });

  it('throws when a node has no state', () => {
    const node = { type: ASTNodeType.Attribute, span: { start: 0, end: 1 } } as unknown as ASTNode;

    expect(() => new ServerGenerator('x', [node], cache).generate([])).toThrow('[Server generator] No transition function for ASTNode of type Attribute');
  });

  it('throws when a symbol is imported under a reserved name', () => {
    expect(() => generate('<p></p>', [], [], [], [symbol('root')])).toThrow('"root" is reserved in templates');
  });
});

describe('ServerGenerator of an exhaustive @switch', () => {
  it('writes for @default never; nothing more than for a @switch without @default, in the content and in a tag', () => {
    const exhaustive = '<p>@switch (m) { @case (1) { <b></b> } @default never; }</p><i @switch (m) { @case (1) { title="a" } @default never; }></i>';

    expect(generate(exhaustive)).toBe(generate(exhaustive.replace(/ @default never;/g, '')));
  });
});

describe('ServerGenerator with extensions', () => {
  const registry = createRegistry([fakeExtension]);
  const generateWith = (source: string, signals: string[] = []) => new ServerGenerator(source, parseTemplate(source, registry), cache, registry).generate(signals);

  it('writes the code of the nodes of an extension with the functions it gives, and imports the helpers it names, after the ones of the runtime', () => {
    const code = generateWith('@shout (name()) { <b>{loud}</b> } @other { nobody }@bang 2;', ['name']);

    expect(code).toContain('import { _shoutUpper } from \'@acme/fake/server\';');
    expect(code.indexOf('@acme/fake/server')).toBeGreaterThan(code.indexOf('@xaendar/ssr'));
    expect(code).toContain('const shout0$loud = _shoutUpper(this.name());');
    expect(code).toContain('shout0.call(this, out, context, shout0$loud);');
    expect(code).toContain('function shout0(out, parentContext, loud) {');
    expect(code).toContain('function shoutOther0(out, parentContext) {');
    expect(code).toContain('out.push(\'!!\')');
  });

  it('writes the same code as without the registry for a template using no extension', () => {
    const source = '<p>{ title() }</p>@if (a) { x } @else { y }';

    expect(new ServerGenerator(source, parseTemplate(source), cache, registry).generate(['title'])).toBe(generate(source, ['title']));
  });

  it('imports no helper of an extension the template does not use', () => {
    expect(generateWith('<p>x</p>')).not.toContain('@acme/fake');
  });

  it('is not built for an extension registering a node without a function for the server', () => {
    const extension = { ...fakeExtension, name: 'client-only', serverGenerator: undefined, lexer: { blocks: [{ keyword: 'only' }] }, typeCheck: { only: () => [] }, clientGenerator: { only: async () => undefined } };
    const source = '<p></p>';

    expect(() => new ServerGenerator(source, parseTemplate(source), cache, createRegistry([extension as never]))).toThrow('Extension "client-only" registers the node "only" without a generator for the server: add serverGenerator.only, or the template cannot be rendered on the server');
  });

  it('writes the code the extension gives with the client of the same template, coherent with it', async () => {
    const { client, server, diagnostics } = await compileWith([fakeExtension], '@shout (name()) { {loud} } @other { x }', { signals: ['name'], server: compileServer });

    expect(diagnostics).toEqual([]);
    // The functions the server writes have the names and the parameters the client gives, which the same markers hydrate
    for (const name of ['shout0', 'shoutOther0']) {
      expect(client).toContain(`function ${name}(`);
      expect(server).toContain(`function ${name}(`);
    }
  });
});
