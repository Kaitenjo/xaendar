import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { ComponentPropertyMetadata } from '../../../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { generateElement } from './generate-element.state';

const cache = {} as ContextCache;

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as ElementNode;

const cacheWith = (properties: Record<string, ComponentPropertyMetadata>): ContextCache => ({
  getOrInsert: async () => ({ properties: new Map(Object.entries(properties)) }) as never,
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
});

/**
 * Generates an element, returning the code written where it is rendered, the functions it queues, and the constants and
 * the functions it declares in the module.
 */
const run = async (template: string, context = new GeneratorContext(cache), anchor: string | null = null) => {
  // An element of an SVG is parsed in an <svg>, which names its elements as the browser does
  const node = context.namespace === 'svg' ? parse(`<svg>${template}</svg>`).children[0] as ElementNode : parse(template);
  const { code, functionsToProcess } = await generateElement(node, 'root', '0', context, anchor);
  return { code, functionsToProcess, constants: context.constantDeclarations, functions: context.functionDeclarations, reads: context.readsDeclarations };
};

/**
 * Asserts the generated module, the constants and the functions it declares followed by the code rendering the element,
 * is valid JavaScript.
 */
const expectValidJavascript = ({ code, constants, functions, reads }: Awaited<ReturnType<typeof run>>) => {
  expect(() => new Function(reads.concat(constants, functions, code).join('\n'))).not.toThrow();
};

describe('generateElement', () => {
  it('writes the names of the events, of the attributes and the selectors of the directives as they are, which the lexer and the parser validate', async () => {
    await expect(run('<div a\'b="{x()}"></div>')).rejects.toThrow('\'\'\' cannot be part of an attribute name');
    await expect(run('<div (c\\d)="x()"></div>')).rejects.toThrow('\'\\\' cannot be part of an event name');
    await expect(run('<div @@e\'f></div>')).rejects.toThrow('\'\'\' cannot be part of a directive selector');
    await expect(run('<div #g-h></div>')).rejects.toThrow('\'-\' cannot be part of an element ref');
  });

  it('writes the value of an <input> after its limits, a static one among the bindings when a limit is bound', async () => {
    expect((await run('<input value="0.25" type="range" max="1" />')).constants).toEqual(['const input0$element = { tagName: \'input\', statics: [\'type\', \'range\', \'max\', \'1\', \'value\', \'0.25\'] };']);

    const constants = (await run('<input value="150" max="{ max() }" type="range" />')).constants.join('\n');
    expect(constants).toContain('statics: [\'type\', \'range\']');
    expect(constants).toContain('attributes: [input0$max$binding, { name: \'value\', value: \'150\', setter: _setProperty }]');
  });

  it('writes the value of an <input> after the limits of its conditional bindings, nested ones included', async () => {
    const constants = (await run('<input value="150" @if (a()) { max="200" } />')).constants.join('\n');
    expect(constants).not.toContain('statics');
    expect(constants.indexOf('\'max\'')).toBeLessThan(constants.indexOf('\'value\''));

    const nested = (await run('<input @if (a()) { value="150" @if (b()) { max="200" } } />')).constants.join('\n');
    expect(nested.indexOf('\'max\'')).toBeLessThan(nested.indexOf('\'value\''));
  });

  it('leaves the inputs of a directive in their order', async () => {
    const properties = { value: new ComponentPropertyMetadata('value', undefined!, undefined!), max: new ComponentPropertyMetadata('max', undefined!, undefined!) };
    const constants = (await run('<input @@slider(value="150" max="{ max() }") />', new GeneratorContext(cacheWith(properties)))).constants.join('\n');
    expect(constants).toContain('attributes: [{ name: \'value\', value: \'150\', setter: _setInput }, input0$slider_max$binding]');
  });

  it('generates a bare element as a constant of the module holding only its tag, without a function rendering its children', async () => {
    const { code, constants, functions, functionsToProcess } = await run('<div></div>');

    expect(code).toEqual(['_renderPlainElement(root, context, null, div0$element);']);
    expect(constants).toEqual(['const div0$element = { tagName: \'div\' };']);
    expect(functions).toEqual([]);
    expect(functionsToProcess?.size).toBe(0);
  });

  it('opens a scope of the runtime for the content of an element applying a structural directive only when it renders a block', async () => {
    const opensScope = async (template: string) => {
      const [{ fn }] = (await run(template)).functionsToProcess!.values();
      return fn.context.opensScope;
    };

    expect(await opensScope('<p *show>@if (a()) { <b></b> }</p>')).toBe(true);
    expect(await opensScope('<p *show><b></b></p>')).toBe(false);
  });

  it('generates a standard <template> with the HTML of its static content, without a function rendering its children', async () => {
    const result = await run('<template id="row"><li class="a">it\'s</li></template>');

    expect(result.constants).toEqual(['const template0$element = { tagName: \'template\', statics: [\'id\', \'row\'], content: \'<li class="a">it\\\'s</li>\' };']);
    expect(result.functionsToProcess?.size).toBe(0);
    expectValidJavascript(result);
  });

  it('passes to a component the templates written among its children, while a native element passes none', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'template', 'template_row_9$template');
    const { constants } = await run('<my-list><template row()></template></my-list>', context);
    expect(constants).toEqual([[
      'const my_list0$element = {',
      '  tagName: \'my-list\',',
      '  children: my_list0Children,',
      '  templates: [{ name: \'row\', template: template_row_9$template }]',
      '};'
    ].join('\n')]);

    const native = new GeneratorContext(cache);
    native.addIdentifier('row', 'template', 'template_row_5$template');
    expect((await run('<div><template row()></template></div>', native)).constants).toEqual(['const div0$element = { tagName: \'div\', children: div0Children };']);
  });

  it('creates a customized built-in element with its is, binding the inputs of the component its is names', async () => {
    const result = await run('<button is="copy-button" label="Copy" type="button" class.on="{ on() }"></button>', new GeneratorContext(cacheWith({ label: new ComponentPropertyMetadata('label', 'string') })));

    const element = result.constants.find(constant => constant.startsWith('const button0$element'));

    expect(element).toContain('tagName: \'button\',\n  is: \'copy-button\',');
    expect(element).toContain('{ name: \'label\', value: \'Copy\', setter: _setInput }');
    expect(element).toContain('shared: [\'type\']');
    expect(element).toContain('styling: 8');
    expectValidJavascript(result);
  });

  it('creates a customized built-in element of another library with its is, as a native element', async () => {
    const context = new GeneratorContext(cache);
    context.addCustomElementPatterns('sl-*');

    expect((await run('<button is="sl-copy" type="button"></button>', context)).constants).toEqual([[
      'const button0$element = {',
      '  tagName: \'button\',',
      '  is: \'sl-copy\',',
      '  attributes: [{ name: \'type\', value: \'button\', setter: _setProperty }]',
      '};'
    ].join('\n')]);
  });

  it('writes an attribute without a value empty, as in HTML, on the element and in the static content of a standard <template>', async () => {
    expect((await run('<div popover></div>')).constants).toEqual(['const div0$element = { tagName: \'div\', statics: [\'popover\', \'\'] };']);
    expect((await run('<template><input disabled /></template>')).constants[0]).toContain('<input disabled=\"\">');
  });

  it('writes into the statics the static attributes written with attr., and the class and the part no other source of the template writes, never the style', async () => {
    expect((await run('<a attr.title="x" part="tab" style="width: 1px"></a>')).constants.at(-1)).toBe([
      'const a0$element = {',
      '  tagName: \'a\',',
      '  statics: [\'part\', \'tab\', \'title\', \'x\'],',
      '  attributes: [',
      '    {',
      '      name: \'style\',',
      '      text: \'width: 1px\',',
      '      statics: [\'width\', \'1px\'],',
      '      properties: _STYLE_PROPERTIES,',
      '      setter: _setStyling',
      '    }',
      '  ]',
      '};'
    ].join('\n'));
    expect((await run('<p class="" title="t"></p>')).constants).toEqual(['const p0$element = { tagName: \'p\', statics: [\'title\', \'t\'] };']);
    // A branch writing the class, or an element applying structural directives, merges it with the other sources
    expect((await run('<p class="a" title="t" @if (on()) { class.b="{ on() }" }></p>')).constants.at(-1)).toContain('  statics: [\'title\', \'t\'],\n  attributes: [{ name: \'class\', text: \'a\', statics: [\'a\', true], setter: _setStyling }],');
    expect((await run('<p class="a" title="t" *show></p>')).constants.join('\n')).toContain('statics: [\'title\', \'t\']');
    expect((await run('<p class="a" title="t" *show></p>')).constants.join('\n')).toContain('{ name: \'class\', text: \'a\', statics: [\'a\', true], setter: _setStyling }');
    // A class bound by keys is written by its descriptor, its static string with them
    expect((await run('<p class="a" class.on="{on()}"></p>')).constants.join('\n')).not.toContain('statics: [\'class\'');
  });

  it('writes no statics for a custom element, a customized built-in element or an element applying directives, which other sources write', async () => {
    expect((await run('<x-foreign title="x"></x-foreign>', new GeneratorContext(cacheWith({})))).constants.at(-1)).not.toContain('statics: [\'title\'');
    expect((await run('<button is="x-button" title="x"></button>', new GeneratorContext(cacheWith({})))).constants.at(-1)).not.toContain('statics: [\'title\'');
    expect((await run('<p title="x" @@tooltip></p>', new GeneratorContext(cacheWith({})))).constants.at(-1)).not.toContain('statics: [\'title\'');
  });

  it('writes the interpolation an element holds alone into its constant, unless the element reads its content as text or opens a namespace', async () => {
    const result = await run('<td>{ name }</td>');
    expect(result.constants).toEqual(['const td0$text0$binding = { value: td0$text0, update: _updateText, effect: 0 };', 'const td0$element = { tagName: \'td\', text: td0$text0$binding };']);
    expect(result.functionsToProcess?.size).toBe(0);
    expectValidJavascript(result);
    expect((await run('<textarea>{ name }</textarea>')).functionsToProcess?.size).toBe(1);
    expect((await run('<svg>{ name }</svg>')).constants.at(-1)).toBe('const svg0$element = { tagName: \'svg\', namespace: 1, children: [svg0$text0$binding] };');
  });

  it('lists the texts, the interpolations and the plain elements an element holds, and theirs, naming no slot', async () => {
    const context = new GeneratorContext(cache);
    context.tracksNodes = true;
    const result = await run('<div>a { name }<b title="{ name }">c<i (click)="go()"></i></b><hr /></div>', context);

    expect(result.functionsToProcess?.size).toBe(0);
    expectValidJavascript(result);
    expect(result.constants.at(-1)!.replace(/\s+/g, ' ')).toBe('const div0$element = { tagName: \'div\', children: [ \'a \', div0$text1$binding, { tagName: \'b\', attributes: [div0__b2$title$binding], children: [\'c\', { tagName: \'i\', events: [{ name: \'click\', handler: div0__b2__i1$on_click }] }] }, { tagName: \'hr\' } ], slot: 5 };');
    expect(context.tracksNodes).toBe(true);
  });

  it('keeps a function for the children it cannot list, the elements inside them listed all the same', async () => {
    for (const child of ['<my-el></my-el>', '<b #bold></b>', '<b @@tip()></b>', '<b *visible></b>', '<b @if (x) { title="a" }></b>', '<template><i></i></template>', '@if (x) { a }', '<button is="my-el"></button>']) {
      const context = new GeneratorContext(cacheWith({}));
      context.addIdentifier('bold');
      const { constants, functionsToProcess } = await run(`<div><p>${child}</p></div>`, context);
      expect(constants.at(-1)).toBe('const div0$element = { tagName: \'div\', children: [{ tagName: \'p\', children: div0__p0Children }] };');
      expect(Array.from(functionsToProcess!.keys())).toEqual(['div0__p0Children']);
    }

    expect((await run('<div *visible><b></b></div>')).functionsToProcess?.size).toBe(1);
    expect((await run('<textarea>a{ name }</textarea>')).functionsToProcess?.size).toBe(1);
  });

  it('generates a standard <template> without content as a bare element', async () => {
    const { constants } = await run('<template></template>');
    expect(constants).toEqual(['const template0$element = { tagName: \'template\' };']);
  });

  it('forwards the anchor', async () => {
    const { code } = await run('<div></div>', new GeneratorContext(cache), 'anchor');
    expect(code).toEqual(['_renderPlainElement(root, context, anchor, div0$element);']);
  });

  it('writes the static attributes of a native element no other source writes, its class included, into its statics, the attributes of an expression of an expression reading no name, evaluated once, and the bindings of any other expression, as functions of the module', async () => {
    const result = await run('<div class="a" width="{1 + 2}" title="{heading}"></div>');

    expect(result.constants).toEqual([[
      'const div0$title$binding = {',
      '  name: \'title\',',
      '  value: div0$title,',
      '  setter: _setReactiveProperty,',
      '  update: _setExpressionProperty,',
      '  effect: 0',
      '};'
    ].join('\n'), [
      'const div0$element = {',
      '  tagName: \'div\',',
      '  statics: [\'class\', \'a\'],',
      '  attributes: [{ name: \'width\', value: div0$width, setter: _setExpressionProperty }, div0$title$binding]',
      '};'
    ].join('\n')]);
    expect(result.functions).toEqual([
      'function div0$width(context) {\n  return 1 + 2;\n}',
      'function div0$title(context) {\n  return this.heading;\n}'
    ]);
    expectValidJavascript(result);
  });

  it('passes to the binding of an attribute the constant listing the variables of the template it reads', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'variable');
    context.addIdentifier('field', 'value');
    const result = await run('<div title="{row.name + field.value}" class="{row.kind}"></div>', context);

    expect(result.constants.slice(0, 2)).toEqual([[
      'const div0$class$binding = {',
      '  name: \'class\',',
      '  string: div0$class,',
      '  setter: _setReactiveStyling,',
      '  reads: _reads0,',
      '  update: _setExpressionStyling,',
      '  effect: 0,',
      '  target: 1,',
      '  indexed: true',
      '};'
    ].join('\n'), [
      'const div0$title$binding = {',
      '  name: \'title\',',
      '  value: div0$title,',
      '  setter: _setReactiveProperty,',
      '  reads: _reads0,',
      '  update: _setExpressionProperty,',
      '  effect: 3,',
      '  target: 4',
      '};'
    ].join('\n')]);
    expect(result.functions).toEqual([
      'function div0$class(context) {\n  return _read(context, 0, 5).kind;\n}',
      'function div0$title(context) {\n  return _read(context, 0, 5).name + _read(context, 0, 6).value;\n}'
    ]);
    expect(result.reads).toEqual(['const _reads0 = [0];']);
    expectValidJavascript(result);
  });

  describe('component inputs', () => {
    const cache = cacheWith({
      'user-id': new ComponentPropertyMetadata('userId', 'string', { alias: 'user-id' }),
      title: new ComponentPropertyMetadata('title', 'string'),
      count: new ComponentPropertyMetadata('count', 'number'),
      tone: new ComponentPropertyMetadata('color', 'string', { alias: 'tone', exposed: true })
    });

    it('sets the inputs of a component by the name of their property, the one they are exposed with for the inputs of a host directive, through the setters of the inputs, and the exposed ones through the setters of the exposed inputs', async () => {
      const context = new GeneratorContext(cache);
      context.addSignalClassField('count');
      const result = await run('<my-el user-id="u" title="{\'heading\'}" count="{count()}" tone="dark" id="main"></my-el>', context);

      expect(result.code).toEqual(['_renderComponentElement(root, context, null, my_el0$element);']);
      expect(result.constants).toEqual([[
        'const my_el0$count$binding = {',
        '  name: \'count\',',
        '  value: my_el0$count,',
        '  setter: _setReactiveInput,',
        '  update: _setExpressionInput,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const my_el0$element = {',
        '  tagName: \'my-el\',',
        '  attributes: [',
        '    { name: \'userId\', value: \'u\', setter: _setInput },',
        '    { name: \'title\', value: my_el0$title, setter: _setExpressionInput },',
        '    my_el0$count$binding,',
        '    { name: \'tone\', value: \'dark\', setter: _setExposedInput },',
        '    { name: \'id\', shared: true, value: \'main\', setter: _setProperty }',
        '  ],',
        '  shared: [\'id\']',
        '};'
      ].join('\n')]);
      expect(result.functions).toEqual([
        'function my_el0$title(context) {\n  return \'heading\';\n}',
        'function my_el0$count(context) {\n  return this.count();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('writes an attribute written with attr. through the setters of the attributes, never the input of its name, merged with the component', async () => {
      const context = new GeneratorContext(cache);
      context.addSignalClassField('hint');
      const result = await run('<my-el attr.title="Close" title="{\'heading\'}" attr.aria-label="{hint()}" @if (cond()) { attr.lang="it" }></my-el>', context);

      expect(result.constants).toEqual([
        [
          'const my_el0$attr_aria_label$binding = {',
          '  name: \'aria-label\',',
          '  shared: true,',
          '  value: my_el0$attr_aria_label,',
          '  setter: _setReactiveAttribute,',
          '  update: _setExpressionAttribute,',
          '  effect: 0',
          '};'
        ].join('\n'),
        [
          'const my_el0$conditional$binding = {',
          '  branches: [',
          '    {',
          '      condition: my_el0$if,',
          '      attributes: [{ name: \'lang\', shared: true, value: \'it\', setter: _setAttribute, unbind: _removeAttribute }]',
          '    }',
          '  ],',
          '  update: _runConditionalBinding,',
          '  effect: 1',
          '};'
        ].join('\n'),
        [
          'const my_el0$element = {',
          '  tagName: \'my-el\',',
          '  attributes: [',
          '    { name: \'title\', shared: true, value: \'Close\', setter: _setAttribute },',
          '    { name: \'title\', value: my_el0$title, setter: _setExpressionInput },',
          '    my_el0$attr_aria_label$binding',
          '  ],',
          '  conditionalBindings: [my_el0$conditional$binding],',
          '  shared: [\'title\', \'aria-label\', \'lang\']',
          '};'
        ].join('\n')
      ]);
      expectValidJavascript(result);
    });

    it('lists once an attribute every branch of a conditional binding writes', async () => {
      const { constants } = await run('<my-el @if (cond()) { attr.lang="it" } @else { attr.lang="en" }></my-el>', new GeneratorContext(cache));

      expect(constants.at(-1)).toContain('shared: [\'lang\']');
    });

    it('writes an attribute written with attr. on a native element as any other, without merging it', async () => {
      const { constants } = await run('<div attr.title="{ 1 }"></div>', new GeneratorContext(cache));

      expect(constants).toEqual([[
        'const div0$element = {',
        '  tagName: \'div\',',
        '  attributes: [{ name: \'title\', value: div0$attr_title, setter: _setExpressionAttribute }]',
        '};'
      ].join('\n')]);
    });

    it('writes a static value of an input an attribute writes into the attribute, removed when its branch is no longer selected', async () => {
      const attributeCache = cacheWith({
        size: new ComponentPropertyMetadata('size', 'number', { attribute: 'data-size' }),
        open: new ComponentPropertyMetadata('open', 'boolean', { attribute: 'open' })
      });
      const { constants } = await run('<my-el size="3" @if (cond()) { open }></my-el>', new GeneratorContext(attributeCache));

      expect(constants.join('\n')).toContain('{ name: \'data-size\', value: \'3\', setter: _setAttributeInput }');
      expect(constants.join('\n')).toContain('{ name: \'open\', value: \'\', setter: _setAttributeInput, unbind: _removeAttributeInput }');
    });

    it('resets an input bound by a conditional binding by the name of its property', async () => {
      const { constants } = await run('<my-el @if (cond()) { user-id="u" }></my-el>', new GeneratorContext(cache));

      expect(constants[0]).toContain('attributes: [{ name: \'userId\', value: \'u\', setter: _setInput, unbind: _resetProperty }]');
    });

    it('resets an exposed input bound by a conditional binding by the name it is exposed with, in the directive', async () => {
      const { constants } = await run('<my-el @if (cond()) { tone="dark" }></my-el>', new GeneratorContext(cache));

      expect(constants[0]).toContain('attributes: [{ name: \'tone\', value: \'dark\', setter: _setExposedInput, unbind: _resetExposedInput }]');
    });

    it('binds a two-way binding as the input set from the signal and the listener writing the detail of its event of change into it', async () => {
      const result = await run('<my-el [(title)]="heading"></my-el>', new GeneratorContext(cache));

      expect(result.constants.at(-1)).toContain('events: [{ name: \'titleChange\', handler: my_el0$on_titleChange }]');
      expect(result.functions).toEqual([
        'function my_el0$title(context) {\n  return this.heading();\n}',
        'function my_el0$on_titleChange(context, $event) {\n  this.heading.set($event.detail);\n}'
      ]);
      expectValidJavascript(result);
    });

    it.each([
      ['a component', '<my-el [(other)]="heading"></my-el>', 'my-el'],
      ['a native element', '<input [(value)]="text" />', 'input'],
      ['a directive', '<div @@myDirective([(other)]="heading")></div>', '@@myDirective']
    ])('throws for a two-way binding of %s declaring no input with its name', async (_name, template, target) => {
      const name = template.includes('other') ? 'other' : 'value';

      await expect(run(template, new GeneratorContext(cache))).rejects.toThrow(`[(${name})] binds a model of a component or of a directive: ${target} has no input "${name}"`);
    });

    it('does not query the metadata of a component binding no attribute', async () => {
      const context = new GeneratorContext({ getOrInsert: async () => { throw new Error('No metadata'); }, getImport: () => Promise.reject(new Error('No import')), set: () => undefined });
      const { constants } = await run('<my-el></my-el>', context);

      expect(constants).toEqual(['const my_el0$element = { tagName: \'my-el\' };']);
    });
  });

  it('wraps an object literal attribute value in parentheses', async () => {
    const result = await run('<div title="{{ a: b }}"></div>');

    expect(result.functions).toEqual(['function div0$title(context) {\n  return ({ a: this.b });\n}']);
    expectValidJavascript(result);
  });

  it('generates the handlers of the events as functions of the module named after the element and the event, receiving the context and the event when they read it', async () => {
    const result = await run('<div (click)="f($event, a, $event)" (focus)="g()"></div>');

    expect(result.constants).toEqual([[
      'const div0$element = {',
      '  tagName: \'div\',',
      '  events: [{ name: \'click\', handler: div0$on_click }, { name: \'focus\', handler: div0$on_focus }]',
      '};'
    ].join('\n')]);
    expect(result.functions).toEqual([
      'function div0$on_click(context, $event) {\n  this.f($event, this.a, $event);\n}',
      'function div0$on_focus(context) {\n  this.g();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('declares $event when an argument reads a property of it, or passes it to a call', async () => {
    const result = await run('<div (input)="f($event.target.value)" (keydown)="g(format($event.key, a()))"></div>');

    expect(result.functions).toEqual([
      'function div0$on_input(context, $event) {\n  this.f($event.target.value);\n}',
      'function div0$on_keydown(context, $event) {\n  this.g(this.format($event.key, this.a()));\n}'
    ]);
    expectValidJavascript(result);
  });

  it('declares $event when the handler itself reads it', async () => {
    const result = await run('<div (click)="$event.preventDefault()" (input)="handlers[$event.type]()" (focus)="item.$event()"></div>');

    expect(result.functions).toEqual([
      'function div0$on_click(context, $event) {\n  $event.preventDefault();\n}',
      'function div0$on_input(context, $event) {\n  this.handlers[$event.type]();\n}',
      'function div0$on_focus(context) {\n  this.item.$event();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('calls a method of a member on that member', async () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('count');
    const result = await run('<div (click)="helper.run($event)" (focus)="count.set(1)" (blur)="helper?.stop()"></div>', context);

    expect(result.functions).toEqual([
      'function div0$on_click(context, $event) {\n  this.helper.run($event);\n}',
      'function div0$on_focus(context) {\n  this.count.set(1);\n}',
      'function div0$on_blur(context) {\n  this.helper?.stop();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('calls a method on what other calls return, resolving their arguments', async () => {
    const result = await run('<div (click)="dialog()?.close()" (keydown.enter)="a().b[c()].d()" (focus)="row($event.target).go(a)" (blur)="delete(a).run()"></div>');

    expect(result.functions).toEqual([
      'function div0$on_click(context) {\n  this.dialog()?.close();\n}',
      'function div0$on_keydown_enter(context, $event) {\n  if (_isKey($event, \'enter\', 0)) this.a().b[this.c()].d();\n}',
      'function div0$on_focus(context, $event) {\n  this.row($event.target).go(this.a);\n}',
      'function div0$on_blur(context) {\n  this.delete(this.a).run();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('calls on the component a method named like a reserved word', async () => {
    const result = await run('<div (click)="delete()" (focus)="void($event)" (blur)="new.run(a)"></div>');

    expect(result.functions).toEqual([
      'function div0$on_click(context) {\n  this.delete();\n}',
      'function div0$on_focus(context, $event) {\n  this.void($event);\n}',
      'function div0$on_blur(context) {\n  this.new.run(this.a);\n}'
    ]);
    expectValidJavascript(result);
  });

  it('resolves the keys of a handler named like a reserved word as in any expression, its TypeScript dropped', async () => {
    const result = await run('<div (click)="delete[kind]()" (focus)="new[x!].run()"></div>');

    expect(result.functions).toEqual([
      'function div0$on_click(context) {\n  this.delete[this.kind]();\n}',
      'function div0$on_focus(context) {\n  this.new[this.x].run();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('reads on the component a handler named like a reserved word asserted non-null, the assertion dropped', async () => {
    const result = await run('<div (click)="delete!()" (focus)="new!.run()"></div>');

    expect(result.functions).toEqual([
      'function div0$on_click(context) {\n  this.delete();\n}',
      'function div0$on_focus(context) {\n  this.new.run();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('appends a number to the name of the handler of an event listened to twice', async () => {
    const { constants, functions } = await run('<div (click)="f()" (click)="g()"></div>');

    expect(constants[0]).toContain('events: [{ name: \'click\', handler: div0$on_click }, { name: \'click\', handler: div0$on_click1 }]');
    expect(functions).toEqual(['function div0$on_click(context) {\n  this.f();\n}', 'function div0$on_click1(context) {\n  this.g();\n}']);
  });

  it('listens to a key event as its event, making the call only for its key', async () => {
    const result = await run('<input (keydown.enter)="save()" (keyup.control.shift.z)="redo(1)" (keydown.code.keyA)="select($event)" (keydown.\\)="slash()" />');

    expect(result.constants[0]).toContain([
      'events: [',
      '    { name: \'keydown\', handler: input0$on_keydown_enter },',
      '    { name: \'keyup\', handler: input0$on_keyup_control_shift_z },',
      '    { name: \'keydown\', handler: input0$on_keydown_code_keyA },',
      '    { name: \'keydown\', handler: input0$on_keydown__ }',
      '  ]'
    ].join('\n'));
    expect(result.functions).toEqual([
      'function input0$on_keydown_enter(context, $event) {\n  if (_isKey($event, \'enter\', 0)) this.save();\n}',
      'function input0$on_keyup_control_shift_z(context, $event) {\n  if (_isKey($event, \'z\', 10)) this.redo(1);\n}',
      'function input0$on_keydown_code_keyA(context, $event) {\n  if (_isKey($event, \'keya\', 0, true)) this.select($event);\n}',
      'function input0$on_keydown__(context, $event) {\n  if (_isKey($event, \'\\\\\', 0)) this.slash();\n}'
    ]);
    expectValidJavascript(result);
  });

  it('joins the key events making the same call as the last listener of their event, filtered too', async () => {
    const result = await run('<input (keydown.enter)="save(a)" (keydown.escape)="save(a)" (keydown.shift.tab)="save(a)" (click)="save(a)" />');

    expect(result.constants[0]).toContain([
      'events: [',
      '    { name: \'keydown\', handler: input0$on_keydown_enter_escape_shift_tab },',
      '    { name: \'click\', handler: input0$on_click }',
      '  ]'
    ].join('\n'));
    expect(result.functions).toEqual([
      'function input0$on_keydown_enter_escape_shift_tab(context, $event) {\n  if (_isKey($event, \'enter\', 0) || _isKey($event, \'escape\', 0) || _isKey($event, \'tab\', 8)) this.save(this.a);\n}',
      'function input0$on_click(context) {\n  this.save(this.a);\n}'
    ]);
    expectValidJavascript(result);
  });

  it('joins no key event making another call, following a listener of its event making another one, or a listener without filter', async () => {
    const { constants } = await run([
      '<input',
      '(keydown.enter)="save(a)" (keydown.escape)="save(b)"',
      '(keyup.enter)="close()" (keyup)="log()" (keyup.escape)="close()"',
      '(focus)="close()" (keydown.tab)="next()" (keydown)="next()" (keydown.space)="next()" />'
    ].join(' '));

    expect(constants[0]).toContain([
      '    { name: \'keydown\', handler: input0$on_keydown_enter },',
      '    { name: \'keydown\', handler: input0$on_keydown_escape },',
      '    { name: \'keyup\', handler: input0$on_keyup_enter },',
      '    { name: \'keyup\', handler: input0$on_keyup },',
      '    { name: \'keyup\', handler: input0$on_keyup_escape },',
      '    { name: \'focus\', handler: input0$on_focus },',
      '    { name: \'keydown\', handler: input0$on_keydown_tab },',
      '    { name: \'keydown\', handler: input0$on_keydown },',
      '    { name: \'keydown\', handler: input0$on_keydown_space }'
    ].join('\n'));
  });

  it('joins the key events of a branch in its own list', async () => {
    const result = await run('<div (keydown.enter)="f()" @if (cond()) { (keydown.escape)="f()" (keydown.tab)="f()" }></div>');

    expect(result.constants[0]).toContain('events: [{ name: \'keydown\', handler: div0$on_keydown_escape_tab }]');
    expect(result.constants[1]).toContain('events: [{ name: \'keydown\', handler: div0$on_keydown_enter }]');
    expectValidJavascript(result);
  });

  it('rejects a handler starting with a reserved word that is not a valid expression', async () => {
    await expect(run('<div (click)="delete[a=1]()"></div>')).rejects.toThrow('is not allowed inside template expressions');
  });

  it('does not leak $event into the context after generating events', async () => {
    const context = new GeneratorContext(cache);
    await run('<div (click)="f($event)"></div>', context);

    expect(context.hasUnresolvableIdentifier('$event')).toBe(false);
    expect(() => context.addUnresolvableIdentifier('$event')).not.toThrow();
  });

  it('names the function rendering the children in the constant of the element, and queues it', async () => {
    const { code, constants, functionsToProcess } = await run('<div><x-b></x-b></div>');

    expect(code).toEqual(['_renderPlainElement(root, context, null, div0$element);']);
    expect(constants).toEqual(['const div0$element = { tagName: \'div\', children: div0Children };']);
    expect(functionsToProcess?.get('div0Children')).toMatchObject({
      fn: { parentNode: 'div0' },
      args: ['div0', 'parentContext']
    });
  });

  it('declares the element ref naming the element after its children, rendering them in the scope of the element', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('panel');
    const { constants, functionsToProcess } = await run('<div #panel><x-b></x-b></div>', context);

    expect(constants).toEqual(['const div0$element = { tagName: \'div\', children: div0Children, ref: \'panel\', refSlot: 5 };']);
    expect(functionsToProcess?.get('div0Children')?.fn.context).toBe(context);
  });

  it('declares the element ref naming an element without children', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('field');
    // At the top of the block of a scope tracking its nodes, the element gets a slot after the variables
    context.tracksNodes = true;
    const { constants } = await run('<input #field />', context);
    expect(constants).toEqual(['const input0$element = { tagName: \'input\', ref: \'field\', refSlot: 5, slot: 6 };']);
  });

  it('renders an element structural directives are applied to in a scope of its own, reading the variables one scope up, its anchor taking the slot', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'variable');
    context.tracksNodes = true;
    const { constants, functions, functionsToProcess } = await run('<input *guard title="{ row }" />', context);

    // The slot of its anchor, after the variable
    expect(constants[0]).toContain('slot: 6');
    expect(functions).toEqual(expect.arrayContaining(['function input0$title(context) {\n  return _read(context, 1, 5);\n}']));
    expect(functionsToProcess?.size).toBe(0);
  });

  it('renders the children of an element a structural directive is applied to in a scope of their own', async () => {
    const context = new GeneratorContext(cache);
    const { functionsToProcess } = await run('<div *visible><span></span></div>', context);
    const childrenContext = functionsToProcess?.get('div0Children')?.fn.context;
    expect(childrenContext).not.toBe(context);
    expect(childrenContext).toBeInstanceOf(GeneratorContext);
  });

  it.each([
    ['an <svg>', '<svg><g *visible /></svg>', 'svg0Children', new GeneratorContext(cache), 'svg'],
    ['a <math>', '<math><mi *visible /></math>', 'math0Children', new GeneratorContext(cache), 'mathml'],
    ['a <foreignObject>', '<foreignObject><div *visible /></foreignObject>', 'foreignObject0Children', new GeneratorContext(cache, 'svg'), 'html']
  ])('renders the children of %s in a context of their namespace', async (_description, template, key, context, namespace) => {
    const { functionsToProcess } = await run(template, context);
    const childrenContext = functionsToProcess?.get(key)?.fn.context;
    expect(childrenContext).not.toBe(context);
    expect(childrenContext?.namespace).toBe(namespace);
  });

  it('renders the children of an element keeping the namespace of its scope in the same context', async () => {
    const context = new GeneratorContext(cache, 'svg');
    const { functionsToProcess } = await run('<g><circle *visible /></g>', context);
    expect(functionsToProcess?.get('g0Children')?.fn.context).toBe(context);
  });

  it.each([
    ['svg', 1],
    ['math', 2]
  ])('names the namespace %s opens in its constant, with no code changing how the elements are created', async (tag, namespace) => {
    const { code, functionsToProcess, constants } = await run(`<${tag}><a *visible></a></${tag}>`);
    expect(code).toEqual([`_renderPlainElement(root, context, null, ${tag}0$element);`]);
    expect(constants).toEqual([`const ${tag}0$element = { tagName: '${tag}', namespace: ${namespace}, children: ${tag}0Children };`]);
    expect(functionsToProcess?.get(`${tag}0Children`)?.fn.precode).toBeUndefined();
  });

  it('names the namespace of the elements of its scope, and none for an HTML one', async () => {
    const { constants } = await run('<circle />', new GeneratorContext(cache, 'svg'));
    const { constants: mathml } = await run('<mi />', new GeneratorContext(cache, 'mathml'));
    const { constants: html } = await run('<div />');
    expect(constants).toEqual(['const circle0$element = { tagName: \'circle\', namespace: 1 };']);
    expect(mathml).toEqual(['const mi0$element = { tagName: \'mi\', namespace: 2 };']);
    expect(html).toEqual(['const div0$element = { tagName: \'div\' };']);
  });

  it('creates the children of a foreignObject as HTML elements, keeping the foreignObject in the namespace of its parent', async () => {
    const { code, functionsToProcess, constants } = await run('<foreignObject><div *visible></div></foreignObject>', new GeneratorContext(cache, 'svg'));
    expect(code).toEqual(['_renderPlainElement(root, context, null, foreignObject0$element);']);
    expect(constants).toEqual(['const foreignObject0$element = { tagName: \'foreignObject\', namespace: 1, children: foreignObject0Children };']);
    expect(functionsToProcess?.get('foreignObject0Children')?.fn.precode).toBeUndefined();
    expect(functionsToProcess?.get('foreignObject0Children')?.fn.context.namespace).toBe('html');
  });

  it('generates the class and the style of the element as one descriptor each, before its attributes: the static string parsed, the keys bound one by one with their units, and the ones of a branch removed with it', async () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('width');
    const result = await run(`<div style="color: red" style.width.px="{width()}" class.on="{1}" style.--accent="{'blue'}" @if (x) { style.top.%="{5}" }></div>`, context);

    expect(result.constants).toEqual([[
      'const div0$style$binding = {',
      '  name: \'style\',',
      '  text: \'color: red\',',
      '  statics: [\'color\', \'red\'],',
      '  keys: [\'width\', \'--accent\'],',
      '  values: [div0$style_width, div0$style___accent],',
      '  units: [\'px\', \'\'],',
      '  properties: _STYLE_PROPERTIES,',
      '  setter: _setReactiveStyling,',
      '  update: _setExpressionStyling,',
      '  effect: 0,',
      '  target: 1,',
      '  indexed: true',
      '};'
    ].join('\n'), [
      'const div0$conditional$binding = {',
      '  branches: [',
      '    {',
      '      condition: div0$if,',
      '      attributes: [',
      '        {',
      '          name: \'style\',',
      '          keys: [\'top\'],',
      '          values: [div0$style_top],',
      '          units: [\'%\'],',
      '          properties: _STYLE_PROPERTIES,',
      '          setter: _setExpressionStyling,',
      '          unbind: _removeStyling',
      '        }',
      '      ],',
      '      styling: 2',
      '    }',
      '  ],',
      '  update: _runConditionalBinding,',
      '  effect: 3',
      '};'
    ].join('\n'), [
      'const div0$element = {',
      '  tagName: \'div\',',
      '  attributes: [',
      '    { name: \'class\', keys: [\'on\'], values: [div0$class_on], setter: _setExpressionStyling },',
      '    div0$style$binding',
      '  ],',
      '  conditionalBindings: [div0$conditional$binding],',
      '  styling: 2',
      '};'
    ].join('\n')]);
    expectValidJavascript(result);
  });

  it('binds the classes bound one by one in one binding of the class, before the attributes', async () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('active');
    const result = await run('<div class.is-on="{active()}" title="x" class.big="{2 > 1}"></div>', context);

    expect(result.constants).toEqual([[
      'const div0$class$binding = {',
      '  name: \'class\',',
      '  keys: [\'is-on\', \'big\'],',
      '  values: [div0$class_is_on, div0$class_big],',
      '  setter: _setReactiveStyling,',
      '  update: _setExpressionStyling,',
      '  effect: 0,',
      '  target: 1,',
      '  indexed: true',
      '};'
    ].join('\n'), 'const div0$element = { tagName: \'div\', statics: [\'title\', \'x\'], attributes: [div0$class$binding] };']);
    expect(result.functions).toEqual([
      'function div0$class_is_on(context) {\n  return this.active();\n}',
      'function div0$class_big(context) {\n  return 2 > 1;\n}'
    ]);
    expectValidJavascript(result);
  });

  it('passes to the binding of the class the constant listing the variables of the template its expressions read', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'variable');
    const { constants, reads } = await run('<div class="{row.kind}" class.on="{row.active}"></div>', context);

    expect(constants[0]).toBe([
      'const div0$class$binding = {',
      '  name: \'class\',',
      '  string: div0$class,',
      '  keys: [\'on\'],',
      '  values: [div0$class_on],',
      '  setter: _setReactiveStyling,',
      '  reads: _reads0,',
      '  update: _setExpressionStyling,',
      '  effect: 0,',
      '  target: 1,',
      '  indexed: true',
      '};'
    ].join('\n'));
    expect(reads).toEqual(['const _reads0 = [0];']);
  });

  it('generates the part of the element as one descriptor, its static parts parsed as classes, the keys bound one by one', async () => {
    const { constants } = await run('<button part="tab  item" part.selected="{1}"></button>', new GeneratorContext(cache));

    expect(constants.at(-1)).toBe([
      'const button0$element = {',
      '  tagName: \'button\',',
      '  attributes: [',
      '    {',
      '      name: \'part\',',
      '      text: \'tab item\',',
      '      statics: [\'tab\', true, \'item\', true],',
      '      keys: [\'selected\'],',
      '      values: [button0$part_selected],',
      '      setter: _setExpressionStyling',
      '    }',
      '  ]',
      '};'
    ].join('\n'));
  });

  it('keeps part as an input of a component declaring it', async () => {
    const context = new GeneratorContext(cacheWith({ part: new ComponentPropertyMetadata('part', 'string') }));
    const { constants } = await run('<my-el part="a"></my-el>', context);
    expect(constants).toEqual(['const my_el0$element = { tagName: \'my-el\', attributes: [{ name: \'part\', value: \'a\', setter: _setInput }] };']);
  });

  it('keeps class and style as inputs of a component declaring them, and leaves out an empty static string', async () => {
    const context = new GeneratorContext(cacheWith({ class: new ComponentPropertyMetadata('class', 'string') }));
    const { constants } = await run('<my-el class="a" style=" ; "></my-el>', context);
    expect(constants).toEqual(['const my_el0$element = { tagName: \'my-el\', attributes: [{ name: \'class\', value: \'a\', setter: _setInput }] };']);
  });

  it('flags the states the runtime creates: for a component, for directives, for structural directives, for branches applying directives', async () => {
    const flagsOf = async (template: string) => /styling: (\d+)/.exec((await run(template, new GeneratorContext(cacheWith({})))).constants.at(-1)!)?.[1];
    expect(await flagsOf('<my-el class="a" style.width.px="{1}"></my-el>')).toBe('24');
    expect(await flagsOf('<div class="a" @@tip()></div>')).toBe('8');
    expect(await flagsOf('<my-el part="tab" part.on="{1}"></my-el>')).toBe('32');
    expect(await flagsOf('<div part="tab" @if (x) { part.on="{1}" }></div>')).toBe('4');
    expect(await flagsOf('<div part.on="{1}" @if (x) { part="b" }></div>')).toBe('4');
    expect(await flagsOf('<div part="a" style="top: 0" @if (x) { @@tip() }></div>')).toBe('6');
    expect(await flagsOf('<div *visible style="top: 0"></div>')).toBe('2');
    expect(await flagsOf('<div class="a" style="top: 0" @if (x) { @@tip() }></div>')).toBe('3');
    expect(await flagsOf('<div class="a" @if (x) { style.top.px="{1}" }></div>')).toBeUndefined();
    expect(await flagsOf('<div @@tip()></div>')).toBeUndefined();
    expect(await flagsOf('<div class.a="{1}" @if (x) { class="b" }></div>')).toBe('1');
    expect(await flagsOf('<div class="a" @if (x) { class.b="{1}" }></div>')).toBe('1');
    expect(await flagsOf('<div style.top.px="{1}" @if (x) { style="left: 0" }></div>')).toBe('2');
  });

  it('gives the parser of the declarations to a style string bound to an expression only', async () => {
    const constantsOf = async (template: string) => (await run(template, new GeneratorContext(cacheWith({})))).constants.join('\n');
    expect(await constantsOf('<div style="{1}"></div>')).toContain('parse: _parseStyle');
    expect(await constantsOf('<div style="top: 0" class="{1}" style.width.px="{1}"></div>')).not.toContain('parse');
  });

  it('renders each element through the function linking only what it holds', async () => {
    const renderOf = async (template: string) => {
      const context = new GeneratorContext(cacheWith({}));
      context.addIdentifier('field');
      return (await run(template, context)).code[0].split('(')[0];
    };
    expect(await renderOf('<div class="a" style.width.px="{1}"></div>')).toBe('_renderPlainElement');
    expect(await renderOf('<input class="a" #field />')).toBe('_renderRefElement');
    expect(await renderOf('<my-el></my-el>')).toBe('_renderPlainElement');
    expect(await renderOf('<my-el #field></my-el>')).toBe('_renderRefElement');
    expect(await renderOf('<my-el class="a" style.width.px="{1}" #field></my-el>')).toBe('_renderComponentElement');
    expect(await renderOf('<my-el attr.title="a"></my-el>')).toBe('_renderComponentElement');
    expect(await renderOf('<input @@tip() #field />')).toBe('_renderDirectiveElement');
    expect(await renderOf('<input @if (x) { title="a" } #field />')).toBe('_renderDirectiveElement');
    expect(await renderOf('<input class="a" title="a" @@tip() />')).toBe('_renderDirectiveElement');
    expect(await renderOf('<my-el class="a" title="a" @@tip()></my-el>')).toBe('_renderDirectiveElement');
    expect(await renderOf('<input title="a" @if (x) { @@tip() } />')).toBe('_renderBoundElement');
    expect(await renderOf('<input class="a" @if (x) { class.b="{true}" } />')).toBe('_renderBoundElement');
    expect(await renderOf('<my-el @if (x) { title="a" }></my-el>')).toBe('_renderBoundElement');
    expect(await renderOf('<my-el class="a"><template row()></template></my-el>')).toBe('_renderBoundElement');
    expect(await renderOf('<div class="a" *visible></div>')).toBe('_renderStructuralElement');
  });

  it('describes the class of an element applying structural directives without slots, the runtime keeping its binding', async () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('kind');
    const { constants } = await run('<div *visible class="{kind()}"></div>', context);
    expect(constants.join('\n')).toContain('attributes: [{ name: \'class\', string: div0$class, setter: _setReactiveStyling }]');
  });

  it('gives the directives of an element applying more than one their order, the ones of its branches included', async () => {
    const { constants } = await run('<div @@first() @if (x) { @@second() } @@third()></div>');
    const text = constants.join('\n');
    expect(text).toContain('{ selector: \'second\', order: 1 }');
    expect(text).toContain('directives: [{ selector: \'first\' }, { selector: \'third\', order: 2 }]');
  });

  describe('conditional bindings', () => {
    it('generates the classes of a branch, removed when it is no longer selected, even when the branch writes nothing else', async () => {
      const result = await run('<div @if (cond()) { class.on="{1}" }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: div0$if,',
        '      attributes: [',
        '        {',
        '          name: \'class\',',
        '          keys: [\'on\'],',
        '          values: [div0$class_on],',
        '          setter: _setExpressionStyling,',
        '          unbind: _removeStyling',
        '        }',
        '      ],',
        '      styling: 1',
        '    }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const div0$element = { tagName: \'div\', conditionalBindings: [div0$conditional$binding] };']);
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.cond();\n}',
        'function div0$class_on(context) {\n  return 1;\n}'
      ]);
      expectValidJavascript(result);
    });

    it('skips the conditional bindings whose branches declare no binding', async () => {
      const { constants, functions } = await run('<div @if (cond()) { } @else { } @switch (mode()) { @case (1) { } } @switch (mode()) { }></div>');

      expect(constants).toEqual(['const div0$element = { tagName: \'div\' };']);
      expect(functions).toEqual([]);
    });

    it('keeps the branches declaring no binding of a conditional binding declaring some, leaving their lists out', async () => {
      const result = await run('<div @if (cond()) { } @else { title="x" }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    { condition: div0$if },',
        '    { attributes: [{ name: \'title\', value: \'x\', setter: _setProperty, unbind: _removeAttribute }] }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const div0$element = { tagName: \'div\', conditionalBindings: [div0$conditional$binding] };']);
      expectValidJavascript(result);
    });

    it('generates attributes, events and nested bindings, naming the conditions after the element', async () => {
      const result = await run('<div @if (cond()) { title="x" (click)="f()" @if (inner()) { id="y" } }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: div0$if,',
        '      attributes: [{ name: \'title\', value: \'x\', setter: _setProperty, unbind: _removeAttribute }],',
        '      events: [{ name: \'click\', handler: div0$on_click }],',
        '      conditionalBindings: [',
        '        {',
        '          branches: [',
        '            {',
        '              condition: div0$if1,',
        '              attributes: [{ name: \'id\', value: \'y\', setter: _setProperty, unbind: _removeAttribute }]',
        '            }',
        '          ]',
        '        }',
        '      ]',
        '    }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const div0$element = { tagName: \'div\', conditionalBindings: [div0$conditional$binding] };']);
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.cond();\n}',
        'function div0$on_click(context) {\n  this.f();\n}',
        'function div0$if1(context) {\n  return this.inner();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('leaves out the attribute, event and nested lists a branch does not declare', async () => {
      const result = await run('<div @if (cond()) { @if (inner()) { id="y" } }></div>');
      const [constant] = result.constants;

      expect(constant).toContain('condition: div0$if,\n      conditionalBindings: [');
      expect(constant.match(/attributes:/g)).toHaveLength(1);
      expect(constant).not.toContain('events:');
      expect(constant).not.toContain('directives:');
      expectValidJavascript(result);
    });

    it('generates the branches of an @if chain in declaration order, the @else one having no condition', async () => {
      const result = await run('<div @if (a()) { title="x" } @else if (b()) { title="y" } @else { title="z" }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: div0$if,',
        '      attributes: [{ name: \'title\', value: \'x\', setter: _setProperty, unbind: _removeAttribute }]',
        '    },',
        '    {',
        '      condition: div0$if1,',
        '      attributes: [{ name: \'title\', value: \'y\', setter: _setProperty, unbind: _removeAttribute }]',
        '    },',
        '    { attributes: [{ name: \'title\', value: \'z\', setter: _setProperty, unbind: _removeAttribute }] }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const div0$element = { tagName: \'div\', conditionalBindings: [div0$conditional$binding] };']);
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.a();\n}',
        'function div0$if1(context) {\n  return this.b();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('generates the expression of a @switch and the values of its branches, the @default one having none', async () => {
      const context = new GeneratorContext(cache);
      context.addSignalClassField('mode');
      const result = await run('<div @switch (mode()) { @case (\'a\') @case (\'b\') { title="x" } @default { id="y" } }></div>', context);

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  expression: div0$switch,',
        '  branches: [',
        '    {',
        '      condition: [\'a\', \'b\'],',
        '      attributes: [{ name: \'title\', value: \'x\', setter: _setProperty, unbind: _removeAttribute }]',
        '    },',
        '    {',
        '      condition: null,',
        '      attributes: [{ name: \'id\', value: \'y\', setter: _setProperty, unbind: _removeAttribute }]',
        '    }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const div0$element = { tagName: \'div\', conditionalBindings: [div0$conditional$binding] };']);
      expect(result.functions).toEqual(['function div0$switch(context) {\n  return this.mode();\n}']);
      expectValidJavascript(result);
    });

    it('reads the values of a @case written with names from a function of the module, passing the variables they read', async () => {
      const context = new GeneratorContext(cache);
      context.addIdentifier('item', 'variable');
      context.addImportedIdentifier('Status', '__import_Status');
      const { constants, functions, reads } = await run('<div @switch (kind) { @case (Status.B, item) { id="y" } @case (2) { id="z" } }></div>', context);

      expect(constants.join('\n')).toContain('condition: div0$case');
      expect(constants.join('\n')).toContain('condition: [2]');
      expect(constants.join('\n')).toContain('reads: _reads0');
      expect(reads).toEqual(['const _reads0 = [0];']);
      expect(functions).toContain('function div0$case(context) {\n  return [__import_Status.B, _read(context, 1, 5)];\n}');
    });

    it('resolves the conditions and the expressions against the current scope, passing the variables they read', async () => {
      const context = new GeneratorContext(cache);
      context.addIdentifier('item', 'variable');
      const { constants, functions, reads } = await run('<div @if (item.active) { title="x" } @switch (item.kind) { @case (1) { id="y" } }></div>', context);

      expect(constants.join('\n').match(/reads: _reads0/g)).toHaveLength(2);
      expect(reads).toEqual(['const _reads0 = [0];']);
      // Evaluated in the scope of the branch, inside the one of the element
      expect(functions).toEqual([
        'function div0$if(context) {\n  return _read(context, 1, 5).active;\n}',
        'function div0$switch(context) {\n  return _read(context, 1, 5).kind;\n}'
      ]);
    });

    it('does not query the metadata of a native element', async () => {
      const context = new GeneratorContext({ getOrInsert: async () => { throw new Error('No metadata'); }, getImport: () => Promise.reject(new Error('No import')), set: () => undefined });
      const { constants } = await run('<div @if (cond()) { title="x" }></div>', context);

      expect(constants[0]).toContain('unbind: _removeAttribute');
    });

    it('generates a custom element of another library like a native element, without querying its metadata', async () => {
      const context = new GeneratorContext({ getOrInsert: async () => { throw new Error('No metadata'); }, getImport: () => Promise.reject(new Error('No import')), set: () => undefined });
      context.addCustomElementPatterns('sl-*');
      const { constants } = await run('<sl-button @if (cond()) { variant="primary" }></sl-button>', context);

      expect(constants[0]).toContain('unbind: _removeAttribute');
    });

    it('generates the directives applied inside a conditional binding', async () => {
      const result = await run('<div @if (cond()) { title="x" @@first @if (inner()) { @@second(display="block") } }></div>', new GeneratorContext(cacheWith({ display: new ComponentPropertyMetadata('display', 'string', { required: false }) })));

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: div0$if,',
        '      attributes: [{ name: \'title\', shared: true, value: \'x\', setter: _setProperty, unbind: _removeAttribute }],',
        '      conditionalBindings: [',
        '        {',
        '          branches: [',
        '            {',
        '              condition: div0$if1,',
        '              directives: [',
        '                {',
        '                  selector: \'second\',',
        '                  order: 1,',
        '                  attributes: [{ name: \'display\', value: \'block\', setter: _setInput }]',
        '                }',
        '              ]',
        '            }',
        '          ]',
        '        }',
        '      ],',
        '      directives: [{ selector: \'first\' }]',
        '    }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        // A branch applies directives: the runtime creates the states of every attribute the template shares
        'const div0$element = {',
        '  tagName: \'div\',',
        '  conditionalBindings: [div0$conditional$binding],',
        '  shared: [\'title\'],',
        '  sharedAlways: true',
        '};'
      ].join('\n')]);
      expectValidJavascript(result);
    });

    it('uses the component metadata to describe known optional properties', async () => {
      const context = new GeneratorContext(cacheWith({ title: new ComponentPropertyMetadata('title', 'string', { required: false }) }));
      const { constants } = await run('<my-el @if (cond()) { title="x" } @else { title="y" }></my-el>', context);

      expect(constants[0].match(/unbind: _resetProperty/g)).toHaveLength(2);
      expect(constants[0]).not.toContain('defaultValue');
    });

    it('separates the descriptors of several conditional bindings', async () => {
      const result = await run('<div @if (first()) { title="x" } @if (second()) { id="y" } @switch (mode()) { @case (1) { lang="z" } }></div>');

      expect(result.constants.join('\n').match(/branches: \[/g)).toHaveLength(3);
      expect(result.functions.map(declaration => declaration.split('(')[0])).toEqual(['function div0$if', 'function div0$if1', 'function div0$switch']);
      expectValidJavascript(result);
    });

    it('does not add unbind information for required properties, which the branch selected next binds again', async () => {
      const context = new GeneratorContext(cache);
      context.cache = cacheWith({
        title: new ComponentPropertyMetadata('title', 'string', { required: true }),
        label: new ComponentPropertyMetadata('label', 'string', { required: false })
      });
      const result = await run('<my-el @if (cond()) { title="x" label="l" } @else { title="y" }></my-el>', context);

      expect(result.constants).toEqual([[
        'const my_el0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: my_el0$if,',
        '      attributes: [',
        '        { name: \'title\', value: \'x\', setter: _setInput },',
        '        { name: \'label\', value: \'l\', setter: _setInput, unbind: _resetProperty }',
        '      ]',
        '    },',
        '    { attributes: [{ name: \'title\', value: \'y\', setter: _setInput }] }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), 'const my_el0$element = { tagName: \'my-el\', conditionalBindings: [my_el0$conditional$binding] };']);
      expectValidJavascript(result);
    });
  });

  describe('directives', () => {
    it('passes a directive declared without bindings', async () => {
      const { constants } = await run('<div @@myDirective></div>');

      expect(constants).toEqual(['const div0$element = { tagName: \'div\', directives: [{ selector: \'myDirective\' }] };']);
    });

    it('generates the conditional bindings of a directive, resetting its properties to their default value', async () => {
      const selectors = new Array<string>();
      const context = new GeneratorContext(cache);
      context.addSignalClassField('mode');
      context.cache = {
        getOrInsert: async selector => {
          selectors.push(selector);
          return {
            properties: new Map([
              ['label', new ComponentPropertyMetadata('label', 'string', { required: false })],
              ['display', new ComponentPropertyMetadata('display', 'string', { required: false })],
              ['title', new ComponentPropertyMetadata('title', 'string', { required: false })]
            ])
          } as never;
        },
        getImport: () => Promise.reject(new Error('No import')),
        set: () => undefined
      };
      const result = await run('<div @@myDirective(label="x" @if (cond()) { display="{mode()}" (toggled)="onToggled()" @if (inner()) { title="z" } } @else { display="none" })></div>', context);

      expect(selectors).toEqual(['@@myDirective', '@@myDirective', '@@myDirective', '@@myDirective']);
      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    {',
        '      condition: div0$if,',
        '      attributes: [',
        '        {',
        '          name: \'display\',',
        '          value: div0$myDirective_display,',
        '          setter: _setReactiveInput,',
        '          unbind: _resetProperty',
        '        }',
        '      ],',
        '      events: [{ name: \'toggled\', handler: div0$myDirective_on_toggled }],',
        '      conditionalBindings: [',
        '        {',
        '          branches: [',
        '            {',
        '              condition: div0$if1,',
        '              attributes: [{ name: \'title\', value: \'z\', setter: _setInput, unbind: _resetProperty }]',
        '            }',
        '          ]',
        '        }',
        '      ]',
        '    },',
        '    { attributes: [{ name: \'display\', value: \'none\', setter: _setInput, unbind: _resetProperty }] }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const div0$element = {',
        '  tagName: \'div\',',
        '  directives: [',
        '    {',
        '      selector: \'myDirective\',',
        '      attributes: [{ name: \'label\', value: \'x\', setter: _setInput }],',
        '      conditionalBindings: [div0$conditional$binding]',
        '    }',
        '  ]',
        '};'
      ].join('\n')]);
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.cond();\n}',
        'function div0$myDirective_display(context) {\n  return this.mode();\n}',
        'function div0$myDirective_on_toggled(context) {\n  this.onToggled();\n}',
        'function div0$if1(context) {\n  return this.inner();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('generates the expression and the branches of a @switch declared in a directive', async () => {
      const context = new GeneratorContext(cacheWith({ display: new ComponentPropertyMetadata('display', 'string', { required: false }) }));
      const result = await run('<div @@myDirective(@switch (mode()) { @case (1) { display="block" } @default { (toggled)="onToggled()" } })></div>', context);
      const [constant] = result.constants;

      expect(constant).toContain('expression: div0$switch,');
      expect(constant).toContain('condition: [1],');
      expect(constant).toContain('{ condition: null, events: [{ name: \'toggled\', handler: div0$myDirective_on_toggled }] }');
      expect(result.constants.join('\n').match(/directives:/g)).toHaveLength(1);
      expect(result.functions).toEqual([
        'function div0$myDirective_on_toggled(context) {\n  this.onToggled();\n}',
        'function div0$switch(context) {\n  return this.mode();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('throws when the metadata of a directive property is not available', async () => {
      await expect(run('<div @@myDirective(display="block")></div>', new GeneratorContext({ getOrInsert: async () => undefined } as unknown as ContextCache))).rejects.toThrow('Unable to resolve the metadata of property "display" of @@myDirective');
    });

    it('throws when the metadata of a directive property bound inside a conditional binding is not available', async () => {
      await expect(run('<div @@myDirective(@if (cond()) { display="block" })></div>', new GeneratorContext({ getOrInsert: async () => undefined } as unknown as ContextCache))).rejects.toThrow('Unable to resolve the metadata of property "display" of @@myDirective');
    });

    it('throws when the directive metadata does not declare a property bound inside a conditional binding', async () => {
      const context = new GeneratorContext(cacheWith({ display: new ComponentPropertyMetadata('display', 'string') }));

      await expect(run('<div @@myDirective(@if (cond()) { other="x" })></div>', context)).rejects.toThrow('Unable to resolve the metadata of property "other" of @@myDirective');
    });

    it('generates the properties and events of a directive, without unbind information, naming their functions after the element and the selector', async () => {
      const context = new GeneratorContext(cache);
      context.addSignalClassField('mode');
      context.cache = cacheWith({ display: new ComponentPropertyMetadata('display', 'string', { required: false }), mode: new ComponentPropertyMetadata('mode', 'string', { required: false }) });
      const result = await run('<my-el @@my-directive(display="block" mode="{mode}" (toggled)="onToggled($event)")></my-el>', context);

      expect(result.constants).toEqual([[
        'const my_el0$my_directive_mode$binding = {',
        '  name: \'mode\',',
        '  value: my_el0$my_directive_mode,',
        '  setter: _setReactiveInput,',
        '  update: _setExpressionInput,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const my_el0$element = {',
        '  tagName: \'my-el\',',
        '  directives: [',
        '    {',
        '      selector: \'my-directive\',',
        '      attributes: [{ name: \'display\', value: \'block\', setter: _setInput }, my_el0$my_directive_mode$binding],',
        '      events: [{ name: \'toggled\', handler: my_el0$my_directive_on_toggled }]',
        '    }',
        '  ]',
        '};'
      ].join('\n')]);
      expect(result.functions).toEqual([
        'function my_el0$my_directive_mode(context) {\n  return this.mode;\n}',
        'function my_el0$my_directive_on_toggled(context, $event) {\n  this.onToggled($event);\n}'
      ]);
      expectValidJavascript(result);
    });

    it('passes the directives after the conditional bindings', async () => {
      const result = await run('<div class="a" @if (cond()) { title="x" } @@first @@second(display="block")></div>', new GeneratorContext(cacheWith({ display: new ComponentPropertyMetadata('display', 'string', { required: false }) })));
      const [binding, constant] = result.constants;

      expect(binding).toContain('condition: div0$if');
      expect(constant.indexOf('conditionalBindings: [div0$conditional$binding]')).toBeLessThan(constant.indexOf('selector: \'first\''));
      expect(constant.indexOf('selector: \'first\'')).toBeLessThan(constant.indexOf('selector: \'second\''));
      expectValidJavascript(result);
    });

    it('leaves out the conditional bindings of an element declaring none, before its directives', async () => {
      const result = await run('<div @@myDirective(display="block")></div>', new GeneratorContext(cacheWith({ display: new ComponentPropertyMetadata('display', 'string', { required: false }) })));

      expect(result.constants).toEqual(['const div0$element = {\n  tagName: \'div\',\n  directives: [{ selector: \'myDirective\', attributes: [{ name: \'display\', value: \'block\', setter: _setInput }] }]\n};']);
      expectValidJavascript(result);
    });

    it('sets the inputs of a directive by the name of their property, never by their alias', async () => {
      const result = await run('<div @@myDirective(@if (cond()) { hint="x" } @else { hint="y" })></div>', new GeneratorContext(cacheWith({ hint: new ComponentPropertyMetadata('text', 'string', { alias: 'hint' }) })));
      const [constant] = result.constants;

      expect(constant.match(/name: 'text',/g)).toHaveLength(2);
      expect(constant).not.toContain('hint');
      expectValidJavascript(result);
    });
  });

  describe('structural directives', () => {
    it('passes the structural directives, leaving out the structural conditional bindings', async () => {
      const result = await run('<div *first *second(role="admin" level="{count()}")></div>', new GeneratorContext(cacheWith({ role: new ComponentPropertyMetadata('role', 'string', { required: false }), level: new ComponentPropertyMetadata('level', 'string', { required: false }) })));

      expect(result.constants).toEqual([[
        'const div0$second_level$binding = {',
        '  name: \'level\',',
        '  value: div0$second_level,',
        '  setter: _setReactiveInput,',
        '  update: _setExpressionInput,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const div0$element = {',
        '  tagName: \'div\',',
        '  structuralDirectives: [',
        '    { selector: \'first\' },',
        '    {',
        '      selector: \'second\',',
        '      attributes: [{ name: \'role\', value: \'admin\', setter: _setInput }, div0$second_level$binding]',
        '    }',
        '  ]',
        '};'
      ].join('\n')]);
      expect(result.functions).toEqual(['function div0$second_level(context) {\n  return this.count();\n}']);
      expect(result.functionsToProcess?.size).toBe(0);
      expectValidJavascript(result);
    });

    it('declares an element applying structural directives last when it is the last node of its parent, a block without anchor', async () => {
      const context = new GeneratorContext(cache);
      const { code } = await generateElement(parse('<div *first></div>'), 'td0', '0', context, null, false, true);

      expect(code).toEqual(['_renderStructuralElement(td0, context, null, td0__div0$element);']);
      expect(context.constantDeclarations).toEqual(['const td0__div0$element = { tagName: \'div\', structuralDirectives: [{ selector: \'first\' }], last: true };']);
    });

    it('declares last an element applying structural directives only through a conditional binding', async () => {
      const context = new GeneratorContext(cache);
      await generateElement(parse('<div @if (cond()) { *first }></div>'), 'td0', '0', context, null, false, true);

      expect(context.constantDeclarations[1]).toMatch(/structuralConditionalBindings: \[td0__div0\$conditional\$binding\], last: true \};$/);
    });

    it('ignores the position of an element applying no structural directive, which is no block', async () => {
      const context = new GeneratorContext(cache);
      await generateElement(parse('<div title="x"></div>'), 'td0', '0', context, null, false, true);

      expect(context.constantDeclarations).toEqual(['const td0__div0$element = { tagName: \'div\', statics: [\'title\', \'x\'] };']);
    });

    it('names the function rendering the children, each time the element is created, after the structural directives', async () => {
      const { constants, functionsToProcess } = await run('<div *first><span></span></div>');

      expect(constants).toEqual(['const div0$element = { tagName: \'div\', structuralDirectives: [{ selector: \'first\' }], children: div0Children };']);
      expect(functionsToProcess?.get('div0Children')).toMatchObject({
        fn: { parentNode: 'div0' },
        args: ['div0', 'parentContext']
      });
    });

    it('splits a conditional binding applying structural directives from the one binding the element', async () => {
      const result = await run('<div @if (cond()) { title="x" *first } @else { *second }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [',
        '    { condition: div0$if1, structuralDirectives: [{ selector: \'first\' }] },',
        '    { structuralDirectives: [{ selector: \'second\' }] }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const div0$element = {',
        '  tagName: \'div\',',
        '  conditionalBindings: [',
        '    {',
        '      branches: [',
        '        {',
        '          condition: div0$if,',
        '          attributes: [{ name: \'title\', value: \'x\', setter: _setProperty, unbind: _removeAttribute }]',
        '        },',
        '        {}',
        '      ]',
        '    }',
        '  ],',
        '  structuralConditionalBindings: [div0$conditional$binding]',
        '};'
      ].join('\n')]);
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.cond();\n}',
        'function div0$if1(context) {\n  return this.cond();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('skips the element conditional bindings applying only structural directives, even through nested conditional bindings', async () => {
      const result = await run('<div @if (cond()) { *first } @if (other()) { @if (inner()) { *second } }></div>');

      expect(result.constants).toEqual([[
        'const div0$conditional$binding = {',
        '  branches: [{ condition: div0$if, structuralDirectives: [{ selector: \'first\' }] }],',
        '  update: _runConditionalBinding,',
        '  effect: 0',
        '};'
      ].join('\n'), [
        'const div0$conditional$binding1 = {',
        '  branches: [',
        '    {',
        '      condition: div0$if1,',
        '      conditionalBindings: [{ branches: [{ condition: div0$if2, structuralDirectives: [{ selector: \'second\' }] }] }]',
        '    }',
        '  ],',
        '  update: _runConditionalBinding,',
        '  effect: 1',
        '};'
      ].join('\n'), [
        'const div0$element = {',
        '  tagName: \'div\',',
        '  structuralConditionalBindings: [div0$conditional$binding, div0$conditional$binding1]',
        '};'
      ].join('\n')]);
      expectValidJavascript(result);
    });

    it('generates the nested conditional bindings applying structural directives, skipping the ones applying none', async () => {
      const result = await run('<div @switch (mode()) { @case (1) { @if (inner()) { *first } @if (skipped()) { title="x" } } @default { } }></div>');
      const [structural, constant] = result.constants;

      expect(constant).toContain('expression: div0$switch,');
      expect(structural).toContain('expression: div0$switch1,');
      expect(structural).toContain('conditionalBindings: [{ branches: [{ condition: div0$if1, structuralDirectives: [{ selector: \'first\' }] }] }]');
      expect(structural).toContain('{ condition: null }');
      expect(structural).not.toContain('div0$if,');
      expect(constant.indexOf('condition: div0$if,')).toBeLessThan(constant.indexOf('structuralConditionalBindings'));
      expect(result.functions).toEqual([
        'function div0$if(context) {\n  return this.skipped();\n}',
        'function div0$switch(context) {\n  return this.mode();\n}',
        'function div0$if1(context) {\n  return this.inner();\n}',
        'function div0$switch1(context) {\n  return this.mode();\n}'
      ]);
      expectValidJavascript(result);
    });

    it('names the namespace of an svg applying structural directives, which the runtime creates again in it', async () => {
      const { code, constants } = await run('<svg *first><g></g></svg>');

      expect(code).toEqual(['_renderStructuralElement(root, context, null, svg0$element);']);
      expect(constants[0]).toContain('namespace: 1');
    });
  });
});
