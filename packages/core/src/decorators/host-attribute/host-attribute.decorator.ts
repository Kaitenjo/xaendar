import { CSS_UNITS, describeUnsafeAttribute, parseStyleDeclarations, SECURITY, toCssPropertyName } from '@xaendar/internals';
import { INTERNAL_BIND_HOST_ATTRIBUTES, INTERNAL_BIND_HOST_STYLING, INTERNAL_HOST_ATTRIBUTES } from '../../costants';
import type { HostAttributeBinding } from '../../types/host/host-attribute-binding.type';
import type { HostAttributeDecorator } from '../../types/host/host-attribute-decorator.type';
import type { HostAttributeMemberContext } from '../../types/host/host-attribute-member-context.type';
import type { HostAttributeValue } from '../../types/host/host-attribute-value.type';
import type { StyleParser } from '../../types/styling/style-parser.type';
import { _prepareAttributes } from '../../utils/attribute-binding/attribute-binding.util';
import { namesStyling } from '../../utils/attribute-inputs/attribute-inputs.util';
import { _addHostMetadata, _bindHostAttributes, _bindHostStyling, _identifyMember } from '../../utils/host-bindings/host-bindings.util';
import { installHostMerge } from '../../utils/host-merge/host-merge.util';
import { _prepareStyling } from '../../utils/styling-binding/styling-binding.util';
import { checkHostUrl } from '../../utils/url-check/url-check.util';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';

/**
 * The prefix of the name of a class binding (`class.name`).
 */
const CLASS_PREFIX = 'class.';

/**
 * The prefix of the name of a style binding (`style.name`).
 */
const STYLE_PREFIX = 'style.';

/**
 * The prefix of the name of a part binding (`part.name`).
 */
const PART_PREFIX = 'part.';

/**
 * Matches the name of a part `exportparts` can forward: no whitespace, `,` nor `:`.
 */
const PART_NAME_RE = /^[^\s,:]+$/;

/**
 * Matches the name of a style property and its unit, if any, as `style.name` does in a template: `width` and `px`
 * in `width.px`, `backgroundColor` in `backgroundColor`, a vendor prefix starting with a hyphen in kebab-case
 * (`-webkit-line-clamp`).
 */
const STYLE_PROPERTY_RE = /^(-?[a-zA-Z][a-zA-Z-]*)(?:\.([a-z]+|%))?$/;

/**
 * Decorator that binds an attribute, the classes, the style or the parts of the host element of a web component or of a
 * custom directive (the element it is applied to) to a field, a getter or an accessor. A structural directive cannot
 * declare it, since it holds no element.
 *
 * The member is read each time the element is connected, or the directive started, and again whenever a signal it reads
 * changes: a member that reads no signal is written once. A field holding a signal, or any other function, is called to
 * get the value. On an attribute, `null` and `undefined` have no opinion, which removes it, a boolean adds it empty or
 * removes it, but is written as `"true"` or `"false"` on the `aria-*` and enumerated attributes, any other value is
 * written as a string. A value written into an attribute holding URLs (`href`, `src`, `srcset`…) is checked as the
 * `urls` and `resourceUrls` of the `security` of `xaendar.json` ask, as in the templates: mark a URL the application
 * trusts with `trustUrl` or `trustResourceUrl`.
 *
 * An attribute is merged with the other sources writing it: the template rendering the element (`attr.name`, or `name`
 * when the component has no input of that name) wins over the directives, which win over the component, whatever the
 * order they write in, and a source without opinion (`null`, `undefined`) leaves it to the ones below.
 * `class`, `style` and `part` are merged key by key the same way: for each class, property or part the template
 * rendering the element wins over the directives, which win over the component, and in each level a key bound alone
 * wins over the string. The forms:
 * - `class`: a string of classes (`'card wide'`);
 * - `class.name`: the class, present for a truthy value, absent for `false`, `0` and `''`;
 * - `style`: a string of declarations (`'display: flex; gap: 4px'`);
 * - `style.name`: the property, in kebab-case or in camelCase, or a custom property (`style.--accent`), set to a string
 *   or a number, followed by its unit, if any (`style.width.px`), with `!important` when the value ends with it;
 * - `part`: a string of parts, the names the element exposes to `::part()` (`'tab selected'`);
 * - `part.name`: the part, present for a truthy value, absent for `false`, `0` and `''`.
 *
 * When the element is disconnected, or the directive destroyed, the opinions of the owner on the attributes, the classes
 * and the properties are taken away, giving back the value of the sources below: an attribute nothing else writes is
 * removed, if the owner wrote it.
 *
 * The type of the member follows the name, a signal or a function returning it included: `string | null | undefined`
 * for `class`, `style` and `part`, `number | null | undefined` for a property with a unit, `string | number | null |
 * undefined` for a property without unit.
 *
 * @param name - The name of the attribute, `class`, `class.` followed by the name of the class, `style`, `style.`
 *   followed by the name of the style property and its unit, if any, `part`, or `part.` followed by the name of the
 *   part.
 * @returns A decorator for a field, a getter or an accessor, not static.
 * @throws If `style.` is followed by no style property, or the name is the one of an attribute the browser runs (`on*`,
 *   `srcdoc`) while the `rejectUnsafeBindings` of the `security` of `xaendar.json` is on. In development, also if the
 *   name is empty, `class.` is followed by no class, `style.` by a unit CSS does not have, `part.` by no part or by a name
 *   holding whitespace, `,` or `:`, and, once applied, if the member is static or the class binds the same class or
 *   property twice.
 *
 * @example
 * ```ts
 * \@HostAttribute('role')
 * public readonly role = 'switch';
 *
 * \@HostAttribute('aria-checked')
 * public readonly checked = signal(false);
 *
 * \@HostAttribute('class.disabled')
 * public get disabled(): boolean {
 *   return this.busy() || this.locked();
 * }
 *
 * \@HostAttribute('style.width.px')
 * public readonly width = signal(120);
 *
 * \@HostAttribute('style')
 * public readonly layout = 'display: flex; gap: 4px';
 * ```
 */
export function HostAttribute<const Name extends string>(name: Name): HostAttributeDecorator<HostAttributeValue<Name>> {
  return namesStyling(name) ? decorateStyling(name, name === 'style' ? parseStyleDeclarations : undefined) : _HostUrlAttribute(name);
}

/**
 * `@HostAttribute` for an attribute holding no URL on any element, by itself.
 *
 * N.B. Deliberate, for the size of the bundles: `HostAttribute` links everything a name may bind, the merge of the
 * styling, the parser of CSS and the checks of the URLs included. The CLI, compiling a decorator given a literal name,
 * writes in place of it the function holding only what the name needs (`linkDecoratorForms`): this one,
 * {@link _HostUrlAttribute}, {@link _HostStyling} or {@link _HostStyle}. Do not call one of them from another decorator with a name it does
 * not check: this one writes a URL as it is.
 *
 * @param name - The name of the attribute.
 * @returns The decorator.
 * @throws As `HostAttribute`.
 */
export function _HostAttribute<const Name extends string>(name: Name): HostAttributeDecorator<HostAttributeValue<Name>> {
  const binding = toAttributeBinding(name);
  return (_value, context) => addAttribute(name, context, binding);
}

/**
 * `@HostAttribute` for an attribute, whose URLs it checks if it holds any, by itself (see {@link _HostAttribute}).
 *
 * @param name - The name of the attribute.
 * @returns The decorator.
 * @throws As `HostAttribute`.
 */
export function _HostUrlAttribute<const Name extends string>(name: Name): HostAttributeDecorator<HostAttributeValue<Name>> {
  const binding = toAttributeBinding(name, checkHostUrl);
  return (_value, context) => addAttribute(name, context, binding);
}

/**
 * `@HostAttribute` for the string of `class` or of `part`, a class, a part or a property of `style`, by itself (see
 * {@link _HostAttribute}): not for the string of `style`, whose parser it leaves out.
 *
 * @param name - The name, as given to `@HostAttribute`.
 * @returns The decorator.
 * @throws As `HostAttribute`.
 */
export function _HostStyling<const Name extends string>(name: Name): HostAttributeDecorator<HostAttributeValue<Name>> {
  return decorateStyling(name);
}

/**
 * `@HostAttribute` for the string of `style`, with its parser, by itself (see {@link _HostAttribute}).
 *
 * @param name - The name, as given to `@HostAttribute`.
 * @returns The decorator.
 */
export function _HostStyle(name: 'style'): HostAttributeDecorator<HostAttributeValue<'style'>> {
  return decorateStyling(name, parseStyleDeclarations);
}

/**
 * Declares the attribute an input of `@Reflected` reflects, as `@HostAttribute` does for an attribute: the classes, the
 * style and the parts, which `@Reflected` cannot name, are left out.
 *
 * N.B. Deliberate, to keep the bundle small: `@Reflected` calls this function instead of `@HostAttribute`, so that the
 * parsing of the names of the styling and the code binding the styling of the host (`_bindHostStyling`) reach only the
 * bundle of an application declaring them. Do not call `HostAttribute` from `@Reflected`.
 *
 * @param name - The name of the attribute.
 * @param context - The context of the accessor of the input.
 * @throws If the name is the one of an attribute the browser runs while the `rejectUnsafeBindings` of the `security` of
 *   `xaendar.json` is on, and, in development, if it is empty or the accessor is static.
 */
export function _reflectAttribute(name: string, context: HostAttributeMemberContext): void {
  addAttribute(name, context, toAttributeBinding(name, checkHostUrl));
}

/**
 * Creates the decorator binding the string, or a key, of `class`, `style` or `part`: it adds the binding to the metadata
 * of the class, with the function binding the styling of its host (see `_bindHost`), and installs what merges it with
 * the styling of the templates (see `installHostMerge`).
 *
 * @param name - The name given to `@HostAttribute`.
 * @param parse - The parser of the declarations, for the string of `style`.
 * @returns The decorator.
 * @throws If the name binds nothing valid.
 */
function decorateStyling(name: string, parse?: StyleParser): HostAttributeDecorator<never> {
  const binding = toStylingBinding(name, parse);
  return (_value: unknown, context: HostAttributeMemberContext): void => {
    checkMember(name, context);
    const member = _identifyMember(context);
    if (DEV_MODE && context.metadata[INTERNAL_HOST_ATTRIBUTES]?.some(other => bindsAlike(other, binding) && other.member !== member)) {
      throw new Error(`@HostAttribute('${name}') on ${String(context.name)} binds ${describe(binding)}, which another member binds already`);
    }

    _addHostMetadata(context.metadata, INTERNAL_HOST_ATTRIBUTES, Object.assign({ member, read: context.access.get }, binding), other => other.member === member && bindsAlike(other, binding));
    context.metadata[INTERNAL_BIND_HOST_STYLING] = _bindHostStyling;
    installHostMerge('styling', _prepareStyling);
  };
}

/**
 * Adds the binding of an attribute to the metadata of the class, with the function binding the attributes of its host
 * (see `_bindHost`), and installs what merges them with the ones of the templates (see `installHostMerge`).
 *
 * @param name - The name given to `@HostAttribute`.
 * @param context - The context of the member decorated.
 * @param binding - The binding of the attribute, without the member reading it.
 * @throws In development, if the member is static.
 */
function addAttribute(name: string, context: HostAttributeMemberContext, binding: Omit<HostAttributeBinding, 'member' | 'read'>): void {
  checkMember(name, context);
  const member = _identifyMember(context);
  _addHostMetadata(context.metadata, INTERNAL_HOST_ATTRIBUTES, Object.assign({ member, read: context.access.get }, binding), other => other.member === member && bindsAlike(other, binding));
  context.metadata[INTERNAL_BIND_HOST_ATTRIBUTES] = _bindHostAttributes;
  installHostMerge('shared', _prepareAttributes);
}

/**
 * Checks that the member decorated by `@HostAttribute` belongs to the instances.
 *
 * @param name - The name given to `@HostAttribute`.
 * @param context - The context of the member decorated.
 * @throws In development, if the member is static.
 */
function checkMember(name: string, context: HostAttributeMemberContext): void {
  if (DEV_MODE && context.static) {
    throw new Error(`@HostAttribute('${name}') cannot decorate the static member ${String(context.name)}`);
  }
}

/**
 * Reads what a name of the styling given to `@HostAttribute` binds: the string or a class of `class`, the string or a
 * property of `style`, the string or a part of `part`.
 *
 * @param name - The name given to `@HostAttribute`.
 * @param parse - The parser of the declarations, for the string of `style`.
 * @returns The binding, without the member reading it.
 * @throws If `style.` is followed by no style property, and, in development, if `class.` is followed by no class, `style.`
 *   by an unknown unit, `part.` by no part or by a name `exportparts` could not forward.
 */
function toStylingBinding(name: string, parse: StyleParser | undefined): Omit<HostAttributeBinding, 'member' | 'read'> {
  switch (name) {
    case 'class':
    case 'part':
      return { name: '', kind: name };

    case 'style':
      return { name: '', kind: name, parse };
  }

  if (name.startsWith(CLASS_PREFIX)) {
    const className = name.slice(CLASS_PREFIX.length);
    if (DEV_MODE && !className) {
      throw new Error(`@HostAttribute('${name}') names no class`);
    }

    return { name: className, kind: 'class' };
  }

  if (name.startsWith(STYLE_PREFIX)) {
    return toStyleBinding(name, name.slice(STYLE_PREFIX.length));
  }

  const part = name.slice(PART_PREFIX.length);
  if (DEV_MODE && !part) {
    throw new Error(`@HostAttribute('${name}') names no part`);
  }

  if (DEV_MODE && !PART_NAME_RE.test(part)) {
    throw new Error(`@HostAttribute('${name}') names a part holding whitespace, a comma or a colon, which exportparts could not forward: write one name, e.g. 'part.selected'`);
  }

  return { name: part, kind: 'part' };
}

/**
 * Reads the binding of an attribute given to `@HostAttribute`.
 *
 * @param name - The name of the attribute.
 * @param check - What checks the URLs the attribute may hold (see `HostAttributeBinding.check`).
 * @returns The binding, without the member reading it.
 * @throws If the name is the one of an attribute the browser runs, as `rejectUnsafeBindings` of the `security` of
 *   `xaendar.json` asks, and, in development, if it is empty.
 */
function toAttributeBinding(name: string, check?: HostAttributeBinding['check']): Omit<HostAttributeBinding, 'member' | 'read'> {
  if (DEV_MODE && !name) {
    throw new Error(`@HostAttribute('${name}') names no attribute`);
  }

  const unsafe = SECURITY.rejectUnsafeBindings ? describeUnsafeAttribute(name) : undefined;
  if (unsafe) {
    throw new Error(`@HostAttribute('${name}') ${unsafe}, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`);
  }

  return { name, kind: 'attribute', check };
}

/**
 * Reads the style property, and its unit, a name given to `@HostAttribute` binds.
 *
 * @param name - The name given to `@HostAttribute`.
 * @param property - What follows `style.`.
 * @returns The binding, without the member reading it.
 * @throws If the property is not valid, and, in development, if its unit is not one of CSS.
 */
function toStyleBinding(name: string, property: string): Omit<HostAttributeBinding, 'member' | 'read'> {
  // A custom property is set as it is written, without unit
  if (property.startsWith('--')) {
    return { name: property, kind: 'style' };
  }

  const match = STYLE_PROPERTY_RE.exec(property);
  if (!match) {
    throw new Error(DEV_MODE ? `@HostAttribute('${name}') names no style property: write it in kebab-case or in camelCase, followed by its unit if any, e.g. 'style.width.px', or a custom property, e.g. 'style.--accent'` : `@HostAttribute('${name}')`);
  }

  const [, written, unit] = match;
  if (DEV_MODE && unit && !CSS_UNITS.has(unit)) {
    throw new Error(`@HostAttribute('${name}') sets ${written} in "${unit}", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh`);
  }

  const binding: Omit<HostAttributeBinding, 'member' | 'read'> = { name: toCssPropertyName(written), kind: 'style' };
  return unit ? Object.assign(binding, { unit }) : binding;
}

/**
 * Describes what a binding of `class`, `style` or `part` binds, for an error.
 *
 * @param binding - The binding.
 * @returns The description.
 */
function describe({ name, kind }: Omit<HostAttributeBinding, 'member' | 'read'>): string {
  if (!name) {
    return `the string of ${kind}`;
  }

  switch (kind) {
    case 'class':
      return `the class ${name}`;

    case 'part':
      return `the part ${name}`;

    default:
      return `the style property ${name}`;
  }
}

/**
 * Tells whether two bindings bind the same attribute, class, style property or part, or the same string of `class`,
 * `style` or `part`, whatever their unit.
 *
 * @param binding - A binding.
 * @param other - The other one.
 * @returns `true` when they bind the same.
 */
function bindsAlike(binding: Omit<HostAttributeBinding, 'member' | 'read'>, other: Omit<HostAttributeBinding, 'member' | 'read'>): boolean {
  return binding.kind === other.kind && binding.name === other.name;
}
