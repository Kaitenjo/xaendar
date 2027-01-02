import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../../internals/src/testing/time-growth.testing';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { checkWith } from '../../../testing/utils/check-with/check-with.utils';
import { ComponentMetadata } from '../../../types/component-metadata.type';
import { DirectiveMetadata } from '../../../types/directive-metadata.type';
import { ComponentPropertyMetadata } from '../../models/component-property-metadata/component-property-metadata.model';
import { TypeCheckContext } from '../../models/context/context';
import type { Line } from '../../types/line.type';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { typeCheckElement } from './type-check-element.state';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as ElementNode;
const processNode: ProcessNode = () => [{ text: 'child;' }];

const metadata = (properties: Record<string, ComponentPropertyMetadata>, events: Record<string, string> = {}) => ({
  type: 'component',
  className: 'MyEl',
  selector: 'my-el',
  modulePath: '/src/my-el.ts',
  properties: new Map(Object.entries(properties)),
  events: new Map(Object.entries(events).map(([name, type]) => [name, { type }]))
}) as unknown as ComponentMetadata;

const directiveMetadata = (properties: Record<string, ComponentPropertyMetadata>, events: Record<string, string> = {}) => ({
  type: 'directive',
  className: 'MyDirective',
  selector: 'myDirective',
  modulePath: '/src/my.directive.ts',
  properties: new Map(Object.entries(properties)),
  events: new Map(Object.entries(events).map(([name, type]) => [name, { type }]))
}) as unknown as DirectiveMetadata;

const runChecking = (strictEvents: boolean, template: string, ...imports: Array<ComponentMetadata | DirectiveMetadata>): Line[] => {
  const context = new TypeCheckContext();
  context.strictEvents = strictEvents;
  context.addImport(...imports);

  return typeCheckElement(parse(template), processNode, context);
};

/**
 * Tells whether a line checks the element a directive is applied to: every directive has one, left out but in the specs
 * checking it.
 */
const checksElement = ({ text }: Line) => text.trim().startsWith('(null! as ') && text.includes('extends { element: infer Type }');

// The checks of the names of the native events are left out, but in the specs checking them (`runStrict`)
const run = (template: string, ...imports: Array<ComponentMetadata | DirectiveMetadata>): Line[] => runChecking(false, template, ...imports).filter(written => !checksElement(written));
const runStrict = (template: string, ...imports: Array<ComponentMetadata | DirectiveMetadata>): Line[] => runChecking(true, template, ...imports).filter(written => !checksElement(written));

const text = (lines: Line[]) => lines.map(l => l.text);

describe('typeCheckElement', () => {
  describe('native elements', () => {
    it('ignores literal attributes and processes children', () => {
      expect(text(run('<div class="a"><span></span></div>'))).toEqual(['child;']);
    });

    it('type-checks expression attributes and event handlers, declaring $event with the type of the native event in the block of the handler', () => {
      const template = '<div title="{heading}" (click)="f($event, b)"></div>';
      const lines = run(template);

      expect(text(lines)).toEqual([
        'root.heading;',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  root.f($event, root.b);',
        '}'
      ]);
      expect(lines[0].mappings![0]).toBeDefined();
      expect(lines[3].mappings![0]).toEqual({ columnStart: 2, columnEnd: 25, original: { start: template.indexOf('(click)'), end: template.indexOf('></div>') } });
      // The declaration of $event is mapped too
      expect(lines[2].mappings![0]).toEqual({ columnStart: 2, columnEnd: 108, original: { start: template.indexOf('(click)'), end: template.indexOf('></div>') } });
      expect([lines[1], lines[4]].every(l => !l.mappings)).toBe(true);
    });

    it('type-checks the expressions toggling classes, of any type, on the element and in its conditional bindings', () => {
      const template = '<div class.on="{active()}" @if (cond()) { class.big="{items.length}" }></div>';
      const lines = run(template);

      expect(text(lines)).toEqual([
        'root.active();',
        'if (root.cond()) {',
        '  root.items.length;',
        '}'
      ]);
      expect(lines[0].mappings![0]).toBeDefined();
    });

    it('type-checks the values of the style properties, numbers with a unit, strings or numbers without, null or undefined, on the element and in its conditional bindings', () => {
      expect(text(run('<div style.width.px="{width()}" @if (cond()) { style.color="{color}" }></div>'))).toEqual([
        '(root.width()) satisfies number | null | undefined;',
        'if (root.cond()) {',
        '  (root.color) satisfies string | number | null | undefined;',
        '}'
      ]);
      expect(text(run('<my-el style.width="{width()}"></my-el>', metadata({})))).toEqual(['(root.width()) satisfies string | number | null | undefined;']);
    });

    it('declares $event in a separate block for each event, so that every handler gets its own', () => {
      expect(text(run('<div (click)="f($event)" (input)="g($event)"></div>'))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  root.f($event);',
        '}',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'input\': infer Event } ? Event : globalThis.Event);',
        '  root.g($event);',
        '}'
      ]);
    });

    it('declares $event for a handler reading it itself, as the generated code does', () => {
      expect(text(run('<div (click)="$event.preventDefault()" (input)="handlers[$event.type]($event)"></div>'))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  $event.preventDefault();',
        '}',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'input\': infer Event } ? Event : globalThis.Event);',
        '  root.handlers[$event.type]($event);',
        '}'
      ]);
    });

    it('emits the call to a handler not passed $event without a block declaring it', () => {
      const template = '<div (click)="f($eventName, obj.$event, \'$event\')"></div>';
      const lines = run(template);

      expect(text(lines)).toEqual(['root.f(root.$eventName, root.obj.$event, \'$event\');']);
      expect(lines[0].mappings![0]).toEqual({ columnStart: 0, columnEnd: 51, original: { start: template.indexOf('(click)'), end: template.indexOf('></div>') } });
    });

    it.each([
      ['a property of it', 'f($event.target)', 'root.f($event.target);'],
      ['a call reading it', 'f(format($event.timeStamp, n()))', 'root.f(root.format($event.timeStamp, root.n()));']
    ])('declares $event when an argument reads %s', (_description, handler, call) => {
      expect(text(run(`<div (click)="${handler}"></div>`))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        `  ${call}`,
        '}'
      ]);
    });

    it.each(['$', '$e', '$ev', '$even'])('declares $event while its beginning %s is being written, so that it is proposed', beginning => {
      expect(text(run(`<div (click)="f(${beginning})"></div>`))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        `  const ${beginning} = root.${beginning};`,
        `  root.f(${beginning});`,
        '}'
      ]);
    });

    it('reads a beginning of $event as the member of the component it may name, mapped onto the argument', () => {
      const template = '<div (click)="f($e, 1)"></div>';
      const lines = run(template);

      expect(lines[2].text).toBe('  const $e = root.$e;');
      expect(lines[2].mappings).toEqual([{ columnStart: 13, columnEnd: 20, original: { start: template.indexOf('$e'), end: template.indexOf('$e') + 2 } }]);
    });

    it('reads a beginning of $event naming a variable or an import of the template as written, declaring no constant', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('$', 'variable');

      expect(text(typeCheckElement(parse('<div (click)="f($)"></div>'), processNode, context))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  root.f($);',
        '}'
      ]);
    });

    it('declares a beginning of $event passed twice once', () => {
      expect(text(run('<div (click)="f($ev, $ev)"></div>'))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  const $ev = root.$ev;',
        '  root.f($ev, $ev);',
        '}'
      ]);
    });

    it('does not declare $event for a name that merely starts like it', () => {
      expect(text(run('<div (click)="f($eventual)"></div>'))).toEqual(['root.f(root.$eventual);']);
      expect(text(run('<div (click)="f(event)"></div>'))).toEqual(['root.f(event);']);
    });

    it('calls a handler on a variable of the template as written, as the generated code does, and any other one on the component', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<div (click)="item.set(1)" (input)="items.clear()"></div>'), processNode, context))).toEqual(['item.set(1);', 'root.items.clear();']);
    });

    it('calls a handler on a variable or on $event asserted non-null as written, as the generated code does', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<div (click)="item!.set(1)" (input)="$event!.preventDefault()"></div>'), processNode, context))).toEqual([
        'item!.set(1);',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'input\': infer Event } ? Event : globalThis.Event);',
        '  $event!.preventDefault();',
        '}'
      ]);
    });

    it('calls a handler that does not start with a name as it is written, as the generated code does, never on the component', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<div (click)="!save()" (input)="!item.select()" (focus)="-count()" (blur)="\'a\'.at(0)" (keyup)="!alert(1)"></div>'), processNode, context))).toEqual([
        '!root.save();',
        '!item.select();',
        '-root.count();',
        '\'a\'.at(0);',
        '!alert(1);'
      ]);
    });

    it('reads the head of a handler without the comments around it: a variable stays one, a member is read on the component', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<div (click)="item/*row*/.select()" (input)="/*row*/item.select()" (focus)="save/*now*/()" (blur)="/*now*/alert/*it*/(1)" (keyup)="$event/*key*/.preventDefault()"></div>'), processNode, context))).toEqual([
        'item/*row*/.select();',
        'item.select();',
        'root.save();',
        'root.alert(1);',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'keyup\': infer Event } ? Event : globalThis.Event);',
        '  $event/*key*/.preventDefault();',
        '}'
      ]);
    });

    it('reads the tag of a tagged template as the head of a handler: a global is read on the component, a variable stays one', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<div (click)="alert`a`.at(0)" (input)="item`a`.at(0)" (focus)="format`a`.at(0)"></div>'), processNode, context))).toEqual([
        'root.alert`a`.at(0);',
        'item`a`.at(0);',
        'root.format`a`.at(0);'
      ]);
    });

    it('type-checks conditional bindings as nested if blocks', () => {
      const lines = run('<div @if (cond()) { title="{heading}" (click)="f($event)" @if (inner) { id="{b}" } }></div>');

      expect(text(lines)).toEqual([
        'if (root.cond()) {',
        '  root.heading;',
        '  {',
        '    let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '    root.f($event);',
        '  }',
        '  if (root.inner) {',
        '    root.b;',
        '  }',
        '}'
      ]);
      expect(lines[0].mappings![0]).toBeDefined();
    });

    it('reads the signals the conditions of an @if chain call through constants in the whole chain, which narrows them as in an @if block', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addSignalClassField('user');
      context.addSignalClassField('count');
      const template = '<a @if (user()) { title="{ user().name }" (click)="f(user())" @if (count()) { id="{ count() + user().id }" } } @else if (count() > 1) { lang="{ count() }" } @else { dir="{ user() }" }></a>';

      expect(text(typeCheckElement(parse(template), processNode, context))).toEqual([
        'const __if3_user = root.user();',
        'const __if3_count = root.count();',
        'if ((root.user(), __if3_user)) {',
        '  (root.user(), __if3_user.name);',
        '  root.f((root.user(), __if3_user));',
        '  if ((root.count(), __if3_count)) {',
        '    (root.count(), __if3_count) + (root.user(), __if3_user.id);',
        '  }',
        '}',
        'else if ((root.count(), __if3_count) > 1) {',
        '  (root.count(), __if3_count);',
        '}',
        'else {',
        '  (root.user(), __if3_user);',
        '}'
      ]);
    });

    it('narrows the signals of an @if chain in the bindings of a component and of a directive too', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addSignalClassField('user');
      context.addImport(metadata({ label: new ComponentPropertyMetadata('label', 'string') }), directiveMetadata({ tip: new ComponentPropertyMetadata('tip', 'string') }));
      const template = '<my-el @if (user()) { label="{ user().name }" } @@myDirective(@if (user()) { tip="{ user().name }" })></my-el>';

      expect(text(typeCheckElement(parse(template), processNode, context).filter(written => !checksElement(written)))).toEqual([
        'const __if7_user = root.user();',
        'if ((root.user(), __if7_user)) {',
        '  {',
        '    ((root.user(), __if7_user.name)) satisfies string;',
        '  }',
        '}',
        'const __if62_user = root.user();',
        'if ((root.user(), __if62_user)) {',
        '  {',
        '    ((root.user(), __if62_user.name)) satisfies string;',
        '  }',
        '}'
      ]);
    });

    it('type-checks an @if chain as an if / else if / else chain, mapping each condition to its branch', () => {
      const template = '<div @if (a()) { title="{x}" } @else if (b) { title="{y}" } @else { (click)="f()" }></div>';
      const lines = run(template);

      expect(text(lines)).toEqual([
        'if (root.a()) {',
        '  root.x;',
        '}',
        'else if (root.b) {',
        '  root.y;',
        '}',
        'else {',
        '  root.f();',
        '}'
      ]);
      expect(lines[0].mappings![0]).toEqual({ columnStart: 4, columnEnd: 12, original: { start: template.indexOf('@if'), end: template.indexOf('}"') + 4 } });
      expect(lines[3].mappings![0]).toEqual({ columnStart: 9, columnEnd: 15, original: { start: template.indexOf('@else if'), end: template.indexOf(' @else {') } });
      expect(lines[6].mappings).toBeUndefined();
    });

    it('type-checks a @switch as a switch statement, stacking the cases sharing a branch', () => {
      const template = '<div @switch (mode()) { @case (\'a\') @case (\'b\') { title="{x}" } @case (1) { } @default { @if (inner) { id="{y}" } } }></div>';
      const lines = run(template);

      expect(text(lines)).toEqual([
        'switch (root.mode()) {',
        '  case \'a\':',
        '  case \'b\':',
        '    root.x;',
        '    break;',
        '  case 1:',
        '    break;',
        '  default:',
        '    if (root.inner) {',
        '      root.y;',
        '    }',
        '    break;',
        '}'
      ]);
      expect(lines[0].mappings![0]).toEqual({ columnStart: 8, columnEnd: 19, original: { start: template.indexOf('@switch'), end: template.lastIndexOf('}') + 1 } });
    });

    it('type-checks a @switch ending with @default never; requiring what its cases leave to be never', () => {
      const template = '<div @switch (mode()) { @case (\'a\') { title="{x}" } @default never; }></div>';
      const start = template.indexOf('@switch');

      expect(text(run(template))).toEqual([
        `const __switch${start} = root.mode();`,
        `switch (__switch${start}) {`,
        '  case \'a\':',
        '    root.x;',
        '    break;',
        '  default:',
        `    __switch${start} satisfies never;`,
        '}'
      ]);
    });

    it('type-checks a @switch without branches', () => {
      expect(text(run('<div @switch (mode()) { }></div>'))).toEqual(['switch (root.mode()) {', '}']);
    });

    describe('rejectUnsafeBindings', () => {
      it.each([
        ['an event handler attribute', '<div onclick="{ code }"></div>', 'Binding onclick writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.'],
        ['an event handler attribute in any case, written with attr.', '<div attr.onMouseOver="{ code }"></div>', 'Binding attr.onMouseOver writes code the browser runs from a value of the application: listen to the mouseover event instead'],
        ['an event handler attribute in a conditional binding', '<div @if (on) { onload="{ code }" }></div>', 'Binding onload writes code'],
        ['the srcdoc of an iframe', '<iframe srcdoc="{ html }"></iframe>', 'Binding srcdoc writes a document the browser runs from a value of the application: bind the src of a page instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.'],
        ['an attribute of a component that is not an input', '<my-el onclick="{ code }"></my-el>', 'Binding onclick writes code'],
        ['an attribute of a component written with attr.', '<my-el attr.srcdoc="{ html }"></my-el>', 'Binding attr.srcdoc writes a document'],
        ['a restriction of an iframe', '<iframe sandbox="{ flags }"></iframe>', 'Binding sandbox sets a restriction of the <iframe> from a value of the application, which the browser applies only to the page it loads next: write it as a static attribute, or set'],
        ['the attribute an SVG animation writes', '<animate to="{ url }" attributeName="{ name }" />', 'Binding attributeName chooses the attribute the animation writes'],
        ['a value of an SVG animation writing an href', '<set attr.attributename="href" to="{ url }" />', 'Binding to writes into href a value of the application'],
        ['the pragma of a meta', '<meta http-equiv="{ pragma }" />', 'Binding http-equiv chooses the pragma of the <meta>'],
        ['the page of a refresh', '<meta http-equiv="refresh" content="{ page }" />', 'Binding content writes the page a refresh of the <meta> goes to'],
        ['a value of an SVG animation whose branch animates an href', '<set @if (on) { attributeName="href" to="{ url }" } />', 'Binding to writes into href a value of the application'],
        ['a value of an SVG animation a nested branch makes animate an href', '<set to="{ url }" @if (on) { @switch (mode) { @case (1) { attributeName="href" } } } />', 'Binding to writes into href a value of the application'],
        ['the page of a refresh a branch writes', '<meta content="{ page }" @if (on) { http-equiv="refresh" } />', 'Binding content writes the page a refresh of the <meta> goes to'],
        ['a value of an SVG animation another conditional binding makes animate an href', '<set @if (on) { attributeName="href" } @if (url) { to="{ url }" } />', 'Binding to writes into href a value of the application'],
        ['a value of an SVG animation written before the one making it animate an href', '<animate @if (url) { values="{ url }" } @switch (mode) { @case (1) { attributeName="opacity" } @case (2) { attributeName="xlink:href" } } />', 'Binding values writes into xlink:href a value of the application'],
        ['a value of an SVG animation nested branches of one branch make animate an href', '<set @if (on) { @if (a) { attr.attributeName="href" } @if (b) { to="{ url }" } } @else { to="#a" } />', 'Binding to writes into href a value of the application'],
        ['the page of a refresh another conditional binding writes', '<meta @if (on) { http-equiv="refresh" } @if (page) { content="{ page }" } />', 'Binding content writes the page a refresh of the <meta> goes to']
      ])('rejects a value bound to %s', (_description, template, message) => {
        expect(() => run(template, metadata({ label: new ComponentPropertyMetadata('label', 'string') }))).toThrow(message);
      });

      it.each([
        ['of an @if', '<iframe src="{ url }" @if (theirs) { sandbox="" }></iframe>', 'sandbox in a conditional binding of an <iframe> restricts only the page it loads next, not the one already loading: write it outside of the binding, or choose between two <iframe> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.'],
        ['of an @else, written with attr. and in any case', '<iframe @if (ours) { title="a" } @else { attr.Sandbox="allow-scripts" }></iframe>', 'attr.Sandbox in a conditional binding of an <iframe>'],
        ['nested in the case of a @switch, without a value', '<iframe @if (on) { @switch (kind) { @case (1) { allowfullscreen } } }></iframe>', 'allowfullscreen in a conditional binding of an <iframe>']
      ])('rejects a restriction of an iframe written in a branch %s', (_description, template, message) => {
        expect(() => run(template)).toThrow(message);
      });

      it.each([
        ['the attribute an SVG animation writes, on an element applying a directive', '<set @@myDirective() @if (on) { attributeName="href" } />', 'attributeName="href" in a conditional binding of a <set> applying directives makes the browser follow a URL one of them may have written in another attribute, which no check reaches: write it outside of the binding, or choose between two <set> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.'],
        ['the same, in a nested branch, a branch applying the directive', '<animate @if (on) { @@myDirective() } @if (off) { @switch (kind) { @case (1) { attributename="XLINK:href" } } } />', 'attributename="XLINK:href" in a conditional binding of a <animate> applying directives'],
        ['the refresh of a meta', '<meta @@myDirective() @if (on) { http-equiv="refresh" } />', 'http-equiv="refresh" in a conditional binding of a <meta> applying directives']
      ])('rejects in a branch %s, which may have written the URL', (_description, template, message) => {
        expect(() => run(template, directiveMetadata({}))).toThrow(message);
      });

      it('allows them on an element applying no directive, outside of the branches, or making a URL of nothing', () => {
        expect(() => run('<set to="#a" @if (on) { attributeName="href" } />')).not.toThrow();
        expect(() => run('<set attributeName="href" @@myDirective() />', directiveMetadata({}))).not.toThrow();
        expect(() => run('<set @@myDirective() @if (on) { attributeName="opacity" } />', directiveMetadata({}))).not.toThrow();
        expect(() => run('<set attributeName="opacity" @@myDirective() @if (on) { fill="freeze" } />', directiveMetadata({}))).not.toThrow();
      });

      it('allows the restrictions of an iframe written outside of its conditional bindings, and the same names in a branch of another element', () => {
        expect(() => run('<iframe sandbox="" allow="camera" @if (on) { title="a" }></iframe>')).not.toThrow();
        expect(() => run('<my-el @if (on) { sandbox="" }></my-el>', metadata({ label: new ComponentPropertyMetadata('label', 'string') }))).not.toThrow();
      });

      it('allows the values written in the template, the inputs of a component named like them, and every binding when the option is off', () => {
        expect(text(run('<iframe onload="init()" srcdoc="<p>a</p>" sandbox="allow-scripts"></iframe>'))).toEqual([]);
        expect(text(run('<animate attributeName="opacity" to="{ level }" />'))).toEqual(['root.level;']);
        expect(text(run('<meta name="theme" content="{ theme }" />'))).toEqual(['root.theme;']);
        expect(() => run('<set @if (on) { attributeName="opacity" to="{ level }" } @else { attributeName="href" to="#a" } />')).not.toThrow();
        expect(() => run('<set @if (on) { @if (a) { attributeName="opacity" } @if (b) { to="{ level }" } } @else { attributeName="href" to="#a" } @if (c) { fill="freeze" } />')).not.toThrow();
        expect(text(run('<my-el data-level="{ level }"></my-el>', metadata({ label: new ComponentPropertyMetadata('label', 'string') })))).toEqual(['root.level;']);
        expect(() => run('<my-el onToggle="{ handler }"></my-el>', metadata({ onToggle: new ComponentPropertyMetadata('onToggle', 'string') }))).not.toThrow();

        const context = new TypeCheckContext();
        context.strictEvents = false;
        context.rejectUnsafeBindings = false;
        expect(text(typeCheckElement(parse('<iframe onload="{ code }" srcdoc="{ html }"></iframe>'), processNode, context))).toEqual(['root.code;', 'root.html;']);
        expect(() => typeCheckElement(parse('<iframe @if (on) { sandbox="" }></iframe>'), processNode, context)).not.toThrow();
      });
    });

    it('checks thousands of attributes bound in the conditional bindings of an element in linear time', () => {
      const create = (length: number): ElementNode => parse(`<p ${Array.from({ length }, (_, i) => `@if (on) { data-x${i}="{ value }" }`).join(' ')}></p>`);
      expect(isLinear(element => typeCheckElement(element, processNode, new TypeCheckContext()), 500, create)).toBe(true);
    });

    describe('strictEvents', () => {
      it('checks the name of a native event against the event map of the element, recording the check of the binding', () => {
        const template = '<div (bubbling)="f($event)" (click)="g()"></div>';
        const context = new TypeCheckContext();

        expect(text(typeCheckElement(parse(template), processNode, context))).toEqual([
          '\'bubbling\' satisfies keyof globalThis.HTMLElementEventMap;',
          '{',
          '  let $event!: (globalThis.HTMLElementEventMap extends { \'bubbling\': infer Event } ? Event : globalThis.Event);',
          '  root.f($event);',
          '}',
          '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
          'root.g();'
        ]);
        expect(context.eventChecks![0]).toEqual({
          span: { start: template.indexOf('(bubbling)'), end: template.indexOf(' (click)') },
          nameSpan: { start: template.indexOf('bubbling'), end: template.indexOf('bubbling') + 8 },
          message: '\'bubbling\' is not an event of <div>: the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.'
        });
        expect(context.eventChecks).toHaveLength(2);
      });

      it.each([
        ['click.stop', 'a listener has no .stop. Write (click), and call $event.stopPropagation() in the method.'],
        ['submit.prevent.stop', 'a listener has no .prevent nor .stop. Write (submit), and call $event.preventDefault() and $event.stopPropagation() in the method.'],
        ['wheel.passive', 'a listener has no .passive. Write @HostListener(\'wheel\', { passive: true }) in the class of the component, or of a directive.'],
        ['click.once.capture.stop', 'a listener has no .once nor .capture nor .stop. Write @HostListener(\'click\', { once: true, capture: true }) in the class of the component, or of a directive, and call $event.stopPropagation() in the method.'],
        ['keydown.prevent', 'a listener has no .prevent. Write (keydown), and call $event.preventDefault() in the method.'],
        ['acme.stop.changed', 'the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.']
      ])('tells what to write in place of the modifiers of (%s)', (name, message) => {
        const context = new TypeCheckContext();
        typeCheckElement(parse(`<div (${name})="f()"></div>`), processNode, context);

        expect(context.eventChecks![0].message).toBe(`'${name}' is not an event of <div>: ${message}`);
      });

      it('records the checks of the nested scopes in the outermost one', () => {
        const context = new TypeCheckContext();
        const processChild: ProcessNode = (child, scope) => typeCheckElement(child as ElementNode, processChild, new TypeCheckContext(scope));
        typeCheckElement(parse('<div><span (bubbling)="f()"></span></div>'), processChild, context);

        expect(context.eventChecks).toHaveLength(1);
        expect(new TypeCheckContext(context).eventChecks).toBe(context.eventChecks);
      });

      it('neither checks nor records the names of the events when the option is off', () => {
        const context = new TypeCheckContext();
        context.strictEvents = false;

        expect(text(typeCheckElement(parse('<div (bubbling)="f()"></div>'), processNode, context))).toEqual(['root.f();']);
        expect(context.eventChecks).toBeUndefined();
      });
    });

    describe('event maps', () => {
      const processChild: ProcessNode = (child, context) => typeCheckElement(child as ElementNode, processChild, context);
      const runTree = (template: string) => text(typeCheckElement(parse(template), processChild, new TypeCheckContext()));

      it('type-checks the attributes of a standard <template>, but not its static content', () => {
        expect(runTree('<template title="{ label() }"><my-el></my-el></template>')).toEqual(runTree('<template title="{ label() }"></template>'));
      });

      it('types the events of an <svg> and of its descendants through globalThis.SVGElementEventMap', () => {
        expect(runTree('<svg (click)="f($event)"><g><circle @if (cond) { (click)="g($event)" }></circle></g></svg>')).toEqual([
          '\'click\' satisfies keyof globalThis.SVGElementEventMap;',
          '{',
          '  let $event!: (globalThis.SVGElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '  root.f($event);',
          '}',
          'if (root.cond) {',
          '  \'click\' satisfies keyof globalThis.SVGElementEventMap;',
          '  {',
          '    let $event!: (globalThis.SVGElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '    root.g($event);',
          '  }',
          '}'
        ]);
      });

      it('types the events of a <math> and of its descendants through globalThis.MathMLElementEventMap', () => {
        expect(runTree('<math><mi (click)="f($event)"></mi></math>')).toEqual([
          '\'click\' satisfies keyof globalThis.MathMLElementEventMap;',
          '{',
          '  let $event!: (globalThis.MathMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '  root.f($event);',
          '}'
        ]);
      });

      it('types the events of a <foreignObject> through globalThis.SVGElementEventMap, and of its descendants through globalThis.HTMLElementEventMap', () => {
        expect(runTree('<svg><foreignObject (click)="f($event)"><div><button (click)="g($event)"></button></div></foreignObject></svg>')).toEqual([
          '\'click\' satisfies keyof globalThis.SVGElementEventMap;',
          '{',
          '  let $event!: (globalThis.SVGElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '  root.f($event);',
          '}',
          '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
          '{',
          '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '  root.g($event);',
          '}'
        ]);
      });

      it('types the events of the siblings of an <svg> through globalThis.HTMLElementEventMap', () => {
        expect(runTree('<div><svg><svg></svg></svg><span (click)="f($event)"></span></div>')).toEqual([
          '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
          '{',
          '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
          '  root.f($event);',
          '}'
        ]);
      });
    });
  });

  describe('custom elements', () => {
    const properties = {
      title: new ComponentPropertyMetadata('title', 'string'),
      label: new ComponentPropertyMetadata('label', 'string')
    };

    it('type-checks literal and expression bindings, ignoring unknown attributes', () => {
      const lines = run('<my-el title="{heading}" label="x" other="y"></my-el>', metadata(properties));

      expect(text(lines)).toEqual([
        '{',
        '  (root.heading) satisfies string;',
        '}',
        '\'x\' satisfies string;'
      ]);
    });

    it('type-checks the expressions toggling classes on the element of a component, without matching them to its properties', () => {
      const lines = run('<my-el class.title="{active()}" @if (cond()) { class.label="{1}" }></my-el>', metadata(properties));

      expect(text(lines)).toEqual([
        'root.active();',
        'if (root.cond()) {',
        '  1;',
        '}'
      ]);
    });

    it('declares $event only for the events whose handler is passed it, with a null detail for the events without payload', () => {
      const component = metadata({}, { done: 'number', changed: 'string', ping: 'void' });
      const lines = run('<my-el (done)="f($event)" (changed)="g()" (ping)="h()" (ping)="i($event)"></my-el>', component);

      expect(text(lines)).toEqual([
        '{',
        '  let $event!: globalThis.CustomEvent<number>;',
        '  root.f($event);',
        '}',
        'root.g();',
        'root.h();',
        '{',
        '  let $event!: globalThis.CustomEvent<null>;',
        '  root.i($event);',
        '}'
      ]);
      expect(lines[2].mappings![0]).toBeDefined();
      expect(lines[4].mappings![0]).toBeDefined();
    });

    it('throws when the selector is not imported', () => {
      expect(() => run('<my-el></my-el>')).toThrow('my-el selector is not associated to any WebComponent imported in the template');
    });

    it('leaves to the component the static values of an input an attribute writes, bare ones included, checking its expressions', () => {
      const size = new ComponentPropertyMetadata('size', 'number', { attribute: 'size' });
      expect(run('<my-el size="3"></my-el>', metadata({ size }))).toEqual([]);
      expect(run('<my-el size></my-el>', metadata({ size }))).toEqual([]);
      expect(text(run('<my-el size="{ count() }"></my-el>', metadata({ size })))).toEqual([
        '{',
        '  (root.count()) satisfies number;',
        '}'
      ]);
    });

    it('throws when a property is bound without a value, which is only valid on a native attribute', () => {
      expect(() => run('<my-el label></my-el>', metadata(properties))).toThrow('Property "label" needs a value: write label="…" or label="{ expression }". An attribute without a value is only valid on a native element, or on an input declaring @Attribute.');
      expect(() => run('<my-el title="x" label />', metadata(properties))).toThrow('Property "label" needs a value');
      expect(() => run('<my-el other></my-el>', metadata(properties))).not.toThrow();
      expect(() => run('<my-el label="true"></my-el>', metadata(properties))).not.toThrow();
    });

    it('throws when required properties are missing', () => {
      const component = metadata({ title: new ComponentPropertyMetadata('title', 'string', { required: true }) });
      expect(() => run('<my-el></my-el>', component)).toThrow('my-el is missing the following required properties:\n ● title');
    });

    it('accepts required properties that are provided', () => {
      const component = metadata({ title: new ComponentPropertyMetadata('title', 'string', { required: true }) });
      expect(run('<my-el title="a"></my-el>', component)).not.toHaveLength(0);
    });

    it('types the events the component does not declare as native events of its element, checking their name even without $event', () => {
      expect(text(runStrict('<my-el (click)="f($event)" (nope)="g()"></my-el>', metadata({})))).toEqual([
        '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '  root.f($event);',
        '}',
        '\'nope\' satisfies keyof globalThis.HTMLElementEventMap;',
        'root.g();'
      ]);
    });

    it('types a key event as the native event it names first, even when the component declares an @Event with its name, without checking its name', () => {
      expect(text(runStrict('<my-el (keydown.enter)="f($event)" (keyup.escape)="g()"></my-el>', metadata({}, { 'keydown.enter': 'number' })))).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'keydown\': infer Event } ? Event : globalThis.Event);',
        '  root.f($event);',
        '}',
        'root.g();'
      ]);
    });

    it('type-checks inputs and outputs inside conditional bindings', () => {
      const component = metadata(properties, { done: 'number' });
      const lines = run('<my-el @if (cond) { title="{heading}" (done)="f($event)" @if (inner) { label="x" } } @else { label="{other}" }></my-el>', component);

      expect(text(lines)).toEqual([
        'if (root.cond) {',
        '  {',
        '    (root.heading) satisfies string;',
        '  }',
        '  {',
        '    let $event!: globalThis.CustomEvent<number>;',
        '    root.f($event);',
        '  }',
        '  if (root.inner) {',
        '    \'x\' satisfies string;',
        '  }',
        '}',
        'else {',
        '  {',
        '    (root.other) satisfies string;',
        '  }',
        '}'
      ]);
    });

    it('type-checks inputs and outputs inside the branches of a @switch', () => {
      const component = metadata(properties, { done: 'void' });
      const lines = run('<my-el @switch (mode) { @case (1) { title="{heading}" } @default { (done)="f()" } }></my-el>', component);

      expect(text(lines)).toEqual([
        'switch (root.mode) {',
        '  case 1:',
        '    {',
        '      (root.heading) satisfies string;',
        '    }',
        '    break;',
        '  default:',
        '    root.f();',
        '    break;',
        '}'
      ]);
    });

    it('types the native events bound inside a conditional binding through the event map of the element', () => {
      expect(text(run('<my-el @if (cond) { (click)="f($event)" }></my-el>', metadata({})))).toEqual([
        'if (root.cond) {',
        '  {',
        '    let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
        '    root.f($event);',
        '  }',
        '}'
      ]);
    });

    describe('required properties bound inside conditional bindings', () => {
      const component = metadata({
        title: new ComponentPropertyMetadata('title', 'string', { required: true }),
        label: new ComponentPropertyMetadata('label', 'string')
      }, { done: 'void' });
      const notAlwaysBound = 'Required property "title" of <my-el> must always be bound: bind it in every branch of its conditional binding, which an @else, a @default or @default never; closes, or outside of it.';

      it.each([
        ['both branches of an @if closed by an @else', '<my-el @if (cond) { title="b" } @else { title="c" }></my-el>'],
        ['every branch of an @if chain closed by an @else', '<my-el @if (a) { title="b" } @else if (b) { title="c" } @else if (c) { title="d" } @else { title="e" }></my-el>'],
        ['every branch of a @switch closed by a @default', '<my-el @switch (mode) { @case (1) @case (2) { title="b" } @case (3) { title="c" } @default { title="d" } }></my-el>'],
        ['the only branch of a @switch, its @default', '<my-el @switch (mode) { @default { title="b" } }></my-el>'],
        ['every case of a @switch closed by @default never;', '<my-el @switch (mode) { @case (1) @case (2) { title="b" } @case (3) { title="c" } @default never; }></my-el>'],
        ['every case of a @switch closed by @default never;, nested in a branch', '<my-el @if (a) { @switch (mode) { @case (1) { title="b" } @default never; } } @else { title="c" }></my-el>'],
        ['a conditional binding nested in a branch, which always binds it in turn', '<my-el @if (a) { @if (b) { title="b" } @else { title="c" } } @else { title="d" }></my-el>'],
        ['conditional bindings nested in every branch, which always bind it in turn', '<my-el @if (a) { @switch (mode) { @default { title="b" } } } @else { @if (b) { title="c" } @else { title="d" } }></my-el>'],
        ['every branch, next to other bindings', '<my-el @if (cond) { title="b" label="x" (done)="f()" } @else { title="c" }></my-el>'],
        ['every branch of the second conditional binding', '<my-el @if (cond) { label="x" } @if (other) { title="b" } @else { title="c" }></my-el>']
      ])('accepts a required property bound in %s', (_description, template) => {
        expect(() => run(template, component)).not.toThrow();
      });

      it('type-checks the value a required property is bound to in each branch', () => {
        const lines = run('<my-el @if (cond) { title="{heading}" } @else { title="c" }></my-el>', component);

        expect(text(lines)).toEqual([
          'if (root.cond) {',
          '  {',
          '    (root.heading) satisfies string;',
          '  }',
          '}',
          'else {',
          '  \'c\' satisfies string;',
          '}'
        ]);
      });

      it.each([
        ['an @if without an @else', '<my-el @if (cond) { title="b" }></my-el>'],
        ['every branch of an @if chain without an @else', '<my-el @if (a) { title="b" } @else if (b) { title="c" }></my-el>'],
        ['the @if branch but not in the @else one', '<my-el @if (cond) { title="b" } @else { label="x" }></my-el>'],
        ['the @else branch but not in the @if one', '<my-el @if (cond) { label="x" } @else { title="b" }></my-el>'],
        ['all but one branch of an @if chain', '<my-el @if (a) { title="b" } @else if (b) { } @else { title="c" }></my-el>'],
        ['every branch of a @switch without a @default', '<my-el @switch (mode) { @case (1) { title="b" } @case (2) { title="c" } }></my-el>'],
        ['the @case branches but not in the @default one', '<my-el @switch (mode) { @case (1) { title="b" } @default { } }></my-el>'],
        ['the @default branch but not in a @case one', '<my-el @switch (mode) { @case (1) { } @default { title="b" } }></my-el>'],
        ['a nested conditional binding without an @else', '<my-el @if (a) { @if (b) { title="b" } } @else { title="c" }></my-el>'],
        ['a nested conditional binding not binding it in every branch', '<my-el @if (a) { @if (b) { title="b" } @else { label="x" } } @else { title="c" }></my-el>'],
        ['every branch of a nested conditional binding, itself in an @if without an @else', '<my-el @if (a) { @if (b) { title="b" } @else { title="c" } }></my-el>']
      ])('throws when a required property is bound in %s', (_description, template) => {
        expect(() => run(template, component)).toThrow(notAlwaysBound);
      });

      it('reports the binding of the required property that is not always bound', () => {
        const template = '<my-el @if (cond) { label="x" title="b" } @else { label="y" }></my-el>';
        let caught: unknown;

        try {
          run(template, component);
        } catch (err) {
          caught = err;
        }

        expect(caught).toMatchObject({ message: notAlwaysBound, cause: { start: template.indexOf('title="b"'), end: template.indexOf('title="b"') + 'title="b"'.length } });
      });

      it.each([
        ['binds another property in every branch', '<my-el @if (cond) { label="x" } @else { label="y" }></my-el>'],
        ['has no branch', '<my-el @switch (mode) { }></my-el>'],
        ['holds nothing but @default never;', '<my-el @switch (mode) { @default never; }></my-el>']
      ])('still reports as missing a required property when the only conditional binding %s', (_description, template) => {
        expect(() => run(template, component)).toThrow('my-el is missing the following required properties:\n ● title');
      });

      it('type-checks a @switch holding nothing but @default never;, which binds nothing, next to a required property bound outside of it', () => {
        const template = '<my-el title="a" @switch (mode()) { @default never; }></my-el>';
        const start = template.indexOf('@switch');

        expect(text(run(template, component))).toEqual([
          '\'a\' satisfies string;',
          `const __switch${start} = root.mode();`,
          `switch (__switch${start}) {`,
          '  default:',
          `    __switch${start} satisfies never;`,
          '}'
        ]);
      });

      it('reports as missing only the required properties that are not always bound', () => {
        const properties = {
          title: new ComponentPropertyMetadata('title', 'string', { required: true }),
          label: new ComponentPropertyMetadata('label', 'string', { required: true }),
          other: new ComponentPropertyMetadata('other', 'string', { required: true })
        };
        const template = '<my-el label="x" @if (cond) { title="b" } @else { title="c" }></my-el>';

        expect(() => run(template, metadata(properties))).toThrow(/^my-el is missing the following required properties:\n ● other$/);
      });
    });
  });

  describe('two-way bindings', () => {
    const model = metadata({ value: new ComponentPropertyMetadata('value', 'number', { required: true }) }, { valueChange: 'number' });

    it('checks the value of the signal against the input and writes the detail of the event of change into it, the input counting as bound', () => {
      const lines = run('<my-el [(value)]="count"></my-el>', model);

      expect(text(lines)).toEqual([
        '{',
        '  (root.count()) satisfies number;',
        '}',
        '{',
        '  let $event!: globalThis.CustomEvent<number>;',
        '  root.count.set($event.detail);',
        '}'
      ]);
    });

    it('writes into the signal of a variable of the template written on several lines, never read on the component', () => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addImport(model);
      context.addUnresolvableIdentifier('item', 'signal');

      expect(text(typeCheckElement(parse('<my-el [(value)]="item\n  .count"></my-el>'), processNode, context))).toEqual([
        '{',
        '  (item\n  .count()) satisfies number;',
        '}',
        '{',
        '  let $event!: globalThis.CustomEvent<number>;',
        '  item\n  .count.set($event.detail);',
        '}'
      ]);
    });

    it('maps the handler writing into the signal onto the signal, never onto the text after it', () => {
      const template = '<my-el [(value)]="form.count"></my-el>';
      const signal = { start: template.indexOf('form.count'), end: template.indexOf('"></') };
      const call = run(template, model)[5];

      expect(call.text).toBe('  root.form.count.set($event.detail);');
      // The whole call is mapped onto the whole binding, each part of the handler, its `.set` included, onto the signal
      expect(call.mappings!.slice(1).every(({ original }) => original.start >= signal.start && original.end <= signal.end)).toBe(true);
      expect(call.mappings).toContainEqual({ columnStart: 2, columnEnd: 21, original: signal });
    });

    it.each([
      ['an input without event of change', metadata({ value: new ComponentPropertyMetadata('value', 'number') })],
      ['an event of change without input', metadata({}, { valueChange: 'number' })]
    ])('throws for a component declaring %s', (_name, component) => {
      expect(() => run('<my-el [(value)]="count"></my-el>', component)).toThrow('[(value)] binds the input "value" and its event "valueChange", which MyEl does not both declare: declare a model with @Model, or an input and an event with these names.');
    });

    it('checks a two-way binding of a directive, in a branch too, and throws for a directive declaring no model', () => {
      const directive = directiveMetadata({ on: new ComponentPropertyMetadata('on', 'boolean') }, { onChange: 'boolean' });
      const lines = run('<div @@myDirective(@if (a) { [(on)]="flag" })></div>', directive);

      expect(text(lines)).toContain('    root.flag.set($event.detail);');
      expect(() => run('<div @@myDirective([(on)]="flag")></div>', directiveMetadata({ on: new ComponentPropertyMetadata('on', 'boolean') }))).toThrow('[(on)] binds the input "on" and its event "onChange", which MyDirective does not both declare');
    });

    it.each([
      ['a native element', '<input [(value)]="text" />', '<input>'],
      ['a branch of a native element', '<input @if (a) { [(value)]="text" } />', '<input>'],
      ['a custom element of another library', '<sl-input [(value)]="text" />', '<sl-input>']
    ])('throws for %s, which declares no model', (_name, template, tag) => {
      const context = new TypeCheckContext();
      context.addCustomElementPatterns('sl-*');

      expect(() => typeCheckElement(parse(template), processNode, context)).toThrow(`[(value)] binds a model of a component or of a directive: ${tag} is not a component imported in the template.`);
    });
  });

  describe('attributes written with attr.', () => {
    const component = metadata({ title: new ComponentPropertyMetadata('title', 'number', { required: true }) });

    it('checks the expression as on a native element, never against the input of the same name, which stays required', () => {
      expect(text(run('<my-el title="{ 1 }" attr.title="{ hint }" attr.lang="it"></my-el>', component))).toEqual([
        '{',
        '  (1) satisfies number;',
        '}',
        'root.hint;'
      ]);
      expect(() => run('<my-el attr.title="x"></my-el>', component)).toThrow('my-el is missing the following required properties:\n ● title');
    });

    it('throws when an attribute that is not an input is written also with attr., in the branches too', () => {
      expect(() => run('<my-el title="{ 1 }" lang="it" attr.lang="en"></my-el>', component)).toThrow('Attribute "lang" is written more than once on <my-el>: "lang" is not an input of MyEl, so lang="…" and attr.lang="…" write the same attribute of the element');
      expect(() => run('<my-el title="{ 1 }" attr.id="a" @if (cond) { id="b" }></my-el>', component)).toThrow('Attribute "id" is written more than once on <my-el>');
    });

    it('throws when an attribute that is not an input is written twice in another case, which the browser reads as one, naming both as written', () => {
      expect(() => run('<my-el title="{ 1 }" lang="it" LANG="en"></my-el>', component)).toThrow('Attribute "LANG" is written more than once on <my-el>: the parser of the browser reads the name of an attribute in any case, so lang="…" and LANG="…" write the same attribute of the element');
      expect(() => run('<my-el title="{ 1 }" Lang="it" attr.lang="en"></my-el>', component)).toThrow('Attribute "lang" is written more than once on <my-el>: the parser of the browser reads the name of an attribute in any case, so Lang="…" and attr.lang="…" write the same attribute of the element');
      expect(() => run('<my-el title="{ 1 }" attr.lang="it" @if (cond) { attr.LANG="en" }></my-el>', component)).toThrow('Attribute "LANG" is written more than once on <my-el>: the parser of the browser reads the name of an attribute in any case, so attr.lang="…" and attr.LANG="…" write the same attribute of the element');
      const context = new TypeCheckContext();
      context.addCustomElementPatterns('sl-*');
      expect(() => typeCheckElement(parse('<sl-button Title="a" title="b"></sl-button>'), processNode, context)).toThrow('Attribute "title" is written more than once on <sl-button>: the parser of the browser reads the name of an attribute in any case, so Title="…" and title="…" write the same attribute of the element');
    });

    it('tells apart the attributes differing by the case of letters beyond ASCII, which the parser of the browser keeps apart', () => {
      expect(() => run('<my-el title="{ 1 }" data-É="a" data-é="b"></my-el>', component)).not.toThrow();
      const context = new TypeCheckContext();
      context.addCustomElementPatterns('sl-*');
      expect(() => typeCheckElement(parse('<sl-button \u212A="a" k="b"></sl-button>'), processNode, context)).not.toThrow();
    });

    it('throws on a custom element of another library, which has no input', () => {
      const context = new TypeCheckContext();
      context.addCustomElementPatterns('sl-*');
      expect(() => typeCheckElement(parse('<sl-button title="a" attr.title="b"></sl-button>'), processNode, context)).toThrow('Attribute "title" is written more than once on <sl-button>: it is not a component imported in the template, so title="…" and attr.title="…" write the same attribute of the element');
    });
  });

  describe('customized built-in elements', () => {
    const builtIn = (extended = 'button') => Object.assign(metadata({ label: new ComponentPropertyMetadata('label', 'string') }, { copied: 'string' }), { className: 'CopyButton', selector: 'copy-button', extends: extended });

    it('type-checks the bindings of the component its is names, the native events of its tag too', () => {
      const lines = runStrict('<button is="copy-button" label="{text}" (copied)="f($event)" (click)="g()"></button>', builtIn());

      expect(text(lines)).toEqual([
        '{',
        '  (root.text) satisfies string;',
        '}',
        '{',
        '  let $event!: globalThis.CustomEvent<string>;',
        '  root.f($event);',
        '}',
        '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
        'root.g();'
      ]);
    });

    it.each([
      ['an element whose is names no imported component', '<button is="copy-button"></button>', [], 'copy-button selector is not associated to any WebComponent imported in the template, nor declared in customElements'],
      ['a customized built-in element written with its selector', '<copy-button></copy-button>', [builtIn()], 'CopyButton is a customized built-in element extending <button>: write it <button is="copy-button">, not <copy-button>'],
      ['a customized built-in element written with another tag', '<a is="copy-button"></a>', [builtIn()], 'CopyButton extends <button>: write it <button is="copy-button">, not <a is="copy-button">'],
      ['an autonomous custom element written with is', '<div is="my-el"></div>', [metadata({})], 'MyEl is an autonomous custom element: write it <my-el>, not <div is="my-el">'],
      ['an element of SVG with is', '<svg><circle is="copy-button"></circle></svg>', [builtIn()], '<circle> is not an HTML element: is="copy-button" names a customized built-in element, which extends an HTML element']
    ])('throws for %s', (_description, template, imports, message) => {
      const process: ProcessNode = (node, context) => typeCheckElement(node as ElementNode, process, context);
      const context = new TypeCheckContext();
      context.addImport(...imports);

      expect(() => typeCheckElement(parse(template), process, context)).toThrow(message);
    });
  });

  describe('custom elements of other libraries', () => {
    const runForeign = (template: string, ...imports: Array<ComponentMetadata | DirectiveMetadata>): Line[] => {
      const context = new TypeCheckContext();
      context.addImport(...imports);
      context.addCustomElementPatterns('sl-*', 'my-el');

      return typeCheckElement(parse(template), processNode, context);
    };

    it('checks the expressions of the attributes, typing $event through the event map or as any', () => {
      const lines = runForeign('<sl-button variant="primary" size="{size}" @if (cond) { (sl-focus)="g($event)" } (click)="f($event)"></sl-button>');

      expect(text(lines)).toEqual([
        'root.size;',
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : any);',
        '  root.f($event);',
        '}',
        'if (root.cond) {',
        '  {',
        '    let $event!: (globalThis.HTMLElementEventMap extends { \'sl-focus\': infer Event } ? Event : any);',
        '    root.g($event);',
        '  }',
        '}'
      ]);
    });

    it('types the events of an element without a hyphen matching a pattern the same way', () => {
      const context = new TypeCheckContext();
      context.addCustomElementPatterns('gauge');

      expect(text(typeCheckElement(parse('<gauge (measured)="f($event)"></gauge>'), processNode, context))).toContain('  let $event!: (globalThis.HTMLElementEventMap extends { \'measured\': infer Event } ? Event : any);');
    });

    it('types the events of an element the DOM library does not declare yet the same way', () => {
      expect(text(typeCheckElement(parse('<geolocation (location)="f($event)"></geolocation>'), processNode, new TypeCheckContext()))).toContain('  let $event!: (globalThis.HTMLElementEventMap extends { \'location\': infer Event } ? Event : any);');
    });

    it('types the native events of the directives applied to them the same way', () => {
      const lines = runForeign('<sl-button @@myDirective((sl-blur)="f($event)")></sl-button>', directiveMetadata({}));

      expect(text(lines)).toEqual([
        '{',
        '  let $event!: (globalThis.HTMLElementEventMap extends { \'sl-blur\': infer Event } ? Event : any);',
        '  root.f($event);',
        '}'
      ]);
    });

    it('throws for a tag both imported as a component and matching a pattern', () => {
      expect(() => runForeign('<my-el></my-el>', metadata({}))).toThrow('my-el is both imported as a WebComponent and declared in customElements');
    });

    it('throws for a tag neither imported nor matching a pattern', () => {
      expect(() => runForeign('<x-thing></x-thing>')).toThrow('x-thing selector is not associated to any WebComponent imported in the template, nor declared in customElements');
    });
  });
});

describe('typeCheckElement directives', () => {
  const properties = {
    display: new ComponentPropertyMetadata('display', '\'block\' | \'none\''),
    visible: new ComponentPropertyMetadata('visible', 'boolean', { required: true })
  };

  it('type-checks directive properties and events on a native element', () => {
    const directive = directiveMetadata(properties, { toggled: 'boolean' });
    const lines = run('<div title="{heading}" @@myDirective(display="block" visible="{isVisible()}" (toggled)="f($event)")><span></span></div>', directive);

    expect(text(lines)).toEqual([
      'root.heading;',
      '\'block\' satisfies \'block\' | \'none\';',
      '{',
      '  (root.isVisible()) satisfies boolean;',
      '}',
      '{',
      '  let $event!: globalThis.CustomEvent<boolean>;',
      '  root.f($event);',
      '}',
      'child;'
    ]);
  });

  it('type-checks the directives of a custom element after its own bindings', () => {
    const component = metadata({ title: new ComponentPropertyMetadata('title', 'string') });
    const directive = directiveMetadata({ display: properties.display });
    const lines = run('<my-el title="{heading}" @@myDirective(display="{mode}")></my-el>', component, directive);

    expect(text(lines)).toEqual([
      '{',
      '  (root.heading) satisfies string;',
      '}',
      '{',
      '  (root.mode) satisfies \'block\' | \'none\';',
      '}'
    ]);
  });

  it('accepts a directive declared without bindings', () => {
    expect(text(run('<div @@myDirective></div>', directiveMetadata({})))).toEqual([]);
  });

  it('throws when the directive is not imported', () => {
    expect(() => run('<div @@myDirective></div>')).toThrow('@@myDirective selector is not associated to any Directive imported in the template');
  });

  it('does not resolve a directive through a component sharing its selector', () => {
    const component = { ...metadata({}), selector: 'myDirective' } as ComponentMetadata;
    expect(() => run('<div @@myDirective></div>', component)).toThrow('@@myDirective selector is not associated to any Directive imported in the template');
  });

  it('throws for an unknown property', () => {
    expect(() => run('<div @@myDirective(other="x")></div>', directiveMetadata({}))).toThrow('Unknown property "other" on @@myDirective (MyDirective has no @Property with this name).');
  });

  it('throws for the name of the property of an input declaring an alias, which is bound by its alias', () => {
    const directive = directiveMetadata({ hint: new ComponentPropertyMetadata('text', 'string', { alias: 'hint' }) });

    expect(() => run('<div @@myDirective(text="x")></div>', directive)).toThrow('"text" is the property of an input of MyDirective declaring the alias "hint": bind it as hint="…".');
    expect(text(run('<div @@myDirective(hint="x")></div>', directive))).toContain('\'x\' satisfies string;');
  });

  it('throws for the name of the property of an input of a component declaring an alias, binding the other inputs and the attributes', () => {
    const component = metadata({
      value: new ComponentPropertyMetadata('internalValue', 'string', { alias: 'value' }),
      initialValue: new ComponentPropertyMetadata('value', 'number', { alias: 'initialValue' }),
      hint: new ComponentPropertyMetadata('text', 'string', { alias: 'hint', exposed: true })
    });

    expect(() => run('<my-el internalValue="x"></my-el>', component)).toThrow('"internalValue" is the property of an input of MyEl declaring the alias "value": bind it as value="…", or write the attribute of the element with attr.internalValue="…".');
    expect(() => run('<my-el @if (cond) { internalValue="x" } @else { value="y" }></my-el>', component)).toThrow('"internalValue" is the property of an input of MyEl declaring the alias "value"');
    // The name of the property of an input is the alias of another one, and the property of an exposed input an attribute
    expect(text(run('<my-el value="x" text="y" title="z"></my-el>', component))).toContain('\'x\' satisfies string;');
  });

  it('throws when a property of a directive is bound without a value', () => {
    expect(() => run('<div @@myDirective(display visible="{ true }")></div>', directiveMetadata(properties))).toThrow('Property "display" needs a value');
  });

  it('throws when required properties are missing', () => {
    expect(() => run('<div @@myDirective(display="block")></div>', directiveMetadata(properties))).toThrow('@@myDirective on <div> is missing the following required properties:\n ● visible');
  });

  it('types an event not declared as @Event as a native event of the element the directive is applied to', () => {
    const directive = directiveMetadata({}, { toggled: 'boolean' });
    const lines = runStrict('<div @@myDirective((toggled)="f($event)" (click)="g($event)" (nope)="h()")></div>', directive);

    expect(text(lines)).toEqual([
      '{',
      '  let $event!: globalThis.CustomEvent<boolean>;',
      '  root.f($event);',
      '}',
      '\'click\' satisfies keyof globalThis.HTMLElementEventMap;',
      '{',
      '  let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
      '  root.g($event);',
      '}',
      '\'nope\' satisfies keyof globalThis.HTMLElementEventMap;',
      'root.h();'
    ]);
  });

  it('types the native events bound in a directive through the event map of its element', () => {
    expect(text(run('<svg @@myDirective((click)="f($event)")></svg>', directiveMetadata({})))).toEqual([
      '{',
      '  let $event!: (globalThis.SVGElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
      '  root.f($event);',
      '}'
    ]);
  });

  it('type-checks the conditional bindings of a directive as nested if blocks', () => {
    const directive = directiveMetadata(properties, { toggled: 'void' });
    const lines = run('<div @@myDirective(visible="{isVisible()}" @if (cond()) { display="{mode}" @if (inner) { (toggled)="f()" } } @else { display="none" })></div>', directive);

    expect(text(lines)).toEqual([
      '{',
      '  (root.isVisible()) satisfies boolean;',
      '}',
      'if (root.cond()) {',
      '  {',
      '    (root.mode) satisfies \'block\' | \'none\';',
      '  }',
      '  if (root.inner) {',
      '    root.f();',
      '  }',
      '}',
      'else {',
      '  \'none\' satisfies \'block\' | \'none\';',
      '}'
    ]);
  });

  it('type-checks a @switch declared in a directive as a switch statement', () => {
    const directive = directiveMetadata({ display: properties.display }, { toggled: 'void' });
    const lines = run('<div @@myDirective(@switch (kind) { @case (1) { display="{mode}" } @default { (toggled)="f()" } })></div>', directive);

    expect(text(lines)).toEqual([
      'switch (root.kind) {',
      '  case 1:',
      '    {',
      '      (root.mode) satisfies \'block\' | \'none\';',
      '    }',
      '    break;',
      '  default:',
      '    root.f();',
      '    break;',
      '}'
    ]);
  });

  it.each([
    ['an @if branch', '<div @@myDirective(@if (cond()) { other="x" })></div>'],
    ['an @else branch', '<div @@myDirective(@if (cond()) { } @else { other="x" })></div>'],
    ['a @switch branch', '<div @@myDirective(@switch (kind) { @default { other="x" } })></div>']
  ])('throws for an unknown property inside %s of a conditional binding of a directive', (_description, template) => {
    expect(() => run(template, directiveMetadata({}))).toThrow('Unknown property "other" on @@myDirective (MyDirective has no @Property with this name).');
  });

  it('types an event not declared as @Event inside a conditional binding of a directive as a native event of its element', () => {
    const component = metadata({});
    const lines = run('<my-el @@myDirective(@if (cond()) { (click)="f($event)" })></my-el>', component, directiveMetadata({}));

    expect(text(lines)).toEqual([
      'if (root.cond()) {',
      '  {',
      '    let $event!: (globalThis.HTMLElementEventMap extends { \'click\': infer Event } ? Event : globalThis.Event);',
      '    root.f($event);',
      '  }',
      '}'
    ]);
  });

  describe('required properties bound inside conditional bindings', () => {
    const notAlwaysBound = 'Required property "visible" of @@myDirective must always be bound: bind it in every branch of its conditional binding, which an @else, a @default or @default never; closes, or outside of it.';

    it.each([
      ['both branches of an @if closed by an @else', '<div @@myDirective(@if (cond()) { visible="{isVisible()}" } @else { visible="{isHidden()}" })></div>'],
      ['every branch of a @switch closed by a @default', '<div @@myDirective(@switch (kind) { @case (1) { visible="{isVisible()}" } @default { visible="{isHidden()}" } })></div>'],
      ['every case of a @switch closed by @default never;', '<div @@myDirective(@switch (kind) { @case (1) { visible="{isVisible()}" } @case (2) { visible="{isHidden()}" } @default never; })></div>'],
      ['a conditional binding nested in a branch, which always binds it in turn', '<div @@myDirective(@if (cond()) { @if (inner) { visible="{a}" } @else { visible="{b}" } } @else { visible="{c}" display="none" })></div>'],
      ['every branch of its own conditional binding, when the directive is applied by a branch of the element', '<div @if (cond()) { @@myDirective(@if (inner) { visible="{a}" } @else { visible="{b}" }) }></div>']
    ])('accepts a required property of a directive bound in %s', (_description, template) => {
      expect(() => run(template, directiveMetadata(properties))).not.toThrow();
    });

    it('type-checks the value a required property of a directive is bound to in each branch', () => {
      const lines = run('<div @@myDirective(@if (cond()) { visible="{isVisible()}" } @else { visible="{isHidden()}" })></div>', directiveMetadata(properties));

      expect(text(lines)).toEqual([
        'if (root.cond()) {',
        '  {',
        '    (root.isVisible()) satisfies boolean;',
        '  }',
        '}',
        'else {',
        '  {',
        '    (root.isHidden()) satisfies boolean;',
        '  }',
        '}'
      ]);
    });

    it.each([
      ['an @if without an @else', '<div @@myDirective(@if (cond()) { visible="{isVisible()}" })></div>'],
      ['the @if branch but not in the @else one', '<div @@myDirective(@if (cond()) { visible="{isVisible()}" } @else { display="none" })></div>'],
      ['every branch of a @switch without a @default', '<div @@myDirective(@switch (kind) { @case (1) { visible="{isVisible()}" } @case (2) { visible="{isHidden()}" } })></div>'],
      ['a nested conditional binding without an @else', '<div @@myDirective(@if (cond()) { @if (inner) { visible="{a}" } } @else { visible="{b}" })></div>']
    ])('throws when a required property of a directive is bound in %s', (_description, template) => {
      expect(() => run(template, directiveMetadata(properties))).toThrow(notAlwaysBound);
    });

    it('reports the binding of the required property of a directive that is not always bound', () => {
      const template = '<div @@myDirective(@if (cond()) { display="block" visible="{isVisible()}" })></div>';
      let caught: unknown;

      try {
        run(template, directiveMetadata(properties));
      } catch (err) {
        caught = err;
      }

      expect(caught).toMatchObject({ message: notAlwaysBound, cause: { start: template.indexOf('visible='), end: template.indexOf(' })') } });
    });

    it('still reports as missing a required property of a directive no conditional binding binds', () => {
      const template = '<div @@myDirective(@if (cond()) { display="block" } @else { display="none" })></div>';
      expect(() => run(template, directiveMetadata(properties))).toThrow('@@myDirective on <div> is missing the following required properties:\n ● visible');
    });

    it('still reports as missing a required property of a directive whose only conditional binding holds nothing but @default never;', () => {
      expect(() => run('<div @@myDirective(@switch (kind) { @default never; })></div>', directiveMetadata(properties))).toThrow('@@myDirective on <div> is missing the following required properties:\n ● visible');
    });
  });

  it('type-checks the directives applied inside a conditional binding of a native element', () => {
    const lines = run('<div @if (cond()) { title="{heading}" @@myDirective(display="{mode}") } @else { @@myDirective(display="none") }></div>', directiveMetadata({ display: properties.display }));

    expect(text(lines)).toEqual([
      'if (root.cond()) {',
      '  root.heading;',
      '  {',
      '    (root.mode) satisfies \'block\' | \'none\';',
      '  }',
      '}',
      'else {',
      '  \'none\' satisfies \'block\' | \'none\';',
      '}'
    ]);
  });

  it('type-checks the directives applied inside a conditional binding of a custom element', () => {
    const component = metadata({ title: new ComponentPropertyMetadata('title', 'string') });
    const lines = run('<my-el @if (cond()) { @if (inner) { @@myDirective(display="{mode}") } }></my-el>', component, directiveMetadata({ display: properties.display }));

    expect(text(lines)).toEqual([
      'if (root.cond()) {',
      '  if (root.inner) {',
      '    {',
      '      (root.mode) satisfies \'block\' | \'none\';',
      '    }',
      '  }',
      '}'
    ]);
  });

  it('throws when a directive applied inside a conditional binding is not imported', () => {
    expect(() => run('<div @if (cond()) { @@myDirective }></div>')).toThrow('@@myDirective selector is not associated to any Directive imported in the template');
  });
});

describe('typeCheckElement, the element of a directive', () => {
  const check = (template: string, ...imports: Array<ComponentMetadata | DirectiveMetadata>) => {
    const context = new TypeCheckContext();
    context.addImport(...imports);
    context.addCustomElementPatterns('ui-*');
    return typeCheckElement(parse(template), processNode, context).filter(checksElement);
  };
  const expected = (directive: string) => `satisfies ${directive} extends { element: infer Type } ? globalThis.HTMLElement extends Type ? unknown : Type : unknown;`;
  const generic = <Metadata extends ComponentMetadata | DirectiveMetadata>(owner: Metadata) => ({ ...owner, typeParameters: [{ name: 'A' }, { name: 'B' }] }) as Metadata;

  it('is checked against the type the directive is written for, on the selector of the directive', () => {
    const [written] = check('<input @@myDirective />', directiveMetadata({}));

    expect(written.text).toBe(`(null! as (globalThis.HTMLElementTagNameMap extends { 'input': infer Type } ? Type : globalThis.HTMLElement)) ${expected('import(\'/src/my.directive\').MyDirective')}`);
    expect(written.mappings).toEqual([expect.objectContaining({ original: { start: 9, end: 20 } })]);
  });

  it('is the class of a component, any standing for the type parameters', () => {
    const [written] = check('<my-el @@myDirective></my-el>', generic(metadata({})), generic(directiveMetadata({})));

    expect(written.text).toBe(`(null! as import('/src/my-el').MyEl<any, any>) ${expected('import(\'/src/my.directive\').MyDirective<any, any>')}`);
  });

  it('is not checked when its type is not known, nor for a structural directive', () => {
    expect(check('<ui-field @@myDirective></ui-field>', directiveMetadata({}))).toEqual([]);
    expect(check('<p *myDirective></p>', directiveMetadata({}))).toEqual([]);
  });
});

describe('typeCheckElement structural directives', () => {
  const properties = {
    role: new ComponentPropertyMetadata('role', '\'admin\' | \'user\'', { required: true }),
    level: new ComponentPropertyMetadata('level', 'number')
  };

  it('type-checks structural directive properties after the directives, then processes children', () => {
    const directive = { ...directiveMetadata({ display: new ComponentPropertyMetadata('display', 'string') }), selector: 'other' } as DirectiveMetadata;
    const lines = run('<div *myDirective(role="admin" level="{count()}") @@other(display="{mode}")><span></span></div>', directiveMetadata(properties), directive);

    expect(text(lines)).toEqual([
      '{',
      '  (root.mode) satisfies string;',
      '}',
      '\'admin\' satisfies \'admin\' | \'user\';',
      '{',
      '  (root.count()) satisfies number;',
      '}',
      'child;'
    ]);
  });

  it('accepts a structural directive declared without bindings', () => {
    expect(text(run('<div *myDirective></div>', directiveMetadata({})))).toEqual([]);
  });

  describe('content', () => {
    const processChild: ProcessNode = (child, context) => typeCheckElement(child as ElementNode, processChild, context);
    const runTree = (template: string) => {
      const context = new TypeCheckContext();
      context.strictEvents = false;
      context.addImport(directiveMetadata({}));
      return text(typeCheckElement(parse(template), processChild, context));
    };

    it('type-checks the content in a block of its own, declaring the element refs of the content first', () => {
      expect(runTree('<div *myDirective><input #field (input)="save(field.value)" /></div>')).toEqual([
        '{',
        '  let field!: (globalThis.HTMLElementTagNameMap extends { \'input\': infer Type } ? Type : globalThis.HTMLElement);',
        '  root.save(field.value);',
        '}'
      ]);
    });

    it('writes no block for a content declaring no element ref', () => {
      expect(runTree('<div @if (cond()) { *myDirective }><span title="{a}"></span></div>')).toEqual([
        'if (root.cond()) {',
        '}',
        'root.a;'
      ]);
    });
  });

  it('throws when the structural directive is not imported', () => {
    expect(() => run('<div *myDirective></div>')).toThrow('*myDirective selector is not associated to any Directive imported in the template');
  });

  it('throws for an unknown property', () => {
    expect(() => run('<div *myDirective(other="x")></div>', directiveMetadata({}))).toThrow('Unknown property "other" on *myDirective (MyDirective has no @Property with this name).');
  });

  it('throws when required properties are missing', () => {
    expect(() => run('<div *myDirective(level="{1}")></div>', directiveMetadata(properties))).toThrow('*myDirective on <div> is missing the following required properties:\n ● role');
  });

  it.each([
    ['a native element', '<div @if (cond()) { *myDirective(role="admin") } @else { @if (inner) { *myDirective(role="{current}") } }></div>'],
    ['a custom element', '<my-el @if (cond()) { *myDirective(role="admin") } @else { @if (inner) { *myDirective(role="{current}") } }></my-el>']
  ])('type-checks the structural directives applied inside a conditional binding of %s', (_description, template) => {
    const lines = run(template, metadata({}), directiveMetadata(properties));

    expect(text(lines)).toEqual([
      'if (root.cond()) {',
      '  \'admin\' satisfies \'admin\' | \'user\';',
      '}',
      'else {',
      '  if (root.inner) {',
      '    {',
      '      (root.current) satisfies \'admin\' | \'user\';',
      '    }',
      '  }',
      '}'
    ]);
  });

  describe('fine mappings', () => {
    const at = (template: string, text: string, from = 0) => ({ start: template.indexOf(text, from), end: template.indexOf(text, from) + text.length });

    it('maps the handler, the arguments and the name of a native event', () => {
      const template = '<div (click)="cart.save(item, $event)"></div>';
      const [, declaration, call] = run(template);

      expect(call.text).toBe('  root.cart.save(root.item, $event);');
      expect(call.mappings).toContainEqual({ columnStart: 7, columnEnd: 16, original: at(template, 'cart.save') });
      expect(call.mappings).toContainEqual({ columnStart: 22, columnEnd: 26, original: at(template, 'item') });
      expect(call.mappings).toContainEqual({ columnStart: 28, columnEnd: 34, original: at(template, '$event') });
      // The event name quoted in the type of $event
      expect(declaration.mappings).toContainEqual({ columnStart: 58, columnEnd: 63, original: at(template, 'click') });
    });

    it('resolves the keys of a handler as the generated code does, mapping each name read', () => {
      const template = '<div (click)="handlers[kind]()"></div>';
      const [call] = run(template);

      expect(call.text).toBe('root.handlers[root.kind]();');
      expect(call.mappings).toContainEqual({ columnStart: 0, columnEnd: 24, original: at(template, 'handlers[kind]') });
      expect(call.mappings).toContainEqual({ columnStart: 19, columnEnd: 23, original: at(template, 'kind') });
    });

    it('reads on root the head of a handler calling a method on what other calls return, a global too, mapping each name', () => {
      const template = '<div (click)="find(kind).go()" (focus)="getSelection().empty()"></div>';
      const [call, selection] = run(template);

      expect(call.text).toBe('root.find(root.kind).go();');
      expect(call.mappings).toContainEqual({ columnStart: 15, columnEnd: 19, original: at(template, 'kind') });
      expect(call.mappings).toContainEqual({ columnStart: 21, columnEnd: 23, original: at(template, 'go') });
      expect(selection.text).toBe('root.getSelection().empty();');
    });

    it('calls the method of a signal an @if narrows on the constant holding its value, the signal read before the whole call', () => {
      const template = '<div @if (menu()) { (click)="menu().close(kind)" }></div>';
      const call = run(template).find(({ text }) => text.includes('close'))!;
      const start = call.text.indexOf('(root.menu()');

      expect(call.text.slice(start)).toMatch(/^\(root\.menu\(\), __if\d+_menu\.close\(root\.kind\)\);$/);
      const method = call.text.indexOf('close');
      expect(call.mappings).toContainEqual({ columnStart: method, columnEnd: method + 5, original: at(template, 'close') });
      expect(call.mappings).toContainEqual({ columnStart: start, columnEnd: method + 5, original: at(template, 'menu().close') });
    });

    it('reads on root a handler named like a reserved word, resolving its keys, mapping it, its head and each name read, not its receiver', () => {
      const template = '<div (click)="delete[kind]()"></div>';
      const [call] = run(template);

      expect(call.text).toBe('root.delete[root.kind]();');
      expect(call.mappings).toEqual([
        { columnStart: 0, columnEnd: 25, original: at(template, '(click)="delete[kind]()"') },
        { columnStart: 5, columnEnd: 22, original: at(template, 'delete[kind]') },
        { columnStart: 5, columnEnd: 11, original: at(template, 'delete') },
        { columnStart: 11, columnEnd: 12, original: at(template, '[') },
        { columnStart: 17, columnEnd: 21, original: at(template, 'kind') },
        { columnStart: 12, columnEnd: 21, original: at(template, 'kind') },
        { columnStart: 21, columnEnd: 22, original: at(template, ']') },
        { columnStart: 5, columnEnd: 22, original: at(template, 'delete[kind]') }
      ]);
    });

    it('maps one to one the members before the first key of a handler named like a reserved word', () => {
      const template = '<div (click)="delete.items[kind]()"></div>';
      const [call] = run(template);

      expect(call.text).toBe('root.delete.items[root.kind]();');
      expect(call.mappings).toContainEqual({ columnStart: 5, columnEnd: 17, original: at(template, 'delete.items') });
    });

    it('reads on root a handler named like a reserved word asserted non-null, mapping its head', () => {
      const template = '<div (click)="delete!.run()"></div>';
      const [call] = run(template);

      expect(call.text).toBe('root.delete!.run();');
      expect(call.mappings).toContainEqual({ columnStart: 5, columnEnd: 16, original: at(template, 'delete!.run') });
    });

    it('reads on the component a handler named like a global, a member inherited from the element shadowing it or not', () => {
      const createContext = (...shadowingMembers: string[]) => {
        const context = new TypeCheckContext();
        context.strictEvents = false;
        shadowingMembers.forEach(name => context.addShadowingMember(name));
        return context;
      };
      const context = createContext('focus');
      const call = (template: string, typeCheckContext = createContext()) => typeCheckElement(parse(template), processNode, typeCheckContext)[0].text;

      expect(call('<div (click)="focus()"></div>', context)).toBe('root.focus();');
      expect(call('<div (click)="focus()"></div>')).toBe('root.focus();');
      expect(call('<div (click)="console.log(title)"></div>')).toBe('root.console.log(root.title);');
    });

    it('maps a handler named like a global onto its name, past the receiver', () => {
      const template = '<div (click)="alert(1)"></div>';
      const [call] = run(template);

      expect(call.mappings).toContainEqual({ columnStart: 5, columnEnd: 10, original: at(template, 'alert') });
    });

    it('types a key event by its event, mapping the event onto the beginning of its name', () => {
      const template = '<input (keydown.enter)="save($event.key)" />';
      const [, declaration] = run(template);

      expect(declaration.text).toBe('  let $event!: (globalThis.HTMLElementEventMap extends { \'keydown\': infer Event } ? Event : globalThis.Event);');
      expect(declaration.mappings).toContainEqual({ columnStart: 58, columnEnd: 65, original: at(template, 'keydown') });
    });

    it('casts the arguments of an event, each type written as is and mapped onto the template', () => {
      const template = '<div (click)="pick($event as MouseEvent, row(), size as Map<string, number>)"></div>';
      const [, , call] = run(template);

      expect(call.text).toBe('  root.pick((($event) as MouseEvent), root.row(), ((root.size) as Map<string, number>));');
      expect(call.mappings).toContainEqual({ columnStart: 14, columnEnd: 20, original: at(template, '$event') });
      expect(call.mappings).toContainEqual({ columnStart: 25, columnEnd: 35, original: at(template, 'MouseEvent') });
      expect(call.mappings).toContainEqual({ columnStart: 57, columnEnd: 61, original: at(template, 'size') });
      expect(call.mappings).toContainEqual({ columnStart: 66, columnEnd: 85, original: at(template, 'Map<string, number>') });
    });

    it('casts the values bound to the attributes and to the properties of a component, and the toggled classes', () => {
      const native = run('<div title="{heading as string}" class.on="{on as boolean}"></div>');
      const template = '<my-el label="{caption() as Label}"></my-el>';
      const [, property] = run(template, metadata({ label: new ComponentPropertyMetadata('label', 'string') }));

      expect(text(native)).toEqual(['((root.heading) as string);', '((root.on) as boolean);']);
      expect(property.text).toBe('  (((root.caption()) as Label)) satisfies string;');
      expect(property.mappings).toContainEqual({ columnStart: 24, columnEnd: 29, original: at(template, 'Label') });
    });

    it('maps the check of the name of a native event bound on a component and not passed $event onto the binding and its name', () => {
      const template = '<my-el (clik)="f()"></my-el>';
      const [check] = runStrict(template, metadata({}));

      expect(check.text).toBe('\'clik\' satisfies keyof globalThis.HTMLElementEventMap;');
      expect(check.mappings).toContainEqual({ columnStart: 0, columnEnd: 54, original: { start: template.indexOf('(clik)'), end: template.indexOf('></my-el>') } });
      expect(check.mappings).toContainEqual({ columnStart: 1, columnEnd: 5, original: at(template, 'clik') });
    });

    it('maps the expressions bound to the properties of a component and the conditions of the conditional bindings', () => {
      const template = '<my-el label="{title}" @if (shown) { size="{big}" } @switch (kind) { @case (1) { tone="{small}" } }></my-el>';
      const lines = run(template, metadata({ label: new ComponentPropertyMetadata('label', 'string'), size: new ComponentPropertyMetadata('size', 'number'), tone: new ComponentPropertyMetadata('tone', 'string') }));
      const lineOf = (text: string) => lines.find(line => line.text.includes(text))!;

      expect(lineOf('root.title').mappings).toContainEqual({ columnStart: 8, columnEnd: 13, original: at(template, 'title') });
      expect(lineOf('if (root.shown)').mappings).toContainEqual({ columnStart: 9, columnEnd: 14, original: at(template, 'shown') });
      expect(lineOf('switch (root.kind)').mappings).toContainEqual({ columnStart: 13, columnEnd: 17, original: at(template, 'kind') });
      expect(lineOf('case 1:').mappings).toEqual([{ columnStart: 7, columnEnd: 8, original: { start: template.indexOf('(1)') + 1, end: template.indexOf('(1)') + 2 } }]);
    });
  });
});

describe('typeCheckElement generic directives', () => {
  const owner = 'import(\'/src/my.directive\').MyDirective';

  /**
   * A directive whose property `items` and event `picked` are typed through its class instantiated with its type parameters,
   * as the metadata extraction writes them.
   */
  const genericDirective = (typeParameters: Array<[name: string, hasDefault?: boolean]> = [['T'], ['U']]) => {
    const instantiated = `${owner}<${typeParameters.map(([name]) => name).join(', ')}>`;
    return {
      ...directiveMetadata({ items: new ComponentPropertyMetadata('items', `ReturnType<${instantiated}['items']>`) }, { picked: `${instantiated}['picked']` }),
      typeParameters: typeParameters.map(([name, hasDefault = false]) => ({ name, hasDefault })),
      modulePath: '/src/my.directive.ts'
    } as unknown as DirectiveMetadata;
  };

  it('instantiates the class with the type arguments of the template around the checks of the directive, and reads the types of its bindings through it', () => {
    const lines = run('<div @@myDirective<string, Map<string, number>>(items="{names}" (picked)="onPick($event)")></div>', genericDirective());

    expect(text(lines)).toEqual([
      '{',
      `  type __Instance = ${owner}<string, Map<string, number>>;`,
      '  {',
      '    (root.names) satisfies ReturnType<__Instance[\'items\']>;',
      '  }',
      '  {',
      '    let $event!: globalThis.CustomEvent<__Instance[\'picked\']>;',
      '    root.onPick($event);',
      '  }',
      '}'
    ]);
  });

  it('maps the type arguments, and the instantiation of the class, onto the template', () => {
    const template = '<div @@myDirective<string, number>(items="{names}")></div>';
    const lines = run(template, genericDirective());

    expect(lines[1].mappings!.map(({ original }) => template.slice(original.start, original.end))).toEqual(['string, number', 'string', 'number']);
  });

  it('writes a type argument naming a type the template imports like the type parameter as is, without a circular alias', () => {
    const lines = text(run('<div @@myDirective<T>(items="{names}")></div>', genericDirective([['T'], ['U', true]])));

    expect(lines[1]).toBe(`  type __Instance = ${owner}<T>;`);
  });

  it('infers nothing when the template passes type arguments: the class is instantiated with them only, as TypeScript does for a call', () => {
    const lines = text(run('<div @@myDirective<string>(items="{names}")></div>', genericDirective([['T'], ['U', true]])));

    // The type parameters left out take their default type, or are reported by TypeScript when they have none
    expect(lines.slice(0, 2)).toEqual(['{', `  type __Instance = ${owner}<string>;`]);
    expect(lines.some(entry => entry.includes('__probe'))).toBe(false);
  });

  it('maps the value of the call inferring the type parameters, and the instantiation of the class when there are no type arguments, onto the template', () => {
    const template = '<div @@myDirective(items="{names}")></div>';
    const lines = run(template, genericDirective());

    const mappings = lines.flatMap(({ mappings: lineMappings }) => lineMappings ?? []);
    expect(mappings.map(({ original }) => template.slice(original.start, original.end))).toEqual(expect.arrayContaining(['names', 'myDirective']));
  });

  it('infers from every bound property whose type is read from its accessor', () => {
    const metadata = genericDirective();
    metadata.properties.set('other', new ComponentPropertyMetadata('other', `ReturnType<${owner}<T, U>['other']>`));
    const lines = text(run('<div @@myDirective(items="{names}" other="{count}")></div>', metadata));

    expect(lines).toContain(`  function __probe<P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>, value1: ReturnType<${owner}<P0, P1>['other']>): [P0, P1] { return null!; }`);
    expect(lines).toContain('  const __probed = __probe((root.names), (root.count));');
  });

  it('infers from a literal value as a string', () => {
    const literal = text(run('<div @@myDirective(items="abc")></div>', genericDirective()));

    expect(literal).toContain('  const __probed = __probe(\'\' as string);');
  });

  it('infers from every property bound, and leaves the type parameters without a value to their default type', () => {
    const metadata = genericDirective([['T'], ['U', true]]);
    const instantiated = text(run('<div @@myDirective(items="{names}")></div>', metadata)).find(entry => entry.includes('type __Instance'));

    // The default type is the one of the class instantiated without it, when nothing is inferred for it
    expect(instantiated).toBe(`  type __Instance = unknown[] extends __Probed[1][] ? ${owner}<unknown[] extends __Probed[0][] ? any : __Probed[0]> : ${owner}<unknown[] extends __Probed[0][] ? any : __Probed[0], unknown[] extends __Probed[1][] ? never : __Probed[1]>;`);
  });

  it('ends the type arguments with the last type parameter with a default type a type is inferred for', () => {
    const instantiated = text(run('<div @@myDirective(items="{names}")></div>', genericDirective([['T', true], ['U', true]]))).find(entry => entry.includes('type __Instance'));

    expect(instantiated).toBe(`  type __Instance = unknown[] extends __Probed[1][] ? unknown[] extends __Probed[0][] ? ${owner} : ${owner}<unknown[] extends __Probed[0][] ? never : __Probed[0]> : ${owner}<unknown[] extends __Probed[1][] ? never : unknown[] extends __Probed[0][] ? any : __Probed[0], unknown[] extends __Probed[1][] ? never : __Probed[1]>;`);
  });

  it('instantiates a directive that binds nothing to infer from with the default types, or any, without declaring anything', () => {
    expect(text(run('<div @@myDirective((picked)="onPick($event)")></div>', genericDirective([['T', true], ['U', true]])))).toEqual([
      '{',
      `  let $event!: globalThis.CustomEvent<${owner}['picked']>;`,
      '  root.onPick($event);',
      '}'
    ]);
    expect(text(run('<div @@myDirective((picked)="onPick($event)")></div>', genericDirective([['T'], ['U', true]])))).toContain(`  let $event!: globalThis.CustomEvent<${owner}<any>['picked']>;`);
    expect(text(run('<div @@myDirective((picked)="onPick($event)")></div>', genericDirective()))).toContain(`  let $event!: globalThis.CustomEvent<${owner}<any, any>['picked']>;`);
  });

  it('does not infer from a property whose type is not read from its accessor', () => {
    const metadata = genericDirective();
    metadata.properties.set('items', new ComponentPropertyMetadata('items', 'any'));

    expect(text(run('<div @@myDirective(items="{names}" (picked)="onPick($event)")></div>', metadata)).some(entry => entry.includes('__probe'))).toBe(false);
  });

  it('instantiates the class of a structural directive with its type arguments', () => {
    const lines = run('<div *myDirective<string>(items="{names}")></div>', genericDirective([['T']]));

    expect(text(lines).slice(0, 2)).toEqual(['{', `  type __Instance = ${owner}<string>;`]);
  });

  it('throws for type arguments on a directive that is not generic', () => {
    expect(() => run('<div @@myDirective<string>(display="x")></div>', directiveMetadata({ display: new ComponentPropertyMetadata('display', 'string') }))).toThrow('@@myDirective declares type arguments, but MyDirective is not generic.');
  });

  it('throws for more type arguments than the directive has type parameters', () => {
    expect(() => run('<div @@myDirective<string, number, boolean>(items="{names}")></div>', genericDirective())).toThrow('@@myDirective declares 3 type arguments, but MyDirective has 2 type parameters (T, U).');
  });
});

describe('typeCheckElement generic components', () => {
  const owner = 'import(\'/src/my.xd.component\').MyEl';

  /**
   * A component whose property `items` and event `picked` are typed through its class instantiated with its type
   * parameters, as the metadata extraction writes them.
   */
  const genericComponent = (typeParameters: Array<[name: string, hasDefault?: boolean, flag?: 'isConst' | 'isConstrained']> = [['T'], ['U']]) => {
    const instantiated = `${owner}<${typeParameters.map(([name]) => name).join(', ')}>`;
    return {
      ...metadata({ items: new ComponentPropertyMetadata('items', `ReturnType<${instantiated}['items']>`) }, { picked: `${instantiated}['picked']` }),
      typeParameters: typeParameters.map(([name, hasDefault = false, flag]) => flag ? { name, hasDefault, [flag]: true } : { name, hasDefault }),
      modulePath: '/src/my.xd.component.ts'
    } as unknown as ComponentMetadata;
  };

  it('infers the type parameters from the values bound to the properties, and reads the types of the bindings through the class instantiated with them', () => {
    expect(text(run('<my-el items="{names}" (picked)="onPick($event)"></my-el>', genericComponent()))).toEqual([
      '{',
      '  // @ts-ignore',
      `  function __probe<P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
      '  // @ts-ignore',
      '  const __probed = __probe((root.names));',
      '  type __Probed = typeof __probed;',
      `  type __Instance = ${owner}<unknown[] extends __Probed[0][] ? any : __Probed[0], unknown[] extends __Probed[1][] ? any : __Probed[1]>;`,
      '  {',
      '    (root.names) satisfies ReturnType<__Instance[\'items\']>;',
      '  }',
      '  {',
      '    let $event!: globalThis.CustomEvent<__Instance[\'picked\']>;',
      '    root.onPick($event);',
      '  }',
      '}'
    ]);
  });

  it('infers a static value as a string, or as its literal when a type parameter is const', () => {
    const probe = (component: ComponentMetadata) => text(run('<my-el items="a\'b"></my-el>', component)).slice(0, 5);

    expect(probe(genericComponent())).toEqual([
      '{',
      '  // @ts-ignore',
      `  function __probe<P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
      '  // @ts-ignore',
      '  const __probed = __probe(\'\' as string);'
    ]);
    expect(probe(genericComponent([['T', false, 'isConst'], ['U']]))).toEqual([
      '{',
      '  // @ts-ignore',
      `  function __probe<const P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
      '  // @ts-ignore',
      '  const __probed = __probe(\'a\\\'b\');'
    ]);
    // As one with a constraint, which may be made of literals: every type satisfies the one written here
    expect(probe(genericComponent([['T', false, 'isConstrained'], ['U']])).slice(2, 5)).toEqual([
      `  function __probe<P0 extends string | {} | null | undefined = unknown, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
      '  // @ts-ignore',
      '  const __probed = __probe(\'a\\\'b\');'
    ]);
  });

  it('infers the type parameters from the values bound in the branches of conditional bindings, chosen as they are', () => {
    const probed = (bindings: string, component: ComponentMetadata) => text(run(`<my-el ${bindings}></my-el>`, component)).find(entry => entry.includes('const __probed'));

    expect(probed('@if (a) { (picked)="onPick($event)" @switch (c) { @case (1) { items="{ b }" title="{ d }" } } } @else { items="y" }', genericComponent())).toBe('  const __probed = __probe((() => { if (root.a) { switch (root.c) { case 1: return (root.b); break; } } else { return \'\' as string; } throw 0; })());');
    expect(probed('@if (a) { items="x" }', genericComponent([['T', false, 'isConst'], ['U']]))).toBe('  const __probed = __probe((() => { if (root.a) { return \'x\'; } throw 0; })());');
    expect(probed('@if (a) { title="{ b }" }', genericComponent())).toBeUndefined();
  });

  describe('type-checked', () => {
    const files = {
      'list.ts': `import { Directive, Event, Property, Query, WebComponent, CustomElement, BaseDirective, type InputSignal, type Output } from '@xaendar/core';
type TemplateRef<Params extends unknown[]> = { readonly params: Params };
@WebComponent({ selector: 'my-list', templateUrl: './list.html' })
export class List<Item extends { id: number }> extends CustomElement {
  @Property([]) public accessor items!: InputSignal<readonly Item[]>;
  @Property() public accessor selected!: InputSignal<Item>;
  @Event() public accessor picked!: Output<Item>;
}
@Directive({ selector: 'list' })
export class ListDirective<Item extends { id: number }> extends BaseDirective {
  @Property([]) public accessor items!: InputSignal<readonly Item[]>;
  @Event() public accessor picked!: Output<Item>;
}
@WebComponent({ selector: 'my-select', templateUrl: './select.html' })
export class Select<Row, Key extends keyof Row = keyof Row, Size extends 'small' | 'large' = 'small'> extends CustomElement {
  @Property([]) public accessor rows!: InputSignal<readonly Row[]>;
  @Property() public accessor by!: InputSignal<Key | undefined>;
  @Property() public accessor size!: InputSignal<Size | undefined>;
  @Event() public accessor sorted!: Output<Row[Key]>;
  @Event() public accessor resized!: Output<Size>;
}
@WebComponent({ selector: 'my-kinds', templateUrl: './kinds.html' })
export class Kinds<Shape extends { kind: string }, Kind extends Shape['kind'] = Shape['kind']> extends CustomElement {
  @Property([]) public accessor shapes!: InputSignal<readonly Shape[]>;
  @Property() public accessor only!: InputSignal<Kind | undefined>;
}`
    };
    const members = `
      users!: import('@xaendar/core').InputSignal<{ id: number, name: string }[] | null>;
      order!: import('@xaendar/core').InputSignal<{ user: { id: number, name: string } | null } | null>;
      names: string[] = [];
      mode!: 'users' | 'none';
      onName!: (name: string) => void;
      onSmall!: (size: 'small') => void;
      pair!: ({ left: number } | { right: number })[];
      shapes!: ({ kind: 'circle' } | { kind: 'square' })[];
    `;
    const check = async (template: string) => {
      const source = `@import { Kinds, List, ListDirective, Select } from './list';\n${template}`;
      return (await checkWith([], source, { files, members })).diagnostics.map(({ message, span }) => [message.split('\n')[0], span && source.slice(span.start, span.end)]);
    };

    it.each([
      ['a value narrowed by its branch', '<my-list @if (users()) { items="{ users() }" } (picked)="onName($event.detail.name)"></my-list>'],
      ['a member narrowed by its branch', '<my-list @if (order()?.user) { selected="{ order().user }" } (picked)="onName($event.detail.name)"></my-list>'],
      ['a value in a @switch', '<my-list @switch (mode) { @case (\'users\') { items="{ users() ?? [] }" } } (picked)="onName($event.detail.name)"></my-list>'],
      ['a member narrowed by an @if around the element', '@if (order()?.user) { <my-list selected="{ order().user }" (picked)="onName($event.detail.name)"></my-list> }'],
      ['a value given to a directive', '<p @@list(@if (users()) { items="{ users() }" } (picked)="onName($event.detail.name)")></p>']
    ])('accepts %s, its type given to the rest of the element', async (_case, template) => {
      expect(await check(template)).toEqual([]);
    });

    it.each([
      ['a choice between literals', '<my-select rows="{ users()! }" by="{ mode === \'none\' ? \'id\' : \'name\' }"></my-select>'],
      ['a literal, telling the type of an event', '<my-select rows="{ users()! }" by="{ \'name\' }" (sorted)="onName($event.detail)"></my-select>'],
      ['a static value', '<my-select rows="{ users()! }" by="name" (sorted)="onName($event.detail)"></my-select>'],
      ['a static value in a branch', '<my-select rows="{ users()! }" @if (mode === \'none\') { by="name" } @else { by="{ \'id\' }" }></my-select>'],
      ['a choice between the literals of a member', '<my-kinds shapes="{ shapes }" only="{ mode === \'none\' ? \'circle\' : \'square\' }"></my-kinds>'],
      ['none, the others taking their default types', '<my-select rows="{ users()! }" by="name" (resized)="onSmall($event.detail)"></my-select>'],
      ['a value, none given to the one before it', '<my-select rows="{ users()! }" size="small" (resized)="onSmall($event.detail)"></my-select>']
    ])('accepts for a type parameter with a constraint %s', async (_case, template) => {
      expect(await check(template)).toEqual([]);
    });

    it('accepts no value for a type parameter whose constraint is never for the types inferred, giving it its default type', async () => {
      expect(await check('<my-select rows="{ pair }"></my-select><my-kinds shapes="{ [] }"></my-kinds>')).toEqual([]);
    });

    it('reports a literal that does not satisfy the constraint', async () => {
      expect(await check('<my-select rows="{ users()! }" by="age"></my-select>')).toEqual([[expect.stringContaining('does not satisfy the constraint'), 'my-select']]);
    });

    it.each([
      ['a value', '<my-list items="{ // rows\n users()!\n .concat(nope) }"></my-list>'],
      ['a value in a branch', '<my-list @if (mode) { items="{ // rows\n users()!\n .concat(nope) }" }></my-list>'],
      ['the condition of a branch', '<my-list @if (mode // of the list\n && nope) { items="{ users()! }" }></my-list>']
    ])('reports once an error in %s written on several lines', async (_case, template) => {
      expect(await check(template)).toEqual([['Property \'nope\' does not exist on type \'Component\'.', 'nope']]);
    });

    it('reports a value that does not satisfy the constraint, and an event of another type, as bound directly', async () => {
      for (const bind of [(value: string) => `items="{ ${value} }"`, (value: string) => `@if (${value}) { items="{ ${value} }" }`]) {
        expect(await check(`<my-list ${bind('names')}></my-list>`)).toEqual([['Type \'string\' does not satisfy the constraint \'{ id: number; }\'.', 'my-list']]);
        expect(await check(`<my-list ${bind('users()!')} (picked)="onName($event.detail)"></my-list>`)).toEqual([[expect.stringContaining('is not assignable to parameter of type \'string\''), '$event.detail']]);
        expect(await check(`<p @@list(${bind('users()!')} (picked)="onName($event.detail)")></p>`)).toEqual([[expect.stringContaining('is not assignable to parameter of type \'string\''), '$event.detail']]);
      }
    });
  });

  it('gives the probe no static value bound to an @Attribute input, which the component converts', () => {
    const component = genericComponent([['T', false, 'isConst'], ['U']]);
    const pager = {
      ...component,
      properties: new Map([...component.properties, ['page', new ComponentPropertyMetadata('page', `ReturnType<${owner}<T, U>['page']>`, { attribute: 'page' })]])
    } as ComponentMetadata;
    const lines = (template: string) => text(run(template, pager));

    expect(lines('<my-el page="3" items="{names}"></my-el>').slice(0, 5)).toEqual([
      '{',
      '  // @ts-ignore',
      `  function __probe<const P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
      '  // @ts-ignore',
      '  const __probed = __probe((root.names));'
    ]);
    expect(lines('<my-el page="3"></my-el>').some(entry => entry.includes('__probe'))).toBe(false);
    // A value bound with an expression is no attribute: the component receives it as it is
    expect(lines('<my-el page="{size}"></my-el>')).toContain('  const __probed = __probe((root.size));');
  });

  it('maps the instantiation of the class onto the tag name of the element, where a type that does not satisfy a constraint is reported', () => {
    const template = '<my-el items="{names}"></my-el>';
    const mappings = run(template, genericComponent()).flatMap(({ mappings: lineMappings }) => lineMappings ?? []);

    expect(mappings.map(({ original }) => template.slice(original.start, original.end))).toEqual(expect.arrayContaining(['names', 'my-el']));
  });

  it('instantiates a component that binds nothing to infer from with the default types, or any, without declaring anything', () => {
    expect(text(run('<my-el (picked)="onPick($event)"></my-el>', genericComponent([['T', true], ['U', true]])))).toEqual([
      '{',
      `  let $event!: globalThis.CustomEvent<${owner}['picked']>;`,
      '  root.onPick($event);',
      '}'
    ]);
  });

  it('instantiates the class with the type arguments of the element, each one mapped onto the template', () => {
    const template = '<my-el(string, Map<string, number>) items="{names}"></my-el>';
    const lines = run(template, genericComponent());

    expect(text(lines)).toEqual([
      '{',
      `  type __Instance = ${owner}<string, Map<string, number>>;`,
      '  {',
      '    (root.names) satisfies ReturnType<__Instance[\'items\']>;',
      '  }',
      '}'
    ]);
    // The instantiation is mapped onto all the type arguments, and each one onto its own span, where a type that doesn't satisfy a constraint is reported
    expect(lines[1].mappings!.map(({ original }) => template.slice(original.start, original.end))).toEqual(['string, Map<string, number>', 'string', 'Map<string, number>']);
    expect(lines[1].mappings![2]).toMatchObject({ columnStart: lines[1].text.indexOf('Map'), columnEnd: lines[1].text.lastIndexOf('>') });
  });

  it('infers nothing when the element declares type arguments, leaving the others to their default type', () => {
    const lines = text(run('<my-el(string) items="{names}"></my-el>', genericComponent([['T'], ['U', true]])));

    expect(lines.slice(0, 2)).toEqual(['{', `  type __Instance = ${owner}<string>;`]);
    expect(lines.some(entry => entry.includes('__probe'))).toBe(false);
  });

  describe('named by an element ref', () => {
    it('records the instantiation of a generic customized built-in element its is names', () => {
      const context = new TypeCheckContext();
      context.addImport(Object.assign(genericComponent([['T', true]]), { selector: 'copy-button', extends: 'button' }));

      typeCheckElement(parse('<button is="copy-button" #copy></button>'), processNode, context);

      expect(context.hasInstantiation(0)).toBe(true);
    });

    it('declares the instantiation in the scope of the variable, under names ending with the position of the element, and records it', () => {
      const context = new TypeCheckContext();
      context.addImport(genericComponent());

      expect(text(typeCheckElement(parse('<my-el #list items="{names}"></my-el>'), processNode, context))).toEqual([
        '// @ts-ignore',
        `function __probe0<P0, P1>(value0: ReturnType<${owner}<P0, P1>['items']>): [P0, P1] { return null!; }`,
        '// @ts-ignore',
        'const __probed0 = __probe0((root.names));',
        'type __Probed0 = typeof __probed0;',
        `type __Instance0 = ${owner}<unknown[] extends __Probed0[0][] ? any : __Probed0[0], unknown[] extends __Probed0[1][] ? any : __Probed0[1]>;`,
        '{',
        '  (root.names) satisfies ReturnType<__Instance0[\'items\']>;',
        '}'
      ]);
      expect(context.hasInstantiation(0)).toBe(true);
    });

    it('declares the instantiation with the type arguments of the element, or with nothing to infer, in the scope of the variable', () => {
      expect(text(run('<my-el(string) #list items="{names}"></my-el>', genericComponent([['T'], ['U', true]])))[0]).toBe(`type __Instance0 = ${owner}<string>;`);
      expect(text(run('<my-el #list (picked)="onPick($event)"></my-el>', genericComponent([['T', true], ['U', true]])))).toEqual([
        `type __Instance0 = ${owner};`,
        '{',
        '  let $event!: globalThis.CustomEvent<__Instance0[\'picked\']>;',
        '  root.onPick($event);',
        '}'
      ]);
    });

    it('records no instantiation for an element failing type-checking, nor for a component that is not generic', () => {
      const context = new TypeCheckContext();
      const required = genericComponent();
      required.properties.set('label', new ComponentPropertyMetadata('label', 'string', { required: true }));
      context.addImport(required);

      expect(() => typeCheckElement(parse('<my-el #list items="{names}"></my-el>'), processNode, context)).toThrow('my-el is missing the following required properties');
      expect(context.hasInstantiation(0)).toBe(false);

      const plainContext = new TypeCheckContext();
      plainContext.addImport(metadata({}));
      typeCheckElement(parse('<my-el #card></my-el>'), processNode, plainContext);
      expect(plainContext.hasInstantiation(0)).toBe(false);
    });
  });

  it('throws for type arguments on a component that is not generic', () => {
    expect(() => run('<my-el(string)></my-el>', metadata({}))).toThrow('<my-el> declares type arguments, but MyEl is not generic.');
  });

  it('throws for more type arguments than the type parameters of the component', () => {
    expect(() => run('<my-el(string, number, boolean)></my-el>', genericComponent())).toThrow('<my-el> declares 3 type arguments, but MyEl has 2 type parameters (T, U).');
  });

  it('throws for type arguments on a native element, or a custom element of another library', () => {
    expect(() => run('<div(string)></div>')).toThrow('<div> declares type arguments, but only a WebComponent imported in the template can declare them.');
    const foreignContext = new TypeCheckContext();
    foreignContext.addCustomElementPatterns('sl-*');
    expect(() => typeCheckElement(parse('<sl-button(string)></sl-button>'), processNode, foreignContext)).toThrow('<sl-button> declares type arguments, but only a WebComponent imported in the template can declare them.');
  });
});

describe('typeCheckElement content templates', () => {
  const owner = 'import(\'/src/my.xd.component\').MyEl';
  const processTemplates: ProcessNode = node => node.type === ASTNodeType.Template ? [{ text: 'template;' }] : [{ text: 'child;' }];

  /**
   * A component reading the content templates given, typed through its accessors as the metadata extraction writes them.
   */
  const reading = (templates: Record<string, ['optional' | 'required' | 'all', string?]>, extra: Partial<ComponentMetadata> = {}) => Object.assign(metadata({}), {
    contentTemplates: new Map(Object.entries(templates).map(([name, [kind, type = `(ReturnType<${owner}['${name}']> extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never)`]]) => [name, { kind, type }])),
    modulePath: '/src/my.xd.component.ts'
  }, extra) as ComponentMetadata;

  const check = (template: string, component: ComponentMetadata, context = new TypeCheckContext()) => {
    context.addImport(component);
    return typeCheckElement(parse(template), processTemplates, context);
  };

  it('declares the parameters the component expects of each template, then checks the template against them', () => {
    const template = '<my-el><template row(user: User)>…</template><p></p></my-el>';
    const context = new TypeCheckContext();
    const lines = check(template, reading({ row: ['optional'] }), context);

    expect(text(lines)).toEqual([
      `type __Expected7 = (ReturnType<${owner}['row']> extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never);`,
      'template;',
      'child;',
      '__template7 satisfies (...params: __Expected7) => void;'
    ]);
    expect(context.hasExpectedParameters(7)).toBe(true);
    // The check is reported on the name of the template
    expect(lines[3].mappings!.map(({ original }) => template.slice(original.start, original.end))).toEqual(['row']);
  });

  it('records the templates passed as content, and accepts static attributes on the ones the component reads all of', () => {
    const template = '<my-el><template column(row: Row) header="Name"></template><template column(row: Row)></template></my-el>';
    const context = new TypeCheckContext();
    check(template, reading({ column: ['all'] }), context);

    expect(context.isContentTemplate(template.indexOf('<template'))).toBe(true);
    expect(context.isContentTemplate(template.lastIndexOf('<template'))).toBe(true);
    expect(context.isContentTemplate(0)).toBe(false);
  });

  it('throws for static attributes on a template the component reads one of, pointing to the first one', () => {
    const template = '<my-el><template row(user: User) header="Name"></template></my-el>';
    expect(() => check(template, reading({ row: ['required'] }))).toThrow(expect.objectContaining({
      message: 'The attributes of the template "row" are read only by @Query.contentTemplateAll, while MyEl reads the template with @Query.contentTemplateRequired: remove them, or read the templates with @Query.contentTemplateAll',
      cause: expect.objectContaining({ start: template.indexOf('header') })
    }));
    expect(() => check(template, reading({ row: ['optional'] }))).toThrow('while MyEl reads the template with @Query.contentTemplate:');
  });

  it('checks nothing of a template whose query declares no type', () => {
    expect(text(check('<my-el><template row()></template></my-el>', reading({ row: ['optional', 'unknown[]'] })))).toEqual(['template;']);
  });

  it('checks nothing of a component of a compiled library whose manifest does not describe its content templates', () => {
    expect(text(check('<my-el><template any()></template></my-el>', Object.assign(metadata({}), { library: {} }) as unknown as ComponentMetadata))).toEqual(['template;']);
  });

  it('accepts a template under a name the component does not know when it may read templates the compiler cannot name, still checking the others', () => {
    expect(text(check('<my-el><template any()></template><template row()></template></my-el>', reading({ row: ['optional', 'unknown[]'] }, { unknownContentTemplates: true })))).toEqual(['template;', 'template;']);
    expect(text(check('<my-el><template any()></template></my-el>', Object.assign(metadata({}), { unknownContentTemplates: true }) as unknown as ComponentMetadata))).toEqual(['template;']);
    expect(() => check('<my-el></my-el>', reading({ row: ['required'] }, { unknownContentTemplates: true }))).toThrow('<my-el> is missing the content template "row"');
  });

  it('throws for a template the component does not read', () => {
    expect(() => check('<my-el><template rwo()></template></my-el>', reading({ row: ['optional'], empty: ['optional'] }))).toThrow('<my-el> reads no content template named "rwo": MyEl reads row, empty (@Query.contentTemplate)');
    expect(() => check('<my-el><template row()></template></my-el>', metadata({}))).toThrow('<my-el> reads no content template named "row": MyEl reads none (@Query.contentTemplate)');
  });

  it('throws for a template given twice under a name read once, and accepts it read by contentTemplateAll', () => {
    expect(() => check('<my-el><template row()></template><template row()></template></my-el>', reading({ row: ['optional'] }))).toThrow('<my-el> is given the template "row" more than once, while MyEl reads one: pass one, or read them all with @Query.contentTemplateAll');
    expect(text(check('<my-el><template column()></template><template column()></template></my-el>', reading({ column: ['all', 'unknown[]'] })))).toEqual(['template;', 'template;']);
  });

  it('throws for a required template missing', () => {
    expect(() => check('<my-el></my-el>', reading({ row: ['required'] }))).toThrow('<my-el> is missing the content template "row" MyEl requires (@Query.contentTemplateRequired): write <template row(…)> among its children');
    expect(text(check('<my-el><template row()></template></my-el>', reading({ row: ['required', 'unknown[]'] })))).toEqual(['template;']);
  });

  it('declares the instantiation of a generic component given templates flat, so that the parameters it expects name it', () => {
    const component = reading({ row: ['optional', `(ReturnType<${owner}<T>['row']> extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never)`] }, {
      typeParameters: [{ name: 'T', hasDefault: false }],
      properties: new Map([['items', new ComponentPropertyMetadata('items', `ReturnType<${owner}<T>['items']>`)]])
    });

    const template = '<my-el items="{rows}"><template row(item: Row)></template></my-el>';
    const start = template.indexOf('<template');
    const lines = text(check(template, component));

    expect(lines[0]).toBe('// @ts-ignore');
    expect(lines).toContain(`type __Instance0 = ${owner}<unknown[] extends __Probed0[0][] ? any : __Probed0[0]>;`);
    expect(lines).toContain(`type __Expected${start} = (ReturnType<__Instance0['row']> extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never);`);
    expect(lines.at(-1)).toBe(`__template${start} satisfies (...params: __Expected${start}) => void;`);
  });
});
