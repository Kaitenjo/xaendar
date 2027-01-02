import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../compile/compile';
import { ASTNodeType } from '../../parser/types/node.enum';
import { getTemplateSpan } from '../../parser/utils/template-span/template-span.utils';
import type { ComponentOrDirectiveMetadata } from '../../types/component-or-directive-metadata.type';
import { namesScope, walkTemplate } from './template-walker.utils';
import { createRegistry } from '../../extension/utils/create-registry/create-registry.utils';
import { defineExtension } from '../../extension/utils/define-extension/define-extension.utils';
import { fakeExtension } from '../../testing/fake-extension/fake-extension.constant';

const component = { type: 'component', selector: 'my-child', className: 'Child' } as ComponentOrDirectiveMetadata;
const directive = { type: 'directive', selector: 'tooltip', className: 'Tooltip' } as ComponentOrDirectiveMetadata;

const template = [
  '@import { Child } from \'./child\';',
  'text',
  '<my-child label="{a}" (picked)="f($event, b)" @if (c) { x="1" } @else { y="2" } @switch (d) { @case (1) { z="{e}" } }>',
  '  <span @@tooltip(text="t" (shown)="g()" @if (h) { title="u" }) *media(query="q") @if (i) { @@other }></span>',
  '</my-child>',
  '@if (j) { {k} } @else if (l) { {m} } @else { {n} }',
  '@if (o) { {p} }',
  '@for (item of items; track item.id; i = $index) { {item} @for (q; track $index) { {r} } }',
  '@switch (s) { @case (1) { {t} } @default { {u} } }'
].join('\n');

describe('walkTemplate', () => {
  it('visits every part of the template, with the owner of the bindings and the variables in scope', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate(template), [component, directive], {
      importNode: node => visits.push(`import ${node.path}`),
      element: (node, owner) => visits.push(`element ${node.tagName} ${owner?.className}`),
      attribute: (node, owner) => visits.push(`attribute ${node.name} ${owner?.className}`),
      event: (node, owner) => visits.push(`event ${node.name} ${owner?.className}`),
      directive: (node, owner) => visits.push(`directive ${node.selector} ${owner?.className}`),
      forBlock: node => visits.push(`for ${node.itemAlias}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'import ./child',
      'element my-child Child',
      'attribute label Child',
      'expression a []',
      'event picked Child',
      'expression $event [$event]',
      'expression b [$event]',
      'expression c []',
      'attribute x Child',
      'attribute y Child',
      'expression d []',
      'expression 1 []',
      'attribute z Child',
      'expression e []',
      'element span undefined',
      'expression i []',
      'directive other undefined',
      'directive tooltip Tooltip',
      'attribute text Tooltip',
      'event shown Tooltip',
      'expression h []',
      'attribute title Tooltip',
      'directive media undefined',
      'attribute query undefined',
      'expression j []',
      'expression k []',
      'expression l []',
      'expression m []',
      'expression n []',
      'expression o []',
      'expression p []',
      'for item',
      'expression items []',
      'expression item.id [item,$index,$first,$last,$even,$odd,$count,i]',
      'expression item [item,$index,$first,$last,$even,$odd,$count,i]',
      'for undefined',
      'expression q [item,$index,$first,$last,$even,$odd,$count,i]',
      'expression $index [item,$index,$first,$last,$even,$odd,$count,i]',
      'expression r [item,$index,$first,$last,$even,$odd,$count,i]',
      'expression s []',
      'expression 1 []',
      'expression t []',
      'expression u []'
    ]);
  });

  it('visits the texts and the interpolations, and each element again after its content', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<p title="{ a }">x<b>{ b }</b></p>'), [], {
      element: ({ tagName }) => visits.push(tagName),
      leaveElement: ({ tagName }) => visits.push(`/${tagName}`),
      text: node => visits.push(node.type === ASTNodeType.Text ? node.value : 'interpolation')
    });

    expect(visits).toEqual(['p', 'x', 'b', 'interpolation', '/b', '/p']);
  });

  it('visits the expression a @render calls, then its arguments', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@render row()(item)'), [], { expression: expression => visits.push(expression.getText()) });

    expect(visits).toEqual(['row()', 'item']);
  });

  it('visits the style properties set on the elements and in their conditional bindings, with their expressions', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<p style.width.px="{a}" @if (b) { style.--x="{c}" }></p>'), [], {
      styleBinding: node => visits.push(`style ${node.property}`),
      expression: expression => visits.push(`expression ${expression.getText()}`)
    });

    expect(visits).toEqual(['style width', 'expression a', 'expression b', 'style --x', 'expression c']);
  });

  it('visits the content of the @empty of a @for with the variables of the enclosing scope', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@for (item of items; track item) { } @empty { { none } }'), [], {
      expression: (expression, variables) => visits.push(`${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits.at(-1)).toBe('none []');
  });

  it('visits the classes toggled on the elements and in their conditional bindings, with their expressions', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<p class.on="{a}" @if (b) { class.big="{c}" } @@tip(text="t")></p>'), [], {
      classBinding: node => visits.push(`class ${node.className}`),
      expression: expression => visits.push(`expression ${expression.getText()}`)
    });

    expect(visits).toEqual(['class on', 'expression a', 'expression b', 'class big', 'expression c']);
  });

  it('visits the parts toggled on the elements and in their conditional bindings, with their expressions', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<p part.on="{a}" @if (b) { part.big="{c}" }></p>'), [], {
      partBinding: node => visits.push(`part ${node.partName}`),
      expression: expression => visits.push(`expression ${expression.getText()}`)
    });

    expect(visits).toEqual(['part on', 'expression a', 'expression b', 'part big', 'expression c']);
  });

  it('visits the expression of when of a @hydrate, then its content, a scope of its own', () => {
    const hydrateTemplate = [
      '<input #field />',
      '@hydrate (idle, when field.checked) { { inContent } <i #inContent></i> }',
      '<p>{ a }</p>'
    ].join('\n');
    const visits = new Array<string>();
    walkTemplate(parseTemplate(hydrateTemplate), [], {
      ref: node => visits.push(`ref ${node.name}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'ref field',
      'expression field.checked [field]',
      'expression inContent [field,inContent]',
      'ref inContent',
      'expression a [field]'
    ]);
  });

  it('visits a @client and its @placeholder, scopes of their own, and a @hydrate', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@client { { a } <i #inContent></i> } @placeholder { { b } <i #inPlaceholder></i> } @hydrate (idle) { }'), [], {
      client: node => visits.push(`client ${node.children.length}`),
      hydrate: node => visits.push(`hydrate ${node.triggers.length}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'client 3',
      'expression a [inContent]',
      'expression b [inPlaceholder]',
      'hydrate 1'
    ]);
  });

  it('visits a @try and its @catch, scopes of their own, the @catch declaring the error under its name', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@try { { a } <i #inContent></i> } @catch (failure) { { failure } } @try { } @catch { { b } }'), [], {
      tryBlock: node => visits.push(`try ${node.catch.name}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    }, true);

    expect(visits).toEqual([
      'try failure',
      'expression a [inContent]',
      'expression failure [failure]',
      'try undefined',
      'expression b []'
    ]);
  });

  it('visits a @defer, the expression of when, its content and the blocks following it, scopes of their own, the @error declaring the error under its name', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@defer (when a) { { b } <i #inContent></i> } @placeholder { { c } } @loading { { d } } @error (failure) { { failure } } @defer (idle) { } @error { { e } }'), [], {
      defer: node => visits.push(`defer ${node.triggers.length}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'defer 1',
      'expression a []',
      'expression b [inContent]',
      'expression c []',
      'expression d []',
      'expression failure [failure]',
      'defer 1',
      'expression e []'
    ]);
  });

  it('visits an @await, its resources, its content and the blocks following it, scopes of their own, the @error declaring the error under its name', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@await (a, b) { { c } <i #inContent></i> } @loading { { d } } @error (failure) { { failure } } @await (e) { } @error { { f } } @await (g) { }'), [], {
      awaitBlock: node => visits.push(`await ${node.resources.length}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    }, true);

    expect(visits).toEqual([
      'await 2',
      'expression a []',
      'expression b []',
      'expression c [inContent]',
      'expression d []',
      'expression failure [failure]',
      'await 1',
      'expression e []',
      'expression f []',
      'await 1',
      'expression g []'
    ]);
  });

  it('walks an @await without callbacks', () => {
    expect(() => walkTemplate(parseTemplate('@await (a) { } @loading { } @error { }'), [], {})).not.toThrow();
  });

  it('visits the element refs and the options of the triggers, the ones following prefetch too', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<b #more></b>@defer (hover(more), interaction, visible({ rootMargin: margin }), timer(1s), prefetch visible(more), prefetch when soon) { }'), [], {
      expression: expression => visits.push(expression.getText())
    });

    expect(visits).toEqual(['more', '{ rootMargin: margin }', 'more', 'soon']);
  });

  it('walks only the @placeholder of a @defer when asked to walk what the server renders', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@defer (when a) { {b} } @placeholder { {c} } @loading { {d} } @error { {e} } @defer (idle) { {f} }'), [], {
      expression: expression => visits.push(expression.getText())
    }, true);

    expect(visits).toEqual(['c']);
  });

  it('walks a @client without a @placeholder, and nothing without callbacks', () => {
    expect(() => walkTemplate(parseTemplate('@client { }'), [], {})).not.toThrow();
  });

  it('walks only what the server renders when asked to', () => {
    const serverTemplate = [
      '<a b="{c}" (x)="d($event)" @@tip(e="{f}") *media(g="{h}")>{i}</a>',
      '@hydrate (idle, when j) { {k} }',
      '@client { {l} } @placeholder { {m} }',
      '@client { {n} }'
    ].join('\n');
    const visits = new Array<string>();
    walkTemplate(parseTemplate(serverTemplate), [], {
      event: node => visits.push(`event ${node.name}`),
      directive: node => visits.push(`directive ${node.selector}`),
      expression: expression => visits.push(expression.getText())
    }, true);

    expect(visits).toEqual(['c', 'directive media', 'h', 'i', 'k', 'm']);
  });

  it('visits nothing without callbacks', () => {
    expect(() => walkTemplate(parseTemplate(template), [], {})).not.toThrow();
  });

  it('visits the keys of the handler of an event and the arguments of its calls before the last', () => {
    const visits = new Array<string>();
    const ast = parseTemplate('<a (x)="b(c, $event).d[e]!.f(g)" (y)="delete[h]()" (z)="i.j()" />');
    walkTemplate(ast, [], { expression: (expression, variables) => visits.push(`${expression.getText()} [${[...variables].join(',')}]`) });

    expect(visits).toEqual(['e [$event]', 'c [$event]', '$event [$event]', 'g [$event]', 'h [$event]']);
    expect(() => walkTemplate(ast, [], {})).not.toThrow();
  });

  it('visits what a @render calls when it is no name', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@render row(a); @render slots[b](c);'), [], { expression: expression => visits.push(expression.getText()) });

    expect(visits).toEqual(['a', 'slots[b]', 'c']);
  });

  it('visits the element refs, visible in the whole of their scope, a block or the content of an element a structural directive is applied to opening one', () => {
    const refsTemplate = [
      '<button (click)="pick(field)">{ field }</button><label><input #field /></label>',
      '@if (a) { { inBranch } <i #inBranch></i> }',
      '@for (item of items; track item) { { inRow } <i #inRow></i> }',
      '@switch (b) { @case (1) { { inCase } <i #inCase></i> } }',
      '<div *visible>{ inContent } <i #inContent></i></div>',
      '{ c }'
    ].join('\n');
    const visits = new Array<string>();
    walkTemplate(parseTemplate(refsTemplate), [], {
      ref: node => visits.push(`ref ${node.name}`),
      event: (node, _owner, variables) => visits.push(`event ${node.name} [${[...variables].join(',')}]`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'event click [field]',
      'expression field [field,$event]',
      'expression field [field]',
      'ref field',
      'expression a [field]',
      'expression inBranch [field,inBranch]',
      'ref inBranch',
      'expression items [field]',
      'expression item [field,item,$index,$first,$last,$even,$odd,$count]',
      'expression inRow [field,item,$index,$first,$last,$even,$odd,$count,inRow]',
      'ref inRow',
      'expression b [field]',
      'expression 1 [field]',
      'expression inCase [field,inCase]',
      'ref inCase',
      'expression inContent [field,inContent]',
      'ref inContent',
      'expression c [field]'
    ]);
  });

  it('visits the templates, visible in the whole of their scope, the default values and the content as a scope declaring their parameters, and the @render with their arguments', () => {
    const templatesTemplate = [
      '@render row(field)',
      '<label><input #field /></label>',
      '<template row(item: Item, label = item.name)>{ item } <i #inRow></i> @render row(inRow)</template>'
    ].join('\n');
    const visits = new Array<string>();
    walkTemplate(parseTemplate(templatesTemplate), [], {
      ref: node => visits.push(`ref ${node.name}`),
      template: node => visits.push(`template ${node.declaration.name}`),
      render: node => visits.push(`render ${node.callee}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'render row',
      'expression field [field,row]',
      'ref field',
      'template row',
      'expression item.name [field,row,item,label]',
      'expression item [field,row,item,label,inRow]',
      'ref inRow',
      'render row',
      'expression inRow [field,row,item,label,inRow]'
    ]);
  });

  it('visits the @let, visible in the whole of their scope, and their value', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('<p>{ total }</p><div>@let total = a + 1;</div>@if (b) { @let inBranch = total; }'), [], {
      let: node => visits.push(`let ${node.name}`),
      expression: (expression, variables) => visits.push(`expression ${expression.getText()} [${[...variables].join(',')}]`)
    });

    expect(visits).toEqual([
      'expression total [total]',
      'let total',
      'expression a + 1 [total]',
      'expression b [total]',
      'let inBranch',
      'expression total [total,inBranch]'
    ]);
  });

  it('visits the @case and the @default of a @switch before their content, the values of a @case as expressions', () => {
    const visits = new Array<string>();
    walkTemplate(parseTemplate('@switch (mode) { @case (1, limit) { {a} } @default { {b} } }'), [], {
      switchCase: node => visits.push(`case ${node.condition?.join(',') ?? 'default'}`),
      expression: expression => visits.push(`expression ${expression.getText()}`)
    });

    expect(visits).toEqual(['expression mode', 'case 1,limit', 'expression 1', 'expression limit', 'expression a', 'case default', 'expression b']);
  });

  it('visits the values of a @case with the variables in scope, at their place in the template', () => {
    const source = '@for (item of items; track item) { @switch (mode) { @case (item.kind) { } } }';
    const visits = new Array<string>();
    walkTemplate(parseTemplate(source), [], {
      expression: (expression, variables) => {
        if (expression.getText() === 'item.kind') {
          visits.push(`${[...variables].includes('item')} ${getTemplateSpan(expression)!.start}`);
        }
      }
    });

    expect(visits).toEqual([`true ${source.indexOf('item.kind')}`]);
  });

  it('parses no value of a @case without a visitor of the expressions', () => {
    const cases = new Array<string>();
    walkTemplate(parseTemplate('@switch (mode) { @case (1) { } }'), [], { switchCase: node => cases.push(node.condition!.join()) });

    expect(cases).toEqual(['1']);
  });
});

describe('walkTemplate the nodes of an extension hold', () => {
  const noop = () => [];
  /**
   * An extension whose block opens a scope with an expression of its own, which reads the variable the scope declares.
   */
  const scoped = defineExtension({
    name: 'scoped',
    apiVersion: 1,
    lexer: { blocks: [{ keyword: 'scoped' }] },
    typeCheck: { scoped: noop },
    clientGenerator: { scoped: async () => undefined },
    walk: { scoped: node => ({ expressions: [], scopes: [{ nodes: node.children, variables: [{ name: 'own', role: 'the value of the @scoped' }], expressions: node.parameters.map(({ expression, span }) => ({ expression, span })) }] }) }
  });
  const registry = createRegistry([fakeExtension, scoped]);

  it('invokes the callback of the node, and the expression callbacks for what it evaluates, then walks its scopes with the variables it declares', () => {
    const nodes = new Array<string>();
    const expressions = new Array<[string, string[]]>();
    walkTemplate(parseTemplate('@shout (a()) { {loud} } @other { {b} } @bang 1;', registry), [], {
      extensionNode: node => nodes.push(node.kind),
      expression: (expression, variables) => expressions.push([getTemplateSpan(expression) ? `${getTemplateSpan(expression)!.start}` : '', [...variables]])
    }, false, registry);

    expect(nodes).toEqual(['shout', 'bang']);
    // The text, then the interpolation of the content, which reads loud, and the one of the branch, which does not
    expect(expressions.map(([, variables]) => variables)).toEqual([[], ['loud'], []]);
  });

  it('gives the expressions of a scope the variables it declares', () => {
    const seen = new Array<string[]>();
    walkTemplate(parseTemplate('@scoped (own) { }', registry), [], { expression: (_expression, variables) => seen.push([...variables]) }, false, registry);

    expect(seen).toEqual([['own']]);
  });

  it('reads a node as the generic parser writes it without a registry, and walks nothing the callbacks do not ask for', () => {
    const expressions = new Array<number>();
    walkTemplate(parseTemplate('@shout (a) { {b} }', registry), [], { expression: (_expression, variables) => expressions.push(variables.size) });
    walkTemplate(parseTemplate('@shout (a) { }', registry), [], {}, false, registry);

    expect(expressions).toEqual([0, 0]);
  });
});

describe('namesScope', () => {
  it('tells whether an element of the template names a scope, at any depth', () => {
    expect(namesScope(parseTemplate('<p><legacy:old-child></legacy:old-child></p>'))).toBe(true);
    expect(namesScope(parseTemplate('<p><old-child></old-child></p>'))).toBe(false);
  });
});
