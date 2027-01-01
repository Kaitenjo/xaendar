import { createRuntimeCall, GeneratorContext, getRuntimeHelperLines, parseTemplate, type ContextCache, type ElementNode } from '@xaendar/compiler';
import { describe, expect, it, vi } from 'vitest';
import type { GenerateChildren } from '../../types/generate-children.type';
import { toStatements } from '../../utils/server-code/server-code.utils';
import { generateServerElement } from './generate-server-element.state';

const cache = {} as ContextCache;

/**
 * Generates the children of an element as a placeholder naming where they are rendered.
 */
const generateChildren = vi.fn<GenerateChildren>((nodes, parent) => ({ pieces: nodes.length ? [{ html: `{children of ${parent.id}}` }] : [] }));

/**
 * Generates the code of the first element of a template, or of its node, returning its lines, the functions it calls, and the
 * constants and the functions it declares in the module.
 */
const generate = (source: string | ElementNode, context = new GeneratorContext(cache)) => {
  context.addSignalClassField('on');
  context.addSignalClassField('mode');
  const { pieces, functionsToProcess } = generateServerElement(typeof source === 'string' ? parseTemplate(source)[0] as ElementNode : source, { id: 'root' }, '0', context, generateChildren);
  return { code: toStatements(pieces), functionsToProcess, constants: context.constantDeclarations, functions: context.functionDeclarations };
};

/**
 * Writes the declaration of a function of the module returning the value of an expression.
 */
const expressionFunction = (name: string, expression: string) => `function ${name}(context) {\n  return ${expression};\n}`;

describe('generateServerElement', () => {
  it('writes a native element with static and expression attributes as HTML, escaping the values of the expressions when rendered', () => {
    const { code, functionsToProcess, constants, functions } = generate('<a href="/x?a=1&amp;b=&quot;2&quot;" title="{ on() }">t</a>');

    expect(code).toEqual(['out.push(\'<a href="/x?a=1&amp;b=&quot;2&quot;"\' + _ssrAttribute(\'title\', this.on()) + \'>{children of a0}</a>\');']);
    expect(functionsToProcess).toBeUndefined();
    expect(constants).toEqual([]);
    expect(functions).toEqual([]);
  });

  it('writes an attribute without a value empty, as in HTML', () => {
    expect(generate('<div popover></div>').code).toEqual(['out.push(\'<div popover=""></div>\');']);
  });

  it('writes the tag name of an element rendered by the runtime as it is, between quotes', () => {
    const { constants } = generate('<p=x style.top="{ on() }">t</p=x>');

    expect(constants.some(constant => constant.includes('tagName: \'p=x\''))).toBe(true);
  });

  it('writes no end tag for a void element, and a line feed after the start tag of an element dropping it', () => {
    expect(generate('<input value="a" />').code).toEqual(['out.push(\'<input value="a">\');']);
    expect(generate('<pre>x</pre>').code).toEqual(['out.push(\'<pre>\\n{children of pre0}</pre>\');']);
  });

  it('leaves the line feed of an element dropping it to _ssrStartTag, which writes it before the content its directives assign', () => {
    const { code, constants } = generate('<pre @@fill>x</pre>');

    expect(code).toEqual(['_ssrStartTag(out, context, pre0$element);', 'out.push(\'{children of pre0}</pre>\');']);
    expect(constants).toEqual(['const pre0$element = { tagName: \'pre\', leadingNewline: true, children: true, directives: [{ selector: \'fill\' }] };']);
  });

  it('writes the children of an element opening a namespace in its namespace, with an end tag whatever its name', () => {
    const { code } = generate('<svg viewBox="0 0 1 1"><path d="M0" /></svg>');

    expect(code).toEqual(['out.push(\'<svg viewBox="0 0 1 1">{children of svg0}</svg>\');']);
    expect(generateChildren.mock.lastCall![2].namespace).toBe('svg');
  });

  it('writes the static content of a standard <template> as it is, without generating its children', () => {
    generateChildren.mockClear();
    expect(generate('<template id="row"><li class="a">x</li></template>').code).toEqual(['out.push(\'<template id="row"><li class="a">x</li></template>\');']);
    expect(generate('<template id="empty"></template>').code).toEqual(['out.push(\'<template id="empty"></template>\');']);
    expect(generateChildren).not.toHaveBeenCalled();
  });

  it('writes the static content of a standard <template> its structural directives allow in the function writing it', () => {
    const { constants, functions, functionsToProcess } = generate('<template *first><b>x</b></template>');

    expect(constants).toEqual(['const template0$structural = { structuralDirectives: [{ selector: \'first\' }], render: template0$render };']);
    expect(functions).toEqual(['function template0$render(out, context) {\n  out.push(\'<template><b>x</b></template>\');\n}']);
    expect(functionsToProcess!.size).toBe(0);
  });

  it('passes to a component the templates written among its children, by their name and the functions writing them', () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'template', 'template_row_11');
    const { code, constants } = generate('<user-card><template row() title="Row"></template></user-card>', context);

    expect(code).toEqual(['_ssrComponent(out, context, user_card0$element);', 'out.push(\'{children of user_card0}</user-card>\');']);
    expect(constants).toEqual([
      'const template_row_11$attributes = Object.freeze({ \'title\': \'Row\' });',
      'const user_card0$element = {\n  tagName: \'user-card\',\n  templates: [{ name: \'row\', template: template_row_11, attributes: template_row_11$attributes }]\n};'
    ]);
  });

  it('initializes the element ref of the element as undefined before writing it', () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('field');
    expect(generate('<input #field />', context).code).toEqual(['_set(context, 0, 5, undefined);', 'out.push(\'<input>\');']);
  });

  it('writes the start tag of a component through _ssrComponent with the constant describing it, and its light DOM and end tag after it', () => {
    const { code, constants, functions } = generate('<user-card name="x" label="{ on() }">light</user-card>');

    expect(code).toEqual(['_ssrComponent(out, context, user_card0$element);', 'out.push(\'{children of user_card0}</user-card>\');']);
    expect(constants).toEqual([[
      'const user_card0$element = {',
      '  tagName: \'user-card\',',
      '  attributes: [',
      '    { name: \'name\', value: \'x\', setter: _setProperty },',
      '    { name: \'label\', value: user_card0$label, setter: _setExpressionProperty }',
      '  ]',
      '};'
    ].join('\n')]);
    expect(functions).toEqual([expressionFunction('user_card0$label', 'this.on()')]);
  });

  it('writes the start tag of an element setting style properties through _ssrStartTag, one descriptor of the style with their units, in its branches too', () => {
    const { code, constants } = generate('<div style.width.px="{ on() }" @if (mode()) { style.--accent="{ 1 }" }></div>');

    expect(code).toEqual(['_ssrStartTag(out, context, div0$element);', 'out.push(\'</div>\');']);
    expect(constants[0]).toContain([
      '    {',
      '      name: \'style\',',
      '      keys: [\'width\'],',
      '      values: [div0$style_width],',
      '      units: [\'px\'],',
      '      properties: _STYLE_PROPERTIES,',
      '      setter: _setExpressionStyling',
      '    }'
    ].join('\n'));
    expect(constants[0]).toContain([
      '            {',
      '              name: \'style\',',
      '              keys: [\'--accent\'],',
      '              values: [div0$style___accent],',
      '              properties: _STYLE_PROPERTIES,',
      '              setter: _setExpressionStyling',
      '            }'
    ].join('\n'));
  });

  it.each(['class', 'part'])('writes a %s bound to an expression through _ssrTokens, which reads its value as the client does, before the other attributes', name => {
    expect(generate(`<p title="t" ${name}="{ on() }">t</p>`).code).toEqual([`out.push('<p' + _ssrTokens('${name}', this.on()) + ' title="t">{children of p0}</p>');`]);
    expect(generate(`<p ${name}.b="{ on() }" ${name}="{ mode() }"></p>`)).toMatchObject({ code: [`out.push('<p' + _ssrTokens('${name}', this.mode(), ['b'], [this.on()]) + '></p>');`], constants: [], functions: [] });
  });

  it.each(['class', 'part'])('writes a static %s alone as HTML', name => {
    expect(generate(`<p ${name}="a b" title="{ on() }">t</p>`).code).toEqual([`out.push('<p ${name}="a b"' + _ssrAttribute('title', this.on()) + '>{children of p0}</p>');`]);
  });

  it('writes the static class of a component through _ssrComponent, with _setStyling, and a class input of the component as an input', () => {
    const context = new GeneratorContext(cache);
    context.addImportedMetadata({ type: 'component', selector: 'x-input', properties: new Map([['class', { name: 'class' }]]) } as never);
    expect(generate('<my-el class="a"></my-el>').constants[0]).toContain('{ name: \'class\', text: \'a\', statics: [\'a\', true], setter: _setStyling }');
    expect(generate('<x-input class="a"></x-input>', context).constants[0]).toContain('{ name: \'class\', value: \'a\', setter: _setInput }');
  });

  it('writes a static value of an input an attribute writes into the attribute, which the component converts', () => {
    const meter = () => {
      const context = new GeneratorContext(cache);
      context.addImportedMetadata({ type: 'component', selector: 'x-meter', properties: new Map([['size', { name: 'size', attribute: 'data-size' }]]) } as never);
      return context;
    };

    expect(generate('<x-meter size="3"></x-meter>', meter()).constants[0]).toContain('{ name: \'data-size\', value: \'3\', setter: _setAttributeInput }');
    expect(generate('<x-meter size></x-meter>', meter()).constants[0]).toContain('{ name: \'data-size\', value: \'\', setter: _setAttributeInput }');
  });

  it('writes the text an extension replaced a static value with into the attribute writing the input, its setter imported by the template', () => {
    const context = new GeneratorContext(cache);
    context.addImportedMetadata({ type: 'component', selector: 'x-meter', properties: new Map([['size', { name: 'size', attribute: 'data-size' }], ['label', { name: 'text' }]]) } as never);
    const [element] = parseTemplate('<x-meter size="3" label="a"></x-meter>') as [ElementNode];
    const call = createRuntimeCall({ module: '@acme/size', name: '_size' }, ['3'], element.span);
    const { constants, functions } = generate({ ...element, attributes: element.attributes.map(attribute => ({ ...attribute, value: { ...call, replacesText: true as const } })) }, context);

    expect(constants[0]).toContain('{ name: \'data-size\', value: x_meter0$data_size, setter: _setExpressionAttributeInput }');
    expect(constants[0]).toContain('{ name: \'text\', value: x_meter0$text, setter: _setExpressionInput }');
    expect(functions.join('\n')).toContain('return _size(3);');
    expect(getRuntimeHelperLines(context)).toEqual(['import { _setExpressionAttributeInput } from \'@xaendar/core\';', 'import { _size } from \'@acme/size\';']);
  });

  it('writes an attribute written with attr. through the setters of the attributes, never the input of its name, and as HTML on a native element', () => {
    const context = new GeneratorContext(cache);
    context.addImportedMetadata({ type: 'component', selector: 'x-input', properties: new Map([['title', { name: 'title' }]]) } as never);
    const { constants, functions } = generate('<x-input title="t" attr.title="Close" attr.lang="{ on() }"></x-input>', context);

    expect(constants[0]).toContain([
      '    { name: \'title\', value: \'t\', setter: _setInput },',
      '    { name: \'title\', value: \'Close\', setter: _setAttribute },',
      '    { name: \'lang\', value: x_input0$attr_lang, setter: _setExpressionAttribute }'
    ].join('\n'));
    expect(functions).toEqual([expressionFunction('x_input0$attr_lang', 'this.on()')]);
    expect(generate('<p attr.title="a" attr.lang="{ on() }">t</p>').code).toEqual(['out.push(\'<p title="a"\' + _ssrAttribute(\'lang\', this.on()) + \'>{children of p0}</p>\');']);
  });

  it('writes the name of an attribute bound to an expression as it is, which the lexer validates', () => {
    expect(generate('<p data-on:x="{ on() }">t</p>').code).toEqual(['out.push(\'<p\' + _ssrAttribute(\'data-on:x\', this.on()) + \'>{children of p0}</p>\');']);
    expect(() => generate('<p a\\b="{ on() }">t</p>')).toThrow('\'\\\' cannot be part of an attribute name');
  });

  it('sets the input a two-way binding binds from the signal, writing nothing of its listener, and throws for one binding no input', () => {
    const withInput = () => {
      const context = new GeneratorContext(cache);
      context.addImportedMetadata({ type: 'component', selector: 'x-input', properties: new Map([['value', { name: 'value' }]]) } as never);
      return context;
    };
    const { constants, functions } = generate('<x-input [(value)]="text"></x-input>', withInput());

    expect(constants[0]).toContain('{ name: \'value\', value: x_input0$value, setter: _setExpressionInput }');
    expect(constants[0]).not.toContain('valueChange');
    expect(functions).toEqual([expressionFunction('x_input0$value', 'this.text()')]);
    expect(() => generate('<x-input [(other)]="text"></x-input>', withInput())).toThrow('[(other)] binds a model of a component or of a directive: x-input has no input "other"');
    expect(() => generate('<input @if (on()) { [(value)]="text" } />')).toThrow('[(value)] binds a model of a component or of a directive: a native element has no input "value"');
  });

  it('writes a customized built-in element through _ssrComponent, with its is, its void tag left without end tag', () => {
    const { code, constants } = generate('<input is="masked-input" mask="99" />');

    expect(code).toEqual(['_ssrComponent(out, context, input0$element);']);
    expect(constants).toEqual([[
      'const input0$element = {',
      '  tagName: \'input\',',
      '  is: \'masked-input\',',
      '  attributes: [{ name: \'mask\', value: \'99\', setter: _setProperty }]',
      '};'
    ].join('\n')]);
  });

  it('writes a customized built-in element of another library like a native element, with its is first', () => {
    const foreign = () => {
      const context = new GeneratorContext(cache);
      context.addCustomElementPatterns('sl-*');
      return context;
    };

    expect(generate('<button is="sl-copy" type="button"></button>', foreign()).code).toEqual(['out.push(\'<button is="sl-copy" type="button"></button>\');']);
    expect(generate('<button is="sl-copy" style.top="{ on() }"></button>', foreign()).constants.at(-1)).toContain('tagName: \'button\',\n  is: \'sl-copy\',');
  });

  it('writes a custom element of another library through _ssrForeignElement, which may render its content, telling it the children the template gives it', () => {
    const foreign = () => {
      const context = new GeneratorContext(cache);
      context.addCustomElementPatterns('sl-*');
      return context;
    };

    const empty = generate('<sl-button variant="primary"></sl-button>', foreign());
    expect(empty.code).toEqual(['_ssrForeignElement(out, context, sl_button0$element);', 'out.push(\'</sl-button>\');']);
    expect(empty.constants).toEqual(['const sl_button0$element = { tagName: \'sl-button\', attributes: [{ name: \'variant\', value: \'primary\', setter: _setProperty }] };']);

    const filled = generate('<sl-button>Go</sl-button>', foreign());
    expect(filled.code).toEqual(['_ssrForeignElement(out, context, sl_button0$element);', 'out.push(\'{children of sl_button0}</sl-button>\');']);
    expect(filled.constants.at(-1)).toContain('children: true');
  });

  it.each(['class', 'part'])('writes the %s of an element toggling tokens as a text computed in place after its static ones', name => {
    expect(generate(`<p ${name}=" a  b a " ${name}.is-on="{ on() }" ${name}.c="{ other }"></p>`)).toMatchObject({
      code: [`out.push('<p ${name}="a b' + ((this.on()) ? ' is-on' : '') + ((this.other) ? ' c' : '') + '"></p>');`],
      constants: [],
      functions: []
    });
    expect(generate(`<p ${name}.c="{ on() }"></p>`).code).toEqual([`out.push('<p' + ((this.on()) ? ' ${name}="c"' : '') + '></p>');`]);
    expect(generate(`<p ${name}="" ${name}.c="{ on() }"></p>`).code).toEqual([`out.push('<p' + ((this.on()) ? ' ${name}="c"' : '') + '></p>');`]);
  });

  it('writes through _ssrTokens the tokens the attribute depends on together: a static one toggled too, several toggled alone', () => {
    expect(generate('<p class="a b" class.a="{ on() }"></p>').code).toEqual(['out.push(\'<p\' + _ssrTokens(\'class\', \'a b\', [\'a\'], [this.on()]) + \'></p>\');']);
    expect(generate('<p class.a="{ on() }" class.b="{ mode() }"></p>').code).toEqual(['out.push(\'<p\' + _ssrTokens(\'class\', undefined, [\'a\', \'b\'], [this.on(), this.mode()]) + \'></p>\');']);
  });

  it('writes the class and the part of an element one of them is bound on, and none without tokens', () => {
    expect(generate('<p id="i" part="x" class.a="{ on() }"></p>').code).toEqual(['out.push(\'<p\' + ((this.on()) ? \' class="a"\' : \'\') + \' part="x" id="i"></p>\');']);
    expect(generate('<p class="" part.x="{ on() }"></p>').code).toEqual(['out.push(\'<p\' + ((this.on()) ? \' part="x"\' : \'\') + \'></p>\');']);
  });

  it('describes the conditional bindings writing attributes or classes, nested ones included, leaving out the ones writing nothing', () => {
    const { code, constants, functions } = generate([
      '<div',
      '  @if (on()) { title="x" @if (inner) { id="y" } } @else if (other) { class.on="{ 1 }" } @else { title="z" }',
      '  @switch (mode()) { @case (\'a\') @case (\'b\') { lang="x" } @default { lang="y" } }',
      '  @if (events) { (click)="f()" }',
      '></div>'
    ].join(' '));

    expect(code).toEqual(['_ssrStartTag(out, context, div0$element);', 'out.push(\'</div>\');']);
    expect(constants).toEqual([[
      'const div0$element = {',
      '  tagName: \'div\',',
      '  conditionalBindings: [',
      '    {',
      '      branches: [',
      '        {',
      '          condition: div0$if,',
      '          attributes: [{ name: \'title\', value: \'x\', setter: _setProperty }],',
      '          conditionalBindings: [',
      '            {',
      '              branches: [{ condition: div0$if1, attributes: [{ name: \'id\', value: \'y\', setter: _setProperty }] }]',
      '            }',
      '          ]',
      '        },',
      '        {',
      '          condition: div0$if2,',
      '          attributes: [{ name: \'class\', keys: [\'on\'], values: [div0$class_on], setter: _setExpressionStyling }]',
      '        },',
      '        { attributes: [{ name: \'title\', value: \'z\', setter: _setProperty }] }',
      '      ]',
      '    },',
      '    {',
      '      expression: div0$switch,',
      '      branches: [',
      '        { condition: [\'a\', \'b\'], attributes: [{ name: \'lang\', value: \'x\', setter: _setProperty }] },',
      '        { condition: null, attributes: [{ name: \'lang\', value: \'y\', setter: _setProperty }] }',
      '      ]',
      '    }',
      '  ]',
      '};'
    ].join('\n')]);
    expect(functions).toEqual([
      expressionFunction('div0$if', 'this.on()'),
      expressionFunction('div0$if1', 'this.inner'),
      expressionFunction('div0$if2', 'this.other'),
      expressionFunction('div0$class_on', '1'),
      expressionFunction('div0$switch', 'this.mode()')
    ]);
  });

  it('reads the values of a @case of the bindings of a tag written with names from a function of the module, as the client does', () => {
    const context = new GeneratorContext(cache);
    context.addImportedIdentifier('Status', '__import_Status');
    const { constants, functions } = generate('<p @switch (kind) { @case (Status.B) { title="B" } @case (2) { title="2" } }></p>', context);

    expect(constants[0]).toContain('condition: p0$case');
    expect(constants[0]).toContain('condition: [2]');
    expect(functions).toContain(expressionFunction('p0$case', '[__import_Status.B]'));
  });

  it('marks an element listening to submit, in the branch of a conditional binding listening to it too', () => {
    expect(generate('<form (submit)="f()"></form>').code).toEqual(['out.push(\'<form data-xd-submit=""></form>\');']);

    const { constants } = generate('<form @if (on()) { (submit)="f()" }></form>');

    expect(constants).toEqual([[
      'const form0$element = {',
      '  tagName: \'form\',',
      '  conditionalBindings: [',
      '    {',
      '      branches: [{ condition: form0$if, attributes: [{ name: \'data-xd-submit\', value: \'\', setter: _setProperty }] }]',
      '    }',
      '  ]',
      '};'
    ].join('\n')]);
  });

  it('compiles an object literal given to a property of a directive, without parentheses', () => {
    expect(generate('<p @@tip(query="{ { tab: on() } }")></p>').functions.join('\n')).toContain('return ({ tab: this.on() });');
  });

  it('writes the start tag of a native element applying custom directives through _ssrStartTag, with their properties and without their events', () => {
    const { code, constants, functions } = generate('<p title="t" @@tip(text="a" level="{ on() }" (shown)="f()") @@mark>x</p>');

    expect(code).toEqual(['_ssrStartTag(out, context, p0$element);', 'out.push(\'{children of p0}</p>\');']);
    expect(constants).toEqual([[
      'const p0$element = {',
      '  tagName: \'p\',',
      '  attributes: [{ name: \'title\', value: \'t\', setter: _setProperty }],',
      '  children: true,',
      '  directives: [',
      '    {',
      '      selector: \'tip\',',
      '      attributes: [',
      '        { name: \'text\', value: \'a\', setter: _setProperty },',
      '        { name: \'level\', value: p0$level, setter: _setExpressionProperty }',
      '      ]',
      '    },',
      '    { selector: \'mark\', order: 1 }',
      '  ]',
      '};'
    ].join('\n')]);
    expect(functions).toEqual([expressionFunction('p0$level', 'this.on()')]);
  });

  it('describes the custom directives of the conditional bindings of a native element, nested ones included', () => {
    const { code, constants } = generate('<p @if (on()) { @@tip @if (inner) { @@mark } }></p>');

    expect(code).toEqual(['_ssrStartTag(out, context, p0$element);', 'out.push(\'</p>\');']);
    expect(constants).toEqual([[
      'const p0$element = {',
      '  tagName: \'p\',',
      '  conditionalBindings: [',
      '    {',
      '      branches: [',
      '        {',
      '          condition: p0$if,',
      '          directives: [{ selector: \'tip\' }],',
      '          conditionalBindings: [{ branches: [{ condition: p0$if1, directives: [{ selector: \'mark\', order: 1 }] }] }]',
      '        }',
      '      ]',
      '    }',
      '  ]',
      '};'
    ].join('\n')]);
  });

  it('describes the custom directives of a component, its own and the ones of its conditional bindings', () => {
    const { code, constants } = generate('<user-card @@tip @if (on()) { @@mark }></user-card>');

    expect(code).toEqual(['_ssrComponent(out, context, user_card0$element);', 'out.push(\'</user-card>\');']);
    expect(constants).toEqual([[
      'const user_card0$element = {',
      '  tagName: \'user-card\',',
      '  conditionalBindings: [{ branches: [{ condition: user_card0$if, directives: [{ selector: \'mark\', order: 1 }] }] }],',
      '  directives: [{ selector: \'tip\' }]',
      '};'
    ].join('\n')]);
  });

  it('tells the runtime the children of an element applying custom directives, directly or in a conditional binding', () => {
    const { constants } = generate('<p @@tip>text</p>');
    const { constants: conditional } = generate('<user-card @if (on()) { @@mark }>text</user-card>');

    expect(constants.at(-1)).toContain('children: true');
    expect(conditional.at(-1)).toContain('children: true');
    expect(generate('<p @@tip></p>').constants.at(-1)).not.toContain('children');
    expect(generate('<user-card>text</user-card>').constants.at(-1)).not.toContain('children');
  });

  it('leaves out the custom directives of a component rendering only in the browser, its own and the ones of its conditional bindings', () => {
    const context = new GeneratorContext(cache);
    vi.spyOn(context, 'getClientComponent').mockReturnValue({ type: 'component', selector: 'user-card', clientOnly: {}, properties: new Map() } as unknown as ReturnType<GeneratorContext['getClientComponent']>);
    const { constants, functions } = generate('<user-card @@tip @if (on()) { @@mark }></user-card>', context);

    expect(constants[0]).toBe('const user_card0$element = { tagName: \'user-card\' };');
    expect(functions).toEqual([]);
  });

  it('writes an element its structural directives allow through _ssrStructural, written by a function of the module and its content by a function of its own', () => {
    const { code, functionsToProcess, constants, functions } = generate('<div *first *second(role="admin" level="{ on() }") class="x">text</div>');

    expect(code).toEqual(['_ssrStructural(out, context, div0$structural);']);
    expect(constants).toEqual([[
      'const div0$structural = {',
      '  structuralDirectives: [',
      '    { selector: \'first\' },',
      '    {',
      '      selector: \'second\',',
      '      attributes: [',
      '        { name: \'role\', value: \'admin\', setter: _setProperty },',
      '        { name: \'level\', value: div0$level, setter: _setExpressionProperty }',
      '      ]',
      '    }',
      '  ],',
      '  render: div0$render',
      '};'
    ].join('\n')]);
    expect(functions).toEqual([
      expressionFunction('div0$level', 'this.on()'),
      [
        'function div0$render(out, context) {',
        '  out.push(\'<div class="x">\');',
        '  div0Children.call(this, out, context);',
        '  out.push(\'</div>\');',
        '}'
      ].join('\n')
    ]);
    const { fn, args } = functionsToProcess!.get('div0Children')!;
    expect(fn.parent).toEqual({ id: 'div0', tag: 'div', end: true });
    expect(fn.context.namespace).toBe('html');
    expect(args).toEqual(['out', 'parentContext']);
  });

  it('tells _ssrStructural an element applying structural directives is the last node of its parent', () => {
    const context = new GeneratorContext(cache);
    generateServerElement(parseTemplate('<input *first />')[0] as ElementNode, { id: 'td0', tag: 'td', end: true }, '0', context, generateChildren, true);

    expect(context.constantDeclarations).toEqual(['const td0__input0$structural = { structuralDirectives: [{ selector: \'first\' }], last: true, render: td0__input0$render };']);
  });

  it('ignores the position of an element applying no structural directive, its children ending where it does', () => {
    generateChildren.mockClear();
    const context = new GeneratorContext(cache);
    const { pieces } = generateServerElement(parseTemplate('<p>t</p>')[0] as ElementNode, { id: 'td0', tag: 'td', end: true }, '0', context, generateChildren, true);

    expect(toStatements(pieces)).toEqual(['out.push(\'<p>{children of td0__p0}</p>\');']);
    expect(context.constantDeclarations).toEqual([]);
    expect(generateChildren).toHaveBeenCalledWith(expect.anything(), { id: 'td0__p0', tag: 'p', end: true }, context);
  });

  it('writes an element without content its structural directives allow, calling no function', () => {
    const { constants, functions, functionsToProcess } = generate('<input *first />');

    expect(constants).toEqual(['const input0$structural = { structuralDirectives: [{ selector: \'first\' }], render: input0$render };']);
    expect(functions).toEqual(['function input0$render(out, context) {\n  out.push(\'<input>\');\n}']);
    expect(functionsToProcess!.size).toBe(0);
  });

  it('describes the conditional bindings applying structural directives, nested ones included, leaving out the ones applying none', () => {
    const { code, constants, functions } = generate('<p @if (on()) { title="x" *first } @else { *second } @if (other) { @if (inner) { *third } } @if (skipped) { lang="y" }></p>');

    expect(code).toEqual(['_ssrStructural(out, context, p0$structural);']);
    expect(constants).toEqual([
      // The element writes the attributes of the conditional bindings writing any, a branch writing none kept in its place
      [
        'const p0$element = {',
        '  tagName: \'p\',',
        '  conditionalBindings: [',
        '    {',
        '      branches: [{ condition: p0$if3, attributes: [{ name: \'title\', value: \'x\', setter: _setProperty }] }, {}]',
        '    },',
        '    {',
        '      branches: [{ condition: p0$if4, attributes: [{ name: \'lang\', value: \'y\', setter: _setProperty }] }]',
        '    }',
        '  ]',
        '};'
      ].join('\n'),
      [
        'const p0$structural = {',
        '  structuralConditionalBindings: [',
        '    {',
        '      branches: [',
        '        { condition: p0$if, structuralDirectives: [{ selector: \'first\' }] },',
        '        { structuralDirectives: [{ selector: \'second\' }] }',
        '      ]',
        '    },',
        '    {',
        '      branches: [',
        '        {',
        '          condition: p0$if1,',
        '          conditionalBindings: [{ branches: [{ condition: p0$if2, structuralDirectives: [{ selector: \'third\' }] }] }]',
        '        }',
        '      ]',
        '    }',
        '  ],',
        '  render: p0$render',
        '};'
      ].join('\n')
    ]);
    expect(functions.at(-1)).toBe('function p0$render(out, context) {\n  _ssrStartTag(out, context, p0$element);\n  out.push(\'</p>\');\n}');
  });
});
