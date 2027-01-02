import type { AttributeNode, ComponentMetadata, ElementNode } from '@xaendar/compiler';
import { GLOBAL_HTML_ATTRIBUTES, HTML_ATTRIBUTES, VALUELESS_HTML_ATTRIBUTES, WRITTEN_RIGHT } from '../costants/html-attributes.constant';
import type { TemplateWarning } from '../types/template-warning.type';
import { collectElementBindings } from '../utils/element-bindings/element-bindings.utils';
import { findMisspelledName } from '../utils/misspelled-name/misspelled-name.utils';

/**
 * What to write in place of the attributes JSX and the properties of the elements name otherwise than HTML. The ones
 * that differ by the case alone (`tabIndex`) are not here: HTML reads them.
 */
const PROPERTY_NAMES: ReadonlyMap<string, string> = new Map([
  ['className', 'class'],
  ['htmlFor', 'for'],
  ['defaultValue', 'value'],
  ['defaultChecked', 'checked'],
  ['dangerouslySetInnerHTML', '@@innerHtml(html="{ … }") of @xaendar/directives'],
  ['innerHTML', '@@innerHtml(html="{ … }") of @xaendar/directives'],
  ['textContent', 'the text between the tags'],
  ['innerText', 'the text between the tags']
]);

/**
 * What to write in place of the directives other frameworks write as attributes, without the prefix (`v-if`, `ng-if`,
 * `ngModel`). Any other name after the same prefix (`v-align`) may be a mark for a stylesheet.
 */
const FOREIGN_DIRECTIVES: ReadonlyMap<string, string> = new Map([
  ['if', 'a block, @if (condition) { … }'],
  ['else', 'a block, @else { … }, after the one of @if'],
  ['else-if', 'a block, @else if (condition) { … }'],
  ['show', 'hidden="{ !condition }"'],
  ['hide', 'hidden="{ condition }"'],
  ['for', 'a block, @for (item of items(); track item.id) { … }'],
  ['repeat', 'a block, @for (item of items(); track item.id) { … }'],
  ['model', 'a listener and an attribute, or @@fieldValue of @xaendar/forms'],
  ['html', '@@innerHtml(html="{ … }") of @xaendar/directives'],
  ['text', '{ … } between the tags'],
  ['click', '(click)="…"'],
  ['class', 'class.name="{ condition }"'],
  ['style', 'style.name="{ value }"']
]);

/**
 * A directive of Vue (`v-if`), of AngularJS (`ng-if`) or of Angular (`ngModel`) written as an attribute.
 */
const FOREIGN_DIRECTIVE = /^(?:v-|ng-|ng(?=[A-Z]))([\w-]+)$/;

/**
 * A binding of Vue: `:name`, `v-bind:name`.
 */
const VUE_BINDING = /^(?:v-bind)?:([\w-]+)/;

/**
 * A listener of Vue: `v-on:click`, its modifiers left out.
 */
const VUE_LISTENER = /^v-on:([\w-]+)/;

/**
 * A listener of JSX: `onClick`, `onDoubleClick`.
 */
const JSX_LISTENER = /^on([A-Z]\w*)$/;

/**
 * A name made to hold anything: an `aria-*`, whose names are checked apart, and a `data-*`.
 */
const OPEN_NAME = /^(?:aria|data)-/i;

/**
 * Warns about the attributes of an element which are written with the name of something else, and do nothing: an input
 * mistyped, which becomes an attribute of the component, a mistyped attribute of HTML, a syntax of another framework.
 * A name resembling none of them stays free, for the stylesheets. One written with `attr.` is on purpose.
 *
 * @param element - The element.
 * @param component - The component it is, `undefined` for any other element.
 * @param warnings - The warnings, filled.
 */
export function checkAttributeNames(element: ElementNode, component: ComponentMetadata | undefined, warnings: TemplateWarning[]): void {
  const { attributes } = collectElementBindings(element);
  for (let i = 0; i < attributes.length; i++) {
    const attribute = attributes[i];
    const message = attribute.attribute === undefined && !component?.properties.has(attribute.name)
      ? describeForeignName(attribute) ?? (component ? describeInputName(attribute, component) : describeAttributeName(attribute, element))
      : undefined;
    if (message) {
      warnings.push({ span: attribute.nameSpan, message });
    }
  }
}

/**
 * Describes an attribute written as in another framework.
 *
 * @param attribute - The attribute.
 * @returns The message, `undefined` for any other name.
 */
function describeForeignName({ name, value }: AttributeNode): string | undefined {
  const own = PROPERTY_NAMES.get(name);
  if (own) {
    return `"${name}" is no attribute of HTML: write ${own}.`;
  }

  // The type-check rejects a value bound to an event handler
  const listened = typeof value === 'string' ? JSX_LISTENER.exec(name)?.[1].toLowerCase() : undefined;
  if (listened) {
    return `"${name}" is no listener: write (${listened === 'doubleclick' ? 'dblclick' : listened})="…".`;
  }

  const event = VUE_LISTENER.exec(name);
  if (event) {
    return `"${name}" is written as in Vue: write (${event[1]})="…".`;
  }

  const bound = VUE_BINDING.exec(name);
  if (bound) {
    return `"${name}" is written as in Vue: write ${bound[1]}="{ … }".`;
  }

  const directive = FOREIGN_DIRECTIVES.get(FOREIGN_DIRECTIVE.exec(name)?.[1].toLowerCase() ?? '');
  return directive && `"${name}" is a directive of ${name.startsWith('v-') ? 'Vue' : 'Angular'}, which does nothing here: write ${directive}.`;
}

/**
 * Describes an attribute of a component resembling one of its inputs.
 *
 * @param attribute - The attribute, which is no input.
 * @param component - The component.
 * @returns The message, `undefined` for an attribute of every element and for a name resembling no input.
 */
function describeInputName({ name }: AttributeNode, { className, properties }: ComponentMetadata): string | undefined {
  // `maxlength` is no other word than the input `maxLength`, while `size` is not a mistyped `side`
  const input = GLOBAL_HTML_ATTRIBUTES.includes(name.toLowerCase()) || OPEN_NAME.test(name) ? undefined : findMisspelledName(name, properties.keys(), isFreeName(name));
  return input && `"${name}" is not an input of ${className}. Did you mean "${input}"? To write the attribute, use attr.${name}.`;
}

/**
 * Describes a mistyped attribute of HTML.
 *
 * @param attribute - The attribute.
 * @param element - The element.
 * @returns The message, `undefined` for a name that exists, or resembling none of the element.
 */
function describeAttributeName({ name, bare }: AttributeNode, { tagName }: ElementNode): string | undefined {
  if (isFreeName(name) || tagName.includes('-') || /[:.]/.test(name)) {
    return undefined;
  }

  const names = [...HTML_ATTRIBUTES.get(tagName) ?? [], ...GLOBAL_HTML_ATTRIBUTES];
  // A name with a hyphen is often one of the application: only an attribute of HTML written with one is a mistake
  const meant = findMisspelledName(name, bare ? names.filter(attribute => VALUELESS_HTML_ATTRIBUTES.has(attribute)) : names, name.includes('-'));
  return meant && `"${name}" is no attribute of <${tagName}>. Did you mean "${meant}"? To keep the name, use attr.${name}.`;
}

/**
 * Tells whether a name is an attribute of HTML or one made to hold anything, which is never a mistyped one.
 *
 * @param name - The name.
 * @returns `true` for an attribute of HTML, in any case, an `aria-*` and a `data-*`.
 */
function isFreeName(name: string): boolean {
  return WRITTEN_RIGHT.has(name.toLowerCase()) || OPEN_NAME.test(name);
}
