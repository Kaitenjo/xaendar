import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createOnigScanner, createOnigString, loadWASM } from 'vscode-oniguruma';
import { INITIAL, parseRawGrammar, Registry, type IGrammar, type IRawGrammar, type StateStack } from 'vscode-textmate';

/**
 * A minimal HTML grammar standing for the one of VS Code: tags, attributes and comments, the content of `<style>` and
 * `<script>` and the value of a `style` attribute embedding CSS and JavaScript as it does.
 */
const HTML_GRAMMAR = {
  scopeName: 'text.html.basic',
  patterns: [{ include: '#comment' }, { include: '#tag-close' }, { include: '#style' }, { include: '#script' }, { include: '#tag' }],
  repository: {
    comment: { begin: '<!--', end: '-->', name: 'comment.block.html' },
    style: {
      begin: '(<)(style)(>)',
      beginCaptures: { 2: { name: 'entity.name.tag.html' } },
      end: '(</)(style)(>)',
      endCaptures: { 2: { name: 'entity.name.tag.html' } },
      name: 'meta.embedded.block.html',
      patterns: [{ begin: '(?<=>)', end: '(?=</style>)', name: 'source.css', patterns: [{ include: 'source.css' }] }]
    },
    script: {
      begin: '(<)(script)(>)',
      beginCaptures: { 2: { name: 'entity.name.tag.html' } },
      end: '(</)(script)(>)',
      endCaptures: { 2: { name: 'entity.name.tag.html' } },
      name: 'meta.embedded.block.html',
      patterns: [{ begin: '(?<=>)', end: '(?=</script>)', name: 'source.js', patterns: [{ include: 'source.js' }] }]
    },
    'tag-close': {
      match: '(</)([a-zA-Z][\\w-]*)(>)',
      captures: { 2: { name: 'entity.name.tag.html' } }
    },
    tag: {
      begin: '(<)([a-zA-Z][\\w-]*)',
      beginCaptures: { 2: { name: 'entity.name.tag.html' } },
      end: '/?>',
      name: 'meta.tag.html',
      patterns: [{ include: '#attribute' }]
    },
    attribute: {
      patterns: [{
        begin: '(style)(=)(")',
        beginCaptures: { 1: { name: 'entity.other.attribute-name.html' } },
        end: '"',
        contentName: 'meta.embedded.line.css source.css',
        patterns: [{ include: 'source.css' }]
      }, {
        begin: '([^\\s"\'<>/=]+)',
        beginCaptures: { 1: { name: 'entity.other.attribute-name.html' } },
        end: '(?=\\s*+[^=\\s])',
        patterns: [
          {
            begin: '=',
            beginCaptures: { 0: { name: 'punctuation.separator.key-value.html' } },
            end: '(?<=[^\\s=])(?!\\s*=)|(?=/?>)',
            patterns: [{ begin: '"', end: '"', name: 'string.quoted.double.html' }]
          }
        ]
      }]
    }
  }
};

/**
 * A minimal TypeScript grammar standing for the one of VS Code: its `expression` rule only.
 */
const TYPESCRIPT_GRAMMAR = {
  scopeName: 'source.ts',
  patterns: [{ include: '#expression' }],
  repository: {
    type: {
      patterns: [
        { match: '\\b(?:string|number|boolean)\\b', name: 'support.type.primitive.ts' },
        { match: '[A-Z][\\w$]*', name: 'entity.name.type.ts' }
      ]
    },
    expression: {
      patterns: [
        { match: '\'[^\']*\'', name: 'string.quoted.single.ts' },
        { match: '\\b\\d+\\b', name: 'constant.numeric.decimal.ts' },
        { match: '[A-Za-z_$][\\w$]*(?=\\s*\\()', name: 'entity.name.function.ts' },
        { match: '[A-Za-z_$][\\w$]*', name: 'variable.other.readwrite.ts' }
      ]
    }
  }
};

/**
 * A minimal CSS grammar standing for the one of VS Code: at-rules and blocks of declarations.
 */
const CSS_GRAMMAR = {
  scopeName: 'source.css',
  patterns: [
    { match: '@[a-z-]+', name: 'keyword.control.at-rule.css' },
    { begin: '\\{', end: '\\}', name: 'meta.property-list.css', patterns: [{ match: '[a-z-]+(?=\\s*:)', name: 'support.type.property-name.css' }] },
    { match: '[a-z-]+(?=\\s*:)', name: 'support.type.property-name.css' }
  ]
};

/**
 * A minimal JavaScript grammar standing for the one of VS Code: keywords and blocks.
 */
const JAVASCRIPT_GRAMMAR = {
  scopeName: 'source.js',
  patterns: [
    { match: '\\b(?:function|return)\\b', name: 'keyword.control.js' },
    { begin: '\\{', end: '\\}', name: 'meta.block.js', patterns: [{ match: '\\b(?:function|return)\\b', name: 'keyword.control.js' }] }
  ]
};

let grammar: IGrammar;

beforeAll(async () => {
  const require = createRequire(import.meta.url);
  const wasm = readFileSync(join(require.resolve('vscode-oniguruma'), '..', 'onig.wasm'));
  await loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer);

  const grammars: Record<string, IRawGrammar> = {
    'text.html.basic': parseRawGrammar(JSON.stringify(HTML_GRAMMAR), 'html.json'),
    'source.ts': parseRawGrammar(JSON.stringify(TYPESCRIPT_GRAMMAR), 'typescript.json'),
    'source.css': parseRawGrammar(JSON.stringify(CSS_GRAMMAR), 'css.json'),
    'source.js': parseRawGrammar(JSON.stringify(JAVASCRIPT_GRAMMAR), 'javascript.json'),
    'text.html.derivative': parseRawGrammar(JSON.stringify({ scopeName: 'text.html.derivative', patterns: [{ include: 'text.html.basic' }] }), 'html-derivative.json'),
    'text.html.xaendar': parseRawGrammar(readFileSync(join(import.meta.dirname, 'xaendar-template.tmLanguage.json'), 'utf-8'), 'xaendar-template.tmLanguage.json')
  };
  const registry = new Registry({
    onigLib: Promise.resolve({ createOnigScanner, createOnigString }),
    loadGrammar: async scopeName => grammars[scopeName]
  });

  grammar = (await registry.loadGrammar('text.html.xaendar'))!;
});

/**
 * Tokenizes a template and returns the scopes of the token holding the nth occurrence of a text.
 */
function scopesOf(template: string, text: string, occurrence = 0): string[] {
  let offset = -1;
  for (let i = 0; i <= occurrence; i++) {
    offset = template.indexOf(text, offset + 1);
  }

  let state: StateStack = INITIAL;
  let lineStart = 0;
  for (const line of template.split('\n')) {
    const { tokens, ruleStack } = grammar.tokenizeLine(line, state);
    state = ruleStack;
    const token = tokens.find(({ startIndex, endIndex }) => offset >= lineStart + startIndex && offset < lineStart + endIndex);
    if (token) {
      return token.scopes;
    }

    lineStart += line.length + 1;
  }

  throw new Error(`"${text}" not found`);
}

describe('xaendar-template grammar', () => {
  it('leaves the content of <style> and <script> to their grammars, a template being written holding them', () => {
    const template = '<style>@import url(a.css); body { margin: 0; }</style>\n<p class="x">{ y }</p>\n<script>function f() { return 1; }</script>';

    expect(scopesOf(template, 'margin')).not.toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'margin')).toContain('support.type.property-name.css');
    expect(scopesOf(template, '@import')).not.toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'class')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'class')).not.toContain('meta.import.xaendar');
    expect(scopesOf(template, 'y }')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'return')).not.toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'return')).toContain('keyword.control.js');
  });

  it('colors an interpolation in the value of a style attribute, which embeds CSS', () => {
    const template = '<p style="color: { c }"></p>';

    expect(scopesOf(template, 'color')).toContain('source.css');
    expect(scopesOf(template, 'c }')).toContain('meta.embedded.expression.xaendar');
  });

  it('colors the @import statements, also spanning several lines', () => {
    const template = '@import { Child, Card as C, default as D, * as all } from \'./child\';\n@import {\n  Tooltip\n} from "./directives"\n<p></p>';

    expect(scopesOf(template, '@import')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'Child')).toContain('meta.import.specifier.xaendar');
    expect(scopesOf(template, 'as')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'C,')).toContain('meta.import.specifier.xaendar');
    expect(scopesOf(template, 'default')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '*')).toContain('keyword.operator.wildcard.xaendar');
    expect(scopesOf(template, 'from')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, './child')).toContain('string.quoted.xaendar');
    expect(scopesOf(template, ';')).toContain('punctuation.terminator.statement.xaendar');
    expect(scopesOf(template, 'Tooltip')).toContain('meta.import.specifier.xaendar');
    expect(scopesOf(template, './directives')).toContain('string.quoted.xaendar');
    // The statement ends with its path
    expect(scopesOf(template, 'p>')).toContain('entity.name.tag.html');
  });

  it('colors the tags with a dash as custom elements, in the opening and in the closing tag', () => {
    const template = '<my-child label="a"></my-child><div></div>';

    expect(scopesOf(template, 'my-child')).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'my-child', 1)).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'label')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'div')).toContain('entity.name.tag.html');
    expect(scopesOf(template, 'div')).not.toContain('entity.name.tag.custom.xaendar');
  });

  it('colors the custom elements with the non-ASCII characters of the HTML specification', () => {
    const template = '<my-élément label="a"></my-élément><math-𝔸></math-𝔸>';

    expect(scopesOf(template, 'my-élément')).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'my-élément', 1)).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'label')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'math-𝔸')).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'math-𝔸', 1)).toContain('entity.name.tag.custom.xaendar');
    // Uppercase ASCII letters are not allowed in a custom element name
    expect(scopesOf('<my-Child></my-Child>', 'my-Child')).not.toContain('entity.name.tag.custom.xaendar');
  });

  it('colors the event bindings, their handler and arguments as expressions', () => {
    const template = '<button (click)="save(item, $event)"></button>';

    expect(scopesOf(template, 'click')).toContain('entity.name.function.event.xaendar');
    expect(scopesOf(template, 'save')).toEqual(expect.arrayContaining(['meta.embedded.expression.xaendar', 'entity.name.function.ts']));
    expect(scopesOf(template, 'item')).toContain('variable.other.readwrite.ts');
    expect(scopesOf(template, '$event')).toContain('variable.language.xaendar');
  });

  it('colors the directives and structural directives, with their bindings', () => {
    const template = '<div @@tooltip(text="{ label }" (shown)="log()" disabled) *media(query="q") @@plain></div>';

    expect(scopesOf(template, '@@')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'tooltip')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'text')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'label')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'shown')).toContain('entity.name.function.event.xaendar');
    expect(scopesOf(template, 'disabled')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, '*')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'media')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'q"')).toContain('string.quoted.double.html');
    expect(scopesOf(template, 'plain')).toContain('keyword.control.directive.xaendar');
    // A multiplication is not a structural directive
    expect(scopesOf('{ 2*size(1) }', 'size')).not.toContain('keyword.control.directive.xaendar');
  });

  it('colors an object written in the parameter of a directive as an expression, and the parameters after it', () => {
    const template = '<a @@link(query="{ { tab: null } }" to="x") id="y">{ { total }.total } z</a>';

    expect(scopesOf(template, 'tab')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'null')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'to="')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'to="')).not.toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'id="')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'id="')).not.toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '.total')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'z<')).not.toContain('meta.embedded.expression.xaendar');
  });

  it('colors the keys of an object as such, its shorthands and its values as the names they read', () => {
    const template = '<x-a b="{ { first: one, second, third: { fourth: on ? two : three } } }">{ { fifth: 1 }.fifth }</x-a>\n@let o = {\n  sixth: four\n};';

    for (const key of ['first', 'third', 'fourth', 'fifth', 'sixth']) {
      expect(scopesOf(template, key)).toContain('meta.object-literal.key.ts');
    }

    for (const name of ['one', 'second', 'on ', 'two', 'three', 'four\n']) {
      expect(scopesOf(template, name)).not.toContain('meta.object-literal.key.ts');
      expect(scopesOf(template, name)).toContain('variable.other.readwrite.ts');
    }

    expect(scopesOf(template, 'fifth', 1)).not.toContain('meta.object-literal.key.ts');
  });

  it('leaves alone a * and a @@ in the text and in the value of an attribute, where no directive can be', () => {
    const template = '<p title="*note">*required</p>\n<small>@@home</small>';

    for (const text of ['*note', '*required', 'required', '@@home']) {
      expect(scopesOf(template, text), text).not.toContain('meta.directive.xaendar');
    }
  });

  it('colors a directive wherever a tag can hold it', () => {
    const tags = ['<my-card\n  *drag>', '<svg *drag>', '<svg viewBox="0 0 1 1"\n  *drag />', '<svg><path *drag /></svg>', '<p @if (a > 1) { *drag }>', '<p title="{ a > b }" *drag>'];

    for (const tag of tags) {
      expect(scopesOf(tag, 'drag'), tag).toContain('keyword.control.directive.xaendar');
    }
  });

  it('colors the type arguments of a directive as types, and keeps coloring its bindings', () => {
    const template = '<div @@list<string, Map<Item, number>>(items="{ rows }" (picked)="log()") *each<Item>(of="{ rows }") @@bare<string>></div>';

    expect(scopesOf(template, 'list')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'string,')).toContain('support.type.primitive.ts');
    expect(scopesOf(template, 'Map')).toContain('entity.name.type.ts');
    expect(scopesOf(template, 'Item, number')).toContain('meta.type.parameters.xaendar');
    expect(scopesOf(template, '<string')).toContain('punctuation.definition.typeparameters.begin.xaendar');
    expect(scopesOf(template, 'items')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'rows')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'picked')).toContain('entity.name.function.event.xaendar');
    expect(scopesOf(template, 'each')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'Item>(')).toContain('entity.name.type.ts');
    expect(scopesOf(template, 'bare')).toContain('keyword.control.directive.xaendar');
    expect(scopesOf(template, 'string>>')).toContain('support.type.primitive.ts');
  });

  it('colors the type arguments of a web component as types, and keeps coloring its bindings', () => {
    const template = '<ex-list(string, Map<Item, (value: number) => void>) items="{ rows }" (picked)="log()"></ex-list><ex-bare(Item)/>';

    expect(scopesOf(template, 'ex-list')).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, '(string')).toContain('punctuation.definition.typeparameters.begin.xaendar');
    expect(scopesOf(template, 'string,')).toContain('support.type.primitive.ts');
    expect(scopesOf(template, 'Map')).toContain('entity.name.type.ts');
    expect(scopesOf(template, 'number)')).toContain('meta.type.parameters.xaendar');
    expect(scopesOf(template, ') items')).toContain('punctuation.definition.typeparameters.end.xaendar');
    expect(scopesOf(template, 'items')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'rows')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'picked')).toContain('entity.name.function.event.xaendar');
    expect(scopesOf(template, 'ex-bare')).toContain('entity.name.tag.custom.xaendar');
    expect(scopesOf(template, 'Item)/')).toContain('entity.name.type.ts');
  });

  it.each(['active', 'w-1/2', 'text-[12px]', '[&>p]:mt-4', 'data-[state=open]:flex', 'w-[calc(100%-1rem)]', 'bg-(--accent)/50'])('colors the whole name of the class binding class.%s, and its value as an expression', name => {
    const template = `<p class.${name}="{ on() }" title="x"></p>`;

    for (const text of ['class.', name, name.slice(-1)]) {
      expect(scopesOf(template, text)).toContain('entity.other.attribute-name.html');
    }
    expect(scopesOf(template, 'on()')).toContain('entity.name.function.ts');
    expect(scopesOf(template, 'title')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'title')).toContain('meta.tag.html');
  });

  it('colors the element refs, leaving the # of the values alone, and the declaration of a template with its parameters', () => {
    const template = '<input #field type="text" /><p data-color="#fde68a" href="#top">Issue #42, see fn(1)</p><template row(item: Item, index: number)></template>';

    expect(scopesOf(template, '#field')).toContain('punctuation.definition.element-ref.xaendar');
    expect(scopesOf(template, 'field')).toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, 'type')).toContain('entity.other.attribute-name.html');
    expect(scopesOf(template, 'fde68a')).not.toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, 'top')).not.toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, '42')).not.toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, 'fn')).not.toContain('entity.name.function.xaendar');
    expect(scopesOf(template, 'row')).toContain('entity.name.function.xaendar');
    expect(scopesOf(template, '(item')).toContain('punctuation.definition.parameters.begin.xaendar');
    expect(scopesOf(template, 'item:')).toContain('variable.parameter.xaendar');
    expect(scopesOf(template, ': Item')).toContain('punctuation.separator.type.xaendar');
    expect(scopesOf(template, 'Item,')).toContain('entity.name.type.ts');
    expect(scopesOf(template, ', index')).toContain('punctuation.separator.parameter.xaendar');
    expect(scopesOf(template, 'number')).toContain('support.type.primitive.ts');
    expect(scopesOf(template, ')>')).toContain('punctuation.definition.parameters.end.xaendar');
  });

  it('colors the optional parameters of a template, and the default values as expressions', () => {
    const template = '<template row(item: Item, label = format(item, 2), dense: boolean = false, count?: number, run: Handler = noop)></template>';

    expect(scopesOf(template, 'label')).toContain('variable.parameter.xaendar');
    expect(scopesOf(template, '= format')).toContain('keyword.operator.assignment.xaendar');
    expect(scopesOf(template, 'format')).toContain('meta.parameter.default.xaendar');
    expect(scopesOf(template, ', 2)')).toContain('meta.parameter.default.xaendar');
    expect(scopesOf(template, ', dense')).toContain('punctuation.separator.parameter.xaendar');
    expect(scopesOf(template, 'dense')).toContain('variable.parameter.xaendar');
    expect(scopesOf(template, 'boolean')).toContain('support.type.primitive.ts');
    expect(scopesOf(template, 'false')).toContain('meta.parameter.default.xaendar');
    expect(scopesOf(template, 'count')).toContain('variable.parameter.xaendar');
    expect(scopesOf(template, '?:')).toContain('keyword.operator.optional.xaendar');
    expect(scopesOf(template, 'run')).toContain('variable.parameter.xaendar');
    expect(scopesOf(template, 'Handler')).toContain('entity.name.type.ts');
    expect(scopesOf(template, 'noop')).toContain('meta.parameter.default.xaendar');
    expect(scopesOf(template, ')>')).toContain('punctuation.definition.parameters.end.xaendar');
  });

  it('colors the control flow, with its conditions as expressions', () => {
    const template = [
      '@if (a() && (b)) { x } @else if (c) { y } @else { z }',
      '@for (item of items(); track item.id; i = $index) { {item} }',
      '@switch (kind) { @case (\'a\') { A } @default { D } }'
    ].join('\n');

    ['@if', '@else if', '@else {', '@for', 'of', 'track', '@switch', '@case', '@default'].forEach(keyword => {
      expect(scopesOf(template, keyword)).toContain('keyword.control.xaendar');
    });
    // Parentheses nested in a condition don't end it
    expect(scopesOf(template, 'b')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'items')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '$index')).toContain('variable.language.xaendar');
    expect(scopesOf(template, '{ x')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, '} @else if')).toContain('punctuation.section.block.end.xaendar');
    expect(scopesOf(template, '\'a\'')).toContain('string.quoted.single.ts');
  });

  it('colors @default never; of an exhaustive @switch, in the content and among the bindings of a tag', () => {
    const template = '@switch (kind) { @case (\'a\') { A } @default never; }\n<p @switch (kind) { @case (\'a\') { title="a" } @default never; }></p>';

    for (const occurrence of [0, 1]) {
      expect(scopesOf(template, '@default', occurrence)).toContain('keyword.control.xaendar');
      expect(scopesOf(template, 'never', occurrence)).toContain('support.type.primitive.xaendar');
      expect(scopesOf(template, '; }', occurrence)).toContain('punctuation.terminator.statement.xaendar');
    }
  });

  it('colors a @try and its @catch, with the name of the error as a constant', () => {
    const template = '@try { x } @catch (failure) { { failure } } @try { y } @catch { z }';

    expect(scopesOf(template, '@try { x')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '{ x')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, '@catch (')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'failure)')).toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, '(failure')).toContain('punctuation.section.parens.begin.xaendar');
    expect(scopesOf(template, ') {')).toContain('punctuation.section.parens.end.xaendar');
    expect(scopesOf(template, '@catch { z')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '{ z')).toContain('punctuation.section.block.begin.xaendar');
  });

  it('colors a @defer, with its triggers, and the blocks following it, with the name of the error of @error as a constant', () => {
    const template = '@defer (interaction, when ready(a)) { x } @placeholder { p } @loading { l } @error (failure) { e }';

    const keywords = ['@defer', 'interaction', 'when', '@placeholder', '@loading', '@error'];
    for (let i = 0; i < keywords.length; i++) {
      expect(scopesOf(template, keywords[i])).toContain('keyword.control.xaendar');
    }
    expect(scopesOf(template, 'ready')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '{ l')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, 'failure')).toContain('variable.other.constant.xaendar');
  });

  it('colors an @await, with its resources as expressions, and the blocks following it, with the name of the error of @error as a constant', () => {
    const template = '@await (user, store.posts) { x } @loading { l } @error (failure) { e }';

    for (const keyword of ['@await', '@loading', '@error']) {
      expect(scopesOf(template, keyword)).toContain('keyword.control.xaendar');
    }
    expect(scopesOf(template, 'store')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '{ x')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, '{ l')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, 'failure')).toContain('variable.other.constant.xaendar');
  });

  it('colors a @hydrate, with its triggers and the expression of when', () => {
    const template = '@hydrate (idle, visible, interaction, load, when ready(a)) { x } <b></b>';

    const keywords = ['@hydrate', 'idle', 'visible', 'interaction', 'load', 'when'];
    for (let i = 0; i < keywords.length; i++) {
      expect(scopesOf(template, keywords[i])).toContain('keyword.control.xaendar');
    }
    expect(scopesOf(template, ', visible')).toContain('punctuation.separator.xaendar');
    expect(scopesOf(template, 'ready')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, 'a))')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '{ x')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, '} <b>')).toContain('punctuation.section.block.end.xaendar');
  });

  it('colors the triggers written with arguments, after prefetch too, the durations as numbers and the element refs as expressions', () => {
    const template = '@defer (hover(more), timer(1.5s), idle(500), prefetch visible(more, { rootMargin: m })) { x }';

    const keywords = ['hover', 'timer', 'idle', 'prefetch', 'visible'];
    for (let i = 0; i < keywords.length; i++) {
      expect(scopesOf(template, keywords[i])).toContain('keyword.control.xaendar');
    }
    expect(scopesOf(template, '1.5s')).toContain('constant.numeric.duration.xaendar');
    expect(scopesOf(template, 'more')).toContain('meta.embedded.expression.xaendar');
  });

  it('colors never only in a @hydrate', () => {
    expect(scopesOf('@hydrate (never) { x }', 'never')).toContain('keyword.control.xaendar');
    expect(scopesOf('@defer (never) { x }', 'never')).not.toContain('keyword.control.xaendar');
  });

  it('colors a @defer and a @hydrate without triggers', () => {
    const template = '@defer { x } @hydrate { y }';

    expect(scopesOf(template, '@defer')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '{ x')).toContain('punctuation.section.block.begin.xaendar');
    expect(scopesOf(template, '@hydrate')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '{ y')).toContain('punctuation.section.block.begin.xaendar');
  });

  it('colors the times of a @placeholder and of a @loading', () => {
    const template = '@defer { x } @placeholder (minimum 500ms) { p } @loading (after 100ms, minimum 1s) { l }';

    expect(scopesOf(template, '@placeholder')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'minimum')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'after')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '500ms')).toContain('constant.numeric.duration.xaendar');
    expect(scopesOf(template, '1s')).toContain('constant.numeric.duration.xaendar');
    expect(scopesOf(template, ', minimum')).toContain('punctuation.separator.xaendar');
    expect(scopesOf(template, '{ l')).toContain('punctuation.section.block.begin.xaendar');
  });

  it('colors the render of a template, with its arguments as expressions', () => {
    const template = '<ul>@render row(items()[0], (count), \'a)\')</ul> after';

    expect(scopesOf(template, '@render')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'row')).toContain('entity.name.function.xaendar');
    expect(scopesOf(template, '(items')).toContain('punctuation.definition.arguments.begin.xaendar');
    expect(scopesOf(template, 'items')).toContain('meta.embedded.expression.xaendar');
    // Parentheses nested in the arguments, and in their strings, don't end them
    expect(scopesOf(template, 'count')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '\'a)\'')).toContain('string.quoted.single.ts');
    expect(scopesOf(template, ')</ul>')).toContain('punctuation.definition.arguments.end.xaendar');
    expect(scopesOf(template, 'after')).not.toContain('meta.embedded.expression.xaendar');
  });

  it('colors a @let, with its value as an expression up to its semicolon', () => {
    const template = '<p>@let total = f(\';\', { a: 1; }) + count;</p> after';

    expect(scopesOf(template, '@let')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'total')).toContain('variable.other.constant.xaendar');
    expect(scopesOf(template, '= f')).toContain('keyword.operator.assignment.xaendar');
    // The semicolons in the strings and in the groups of the value don't end it
    expect(scopesOf(template, '\';\'')).toContain('string.quoted.single.ts');
    expect(scopesOf(template, 'count')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, ';</p>')).toContain('punctuation.terminator.statement.xaendar');
    expect(scopesOf(template, 'after')).not.toContain('meta.embedded.expression.xaendar');
  });

  it('colors the conditional bindings declared in a tag', () => {
    const template = '<div @if (open) { class="a" } @else { class="b" }></div>';

    expect(scopesOf(template, '@if')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'open')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '@else')).toContain('keyword.control.xaendar');
    expect(scopesOf(template, '} @else')).toContain('punctuation.section.block.end.xaendar');
  });

  it('colors the interpolations, in the text and in the attribute values, with nested braces', () => {
    const template = '<p title="{ heading }">{ { a: 1 }.a } { $first }</p>';

    expect(scopesOf(template, '{ heading')).toContain('punctuation.section.embedded.begin.xaendar');
    expect(scopesOf(template, 'heading')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '{ {')).toContain('punctuation.section.embedded.begin.xaendar');
    expect(scopesOf(template, '.a')).toContain('meta.embedded.expression.xaendar');
    expect(scopesOf(template, '} {')).toContain('punctuation.section.embedded.end.xaendar');
    expect(scopesOf(template, '$first')).toContain('variable.language.xaendar');
  });

  it('leaves the comments alone', () => {
    const template = '<!-- @if (a) { {b} } -->';

    expect(scopesOf(template, '@if')).not.toContain('keyword.control.xaendar');
    expect(scopesOf(template, 'b')).not.toContain('meta.embedded.expression.xaendar');
  });
});
