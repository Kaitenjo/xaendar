import { describeUnsafeAttribute, describeUnsafeElementAttribute, isFramePolicyAttribute, toModelChangeEvent } from '@xaendar/internals';
import type { Expression, Identifier } from 'typescript';
import { isIdentifier } from 'typescript';
import { RECENT_HTML_ELEMENTS } from '../../../costants/html-elements.constant';
import { collectDirectiveArguments, findDirectiveEntries } from '../../../extension/utils/directive-arguments/directive-arguments.utils';
import { resolveExpression, ROOT_NODE, toStringLiteral } from '../../../generator/utils/generator/generator.utils';
import { parseReservedHandler, readHandlerHead, validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { getTemplateSpan } from '../../../parser/utils/template-span/template-span.utils';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ClassBindingNode } from '../../../parser/types/nodes/class-binding-node.type';
import type { ConditionalBindingBranchNode } from '../../../parser/types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';
import type { DirectiveNode } from '../../../parser/types/nodes/directive-node.type';
import { ElementNode } from '../../../parser/types/nodes/element-node.type';
import type { EventNode } from '../../../parser/types/nodes/event-node.type';
import type { IfBindingNode } from '../../../parser/types/nodes/if-binding-node.type';
import type { PartBindingNode } from '../../../parser/types/nodes/part-binding-node.type';
import type { StructuralDirectiveNode } from '../../../parser/types/nodes/structural-directive-node.type';
import type { StyleBindingNode } from '../../../parser/types/nodes/style-binding-node.type';
import type { SwitchBindingNode } from '../../../parser/types/nodes/switch-binding-node.type';
import { isStructuralElement } from '../../../parser/utils/scope-declarations/scope-declarations.utils';
import { assertUniqueAttributes, readAttributeName } from '../../../parser/utils/unique-attributes/unique-attributes.utils';
import type { ComponentContentTemplateMetadata } from '../../../types/component-content-template-metadata.type';
import type { ComponentEventMetadata } from '../../../types/component-event-metadata.type';
import { ComponentMetadata } from '../../../types/component-metadata.type';
import type { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';
import type { Span } from '../../../types/span.type';
import { getChildrenNamespace, getElementNamespace } from '../../../utils/element-namespace/element-namespace.utils';
import { getElementSelector, isCustomElementSelector } from '../../../utils/element-selector/element-selector.utils';
import { handlerReadsEvent, readsEvent } from '../../../utils/event-reads/event-reads.utils';
import { getOwnerType } from '../../../utils/metadata/metadata.utils';
import { ComponentPropertyMetadata } from '../../models/component-property-metadata/component-property-metadata.model';
import { TypeCheckContext } from '../../models/context/context';
import type { LineMapping } from '../../types/line-mapping.type';
import type { RenderedValue } from '../../types/rendered-value.type';
import type { LinePart } from '../../types/line-part.type';
import type { Line } from '../../types/line.type';
import type { NativeEvents } from '../../types/native-events.type';
import { ProcessNode } from '../../types/type-checker-process-node.type';
import { castExpression } from '../../utils/cast/cast.utils';
import { typeCheckExhaustiveDefault, typeCheckSwitchHeader } from '../../utils/exhaustive-switch/exhaustive-switch.utils';
import { indentLines, line, mapped, mappedSegments, parenthesized, plain } from '../../utils/line-builder/line-builder.utils';
import { mappedCaseValue, mappedCondition, mappedInterpolation, mappedRenderedValue, narrowingOptions } from '../../utils/mapped-expression/mapped-expression.utils';
import { getElementType, getEventMap } from '../../utils/namespace-types/namespace-types.utils';
import { getInstantiationSuffix, INSTANCE, typeCheckScope } from '../../utils/scope/scope.utils';
import { declareNarrowedSignals, narrowSignals } from '../../utils/signal-narrowing/signal-narrowing.utils';
import { toSingleLine } from '../../utils/single-line/single-line.utils';
import { getContentFunction, getExpectedParametersType } from '../../utils/template-types/template-types.utils';

/**
 * The methods of an event other frameworks call through a modifier of the listener, by the modifier.
 */
const EVENT_METHODS: ReadonlyMap<string, string> = new Map([['stop', 'stopPropagation'], ['prevent', 'preventDefault']]);
/**
 * The options of a listener other frameworks write as modifiers.
 */
const LISTENER_OPTIONS: ReadonlySet<string> = new Set(['once', 'passive', 'capture']);

/**
 * The receiver of a handler read on the component.
 */
const ROOT_RECEIVER = `${ROOT_NODE}.`;

/**
 * Type-checks an element node: emits the type-check lines for its
 * attributes, class bindings, events, conditional bindings, directives and structural directives, then recurses into its children.
 *
 * Custom elements (tag names containing a dash) are checked against the
 * metadata of the component imported for their selector; native elements, and the custom elements of other
 * libraries matching the `customElements` patterns, only get their expressions and event handlers checked. A
 * customized built-in element (`<button is="copy-button">`) is a component looked up by its `is`, an HTML element
 * written with the tag its component extends (see {@link assertExtendedTag}).
 *
 * The native events of the element are typed through the event map of its namespace (see `getElementNamespace`),
 * which its children inherit: the children of an `<svg>`, a `<math>` or a `<foreignObject>` element are type-checked in
 * a scope declaring their namespace.
 * An event the map doesn't declare (one bubbling up from the content of the element) types `$event` as `Event`, its
 * name a warning (see `typeCheckNativeEvent`); a custom element of another library may dispatch events of its own:
 * their `$event` is `any`, without warning.
 *
 * The content of an element a structural directive is applied to is a scope of its own: a block of the type-check code
 * when it declares element refs. The content of a standard `<template>` element is static HTML: it is not type-checked.
 *
 * @param node - The `ElementNode` to type-check.
 * @param processNode - Callback used to type-check each child node.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines.
 * @throws If the tag is a custom element, or one of its directives, whose selector is not imported in the template,
 *   or a custom element both imported and matching the `customElements` patterns, or when the element and its component
 *   disagree on being a customized built-in element, or on the tag it extends.
 */
export function typeCheckElement(node: ElementNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();
  const { tagName } = node;
  const selector = getElementSelector(node);
  const namespace = getElementNamespace(tagName, context.namespace);
  const eventMap = getEventMap(namespace);
  const nativeEvents: NativeEvents = { eventMap, tagName, foreign: context.isForeignElement(selector) || RECENT_HTML_ELEMENTS.has(tagName) };
  if (node.is !== undefined && namespace !== 'html') {
    throw new Error(`<${tagName}> is not an HTML element: is="${node.is}" names a customized built-in element, which extends an HTML element, e.g. <button is="copy-button">`, { cause: node.isSpan });
  }

  // The same rule as the generators: a reserved name with a hyphen (`annotation-xml`, `font-face`) is a native element
  if (isCustomElementSelector(selector)) {
    const metadata = context.getImportBySelector(selector);
    if (metadata && nativeEvents.foreign) {
      throw new Error(`${selector} is both imported as a WebComponent and declared in customElements`, { cause: node.span });
    } else if (metadata) {
      assertExtendedTag(node, metadata);
      lines.push(...typeCheckComponentBindings(node, metadata, nativeEvents, context));
    } else if (nativeEvents.foreign) {
      assertUniqueForeignAttributes(node);
      lines.push(...typeCheckNativeBindings(node, nativeEvents, context));
    } else {
      throw new Error(`${selector} selector is not associated to any WebComponent imported in the template, nor declared in customElements`, { cause: node.span });
    }
  } else {
    lines.push(...typeCheckNativeBindings(node, nativeEvents, context));
  }

  lines.push(...typeCheckDirectives([...node.directives, ...node.structuralDirectives], node, nativeEvents, context));

  // The element is type-checked: the element ref naming its generic component is typed with the instantiation
  if (node.ref && context.getImportBySelector(selector)?.typeParameters) {
    context.addInstantiation(node.span.start);
  }

  lines.push(...typeCheckElementContent(node, processNode, context));
  return lines;
}

/**
 * Type-checks the content of an element, once its tag and its bindings are: its children in the namespace they belong
 * to, in a scope of their own for an element a structural directive is applied to, then the templates it passes as
 * content to its component. The content of a standard `<template>` is static HTML, cloned by the code using it: nothing
 * of it binds anything, so it gives no lines.
 *
 * The tolerant type-check calls it for an element whose own checks failed (see {@link declareFailedContentTemplates}),
 * so that its content is checked as it would be had they passed.
 *
 * @param node - The element.
 * @param processNode - Callback used to type-check each child node.
 * @param context - The scope of the element.
 * @returns The lines of its content.
 */
export function typeCheckElementContent(node: ElementNode, processNode: ProcessNode, context: TypeCheckContext): Line[] {
  if (node.content !== undefined) {
    return [];
  }

  const { tagName, children } = node;
  const childrenNamespace = getChildrenNamespace(tagName, getElementNamespace(tagName, context.namespace), node.attributes);
  const childrenContext = childrenNamespace === context.namespace ? context : new TypeCheckContext(context, childrenNamespace);
  if (isStructuralElement(node)) {
    const { declarations, lines: content } = typeCheckScope(children, new TypeCheckContext(childrenContext), processNode);
    return declarations.length ? [plain('{'), ...indentLines(declarations.concat(content)), plain('}')] : content;
  }

  const lines = new Array<Line>();
  for (let i = 0; i < children.length; i++) {
    lines.push(...processNode(children[i], childrenContext))
  }

  lines.push(...typeCheckContentTemplates(node, context));
  return lines;
}

/**
 * Declares, for the tolerant type-check, the parameters expected of the templates an element whose own checks failed
 * passes as content, when it is a custom element other than one of another library: its component may read them, and
 * the lines that would declare what it expects of them, if any, were lost with the error. Their parameters written
 * without type are then `any`, rather than an error the element's own one caused.
 *
 * @example
 * // <user-list nope><template row(user)>…</template></user-list>
 * type __Expected12 = any[];
 *
 * @param node - The element whose checks failed.
 * @param context - The scope of the element.
 * @returns The lines declaring the expected parameters.
 */
export function declareFailedContentTemplates(node: ElementNode, context: TypeCheckContext): Line[] {
  const selector = getElementSelector(node);
  if (!isCustomElementSelector(selector) || context.isForeignElement(selector)) {
    return [];
  }

  const lines = new Array<Line>();
  const { children } = node;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === ASTNodeType.Template) {
      context.addContentTemplate(child.span.start);
      context.addExpectedParameters(child.span.start);
      lines.push(plain(`type ${getExpectedParametersType(child)} = any[];`));
    }
  }

  return lines;
}

/**
 * Checks the templates passed as content to the component of an element against the parameters it expects of them
 * (see {@link declareContentTemplates}), once their functions are declared: each one must accept the arguments the
 * component renders it with, as a function passed where another one is expected.
 *
 * @example
 * // <user-list><template row(user: User)>…</template></user-list>
 * __template12 satisfies (...params: __Expected12) => void;
 *
 * @param node - The element of the component.
 * @param context - Current type-check scope.
 * @returns The lines of the checks, mapped as a whole onto the names of the templates: TypeScript reports the error
 * of a `satisfies` on its type.
 */
function typeCheckContentTemplates(node: ElementNode, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();
  const { children } = node;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === ASTNodeType.Template && context.hasExpectedParameters(child.span.start)) {
      lines.push(line(mapped(`${getContentFunction(child)} satisfies (...params: ${getExpectedParametersType(child)}) => void`, child.declaration.nameSpan), ';'));
    }
  }

  return lines;
}

/**
 * Checks the templates passed as content to a component against the ones it reads (`@Query.contentTemplate`,
 * `contentTemplateRequired`, `contentTemplateAll`), and declares the parameters it expects of each of them, the labeled
 * tuple of the arguments it renders it with: {@link typeCheckContentTemplates} checks the template against it.
 *
 * Every template among the children is recorded as passed as content, the only templates taking static attributes. A
 * component of a compiled library whose manifest does not describe its content templates, written before they were,
 * is not checked; a template given under a name a component does not know is not rejected when it may read templates
 * the compiler can't name (`unknownContentTemplates`).
 *
 * @example
 * // <user-list><template row(user: User)>…</template></user-list>
 * type __Expected12 = (ReturnType<import('/src/user-list.xd.component').UserList['row']> extends …);
 *
 * @param node - The element of the component.
 * @param metadata - The metadata of the component, instantiated with the types of its type parameters.
 * @param context - Current type-check scope.
 * @returns The lines declaring the expected parameters.
 * @throws If a template is passed under a name the component does not read, more than once under a name it reads
 *   once, with static attributes under a name it reads once, or when a template the component requires is missing.
 */
function declareContentTemplates(node: ElementNode, metadata: ComponentMetadata, context: TypeCheckContext): Line[] {
  const { contentTemplates } = metadata;
  const { children } = node;
  for (let i = 0; i < children.length; i++) {
    if (children[i].type === ASTNodeType.Template) {
      context.addContentTemplate(children[i].span.start);
    }
  }

  if (!contentTemplates && 'library' in metadata) {
    return [];
  }

  const lines = new Array<Line>();
  const given = new Set<string>();
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type !== ASTNodeType.Template) {
      continue;
    }

    const { name, nameSpan } = child.declaration;
    const read = contentTemplates?.get(name);
    if (!read && metadata.unknownContentTemplates) {
      continue;
    }

    if (!read) {
      const names = contentTemplates?.size ? Array.from(contentTemplates.keys()).join(', ') : undefined;
      throw new Error(`<${node.tagName}> reads no content template named "${name}": ${metadata.className} ${names ? `reads ${names}` : 'reads none'} (@Query.contentTemplate)`, { cause: nameSpan });
    }

    if (given.has(name) && read.kind !== 'all') {
      throw new Error(`<${node.tagName}> is given the template "${name}" more than once, while ${metadata.className} reads one: pass one, or read them all with @Query.contentTemplateAll`, { cause: nameSpan });
    }

    if (child.attributes && read.kind !== 'all') {
      throw new Error(`The attributes of the template "${name}" are read only by @Query.contentTemplateAll, while ${metadata.className} reads the template with @Query.${read.kind === 'required' ? 'contentTemplateRequired' : 'contentTemplate'}: remove them, or read the templates with @Query.contentTemplateAll`, { cause: child.attributes[0].span });
    }

    given.add(name);
    if (read.type !== 'unknown[]') {
      lines.push(plain(`type ${getExpectedParametersType(child)} = ${read.type};`));
      context.addExpectedParameters(child.span.start);
    }
  }

  if (contentTemplates) {
    for (const [name, { kind }] of contentTemplates) {
      if (kind === 'required' && !given.has(name)) {
        throw new Error(`<${node.tagName}> is missing the content template "${name}" ${metadata.className} requires (@Query.contentTemplateRequired): write <template ${name}(…)> among its children`, { cause: node.nameSpan });
      }
    }
  }

  return lines;
}

/**
 * Ensures an element is written as its component is defined: an autonomous custom element by its tag (`<my-card>`), a
 * customized built-in element by the tag it extends with its selector as `is` (`<button is="copy-button">`), as the
 * browser creates it.
 *
 * @param node - The element.
 * @param metadata - The metadata of its component.
 * @throws If the element is written in the form of the other kind of component, or with another tag than the one its
 *   component extends.
 */
function assertExtendedTag(node: ElementNode, { className, selector, extends: extended }: ComponentMetadata): void {
  const { tagName, is } = node;
  if (extended === undefined) {
    if (is !== undefined) {
      throw new Error(`${className} is an autonomous custom element: write it <${selector}>, not <${tagName} is="${is}">`, { cause: node.isSpan });
    }

    return;
  }

  if (is === undefined) {
    throw new Error(`${className} is a customized built-in element extending <${extended}>: write it <${extended} is="${selector}">, not <${selector}>`, { cause: node.nameSpan });
  }

  if (tagName !== extended) {
    throw new Error(`${className} extends <${extended}>: write it <${extended} is="${selector}">, not <${tagName} is="${is}">`, { cause: node.nameSpan });
  }
}

/**
 * Type-checks the bindings of a custom element against its component metadata:
 * attributes, events and conditional bindings.
 *
 * Required properties must always be bound: directly on the element, or by a
 * conditional binding that binds them whatever branch is selected, since a
 * property bound inside a conditional binding is only set while its branch
 * is the selected one (see {@link getAlwaysBoundAttributes}).
 *
 * A generic component is instantiated with the type arguments the element declares (`<my-list(Row)>`), then with the
 * types inferred from the values bound to its properties (see {@link instantiateTypeParameters}).
 *
 * @param node - The custom element node.
 * @param declaredMetadata - Metadata of the component registered for the element's selector.
 * @param nativeEvents - What types the native events bound on the element and in its directives.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines.
 * @throws If the element declares type arguments its component doesn't accept, a required property is missing, or is
 *   bound inside a conditional binding that may not bind it.
 */
function typeCheckComponentBindings(node: ElementNode, declaredMetadata: ComponentMetadata, nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  assertTypeArguments(node.typeArguments, declaredMetadata, `<${node.tagName}>`);
  // The instantiation of a component named by an element ref is declared in the scope of the ref, which is typed with it
  // The ones of a component given templates too: the parameters it expects of them name it, read by the templates
  const suffix = node.ref || declaredMetadata.typeParameters && node.children.some(child => child.type === ASTNodeType.Template) ? getInstantiationSuffix(node) : undefined;
  const { metadata, declarations } = instantiateTypeParameters(declaredMetadata, node, node.nameSpan, context, suffix);
  assertUniqueComponentAttributes(node, metadata);
  const requiredProperties = getRequiredProperties(metadata);
  const alwaysBoundAttributes = getAlwaysBoundAttributes(node.conditionalBindings);
  const lines = typeCheckComponentAttributes(node.attributes, metadata, context, node);

  /*
    Checked before the missing required properties, so that a required property bound
    inside a conditional binding that may not bind it gets the more specific error.
  */
  const conditionalBindingLines = typeCheckConditionalBindings(node.conditionalBindings, context, (branch, branchContext) => {
    assertRequiredPropertiesAlwaysBound(branch.attributes, metadata, `<${node.tagName}>`, alwaysBoundAttributes);

    return [
      ...typeCheckComponentAttributes(branch.attributes, metadata, branchContext, node),
      ...typeCheckClassBindings(branch.classBindings, branchContext),
      ...typeCheckClassBindings(branch.partBindings, branchContext),
      ...typeCheckStyleBindings(branch.styleBindings, branchContext),
      ...typeCheckComponentEvents(branch.events, metadata, nativeEvents, branchContext),
      ...typeCheckDirectives([...branch.directives, ...branch.structuralDirectives], node, nativeEvents, branchContext)
    ];
  });

  for (let i = 0; i < node.attributes.length; i++) {
    const { name } = node.attributes[i];
    requiredProperties.delete(name);
  }

  for (const name of alwaysBoundAttributes) {
    requiredProperties.delete(name);
  }

  if (requiredProperties.size) {
    throw new Error(`${node.tagName} is missing the following required properties:\n ● ${Array.from(requiredProperties.values()).join('\n ● ')}`, { cause: node.span });
  }

  lines.push(...typeCheckClassBindings(node.classBindings, context));
  lines.push(...typeCheckClassBindings(node.partBindings, context));
  lines.push(...typeCheckStyleBindings(node.styleBindings, context));
  lines.push(...typeCheckComponentEvents(node.events, metadata, nativeEvents, context));
  lines.push(...conditionalBindingLines);
  lines.push(...declareContentTemplates(node, metadata, context));

  if (!declarations) {
    return lines;
  }

  /*
    The instantiation of a generic component is declared around the checks, as the types of the bindings name it,
    or in the scope of the element ref naming the element, under names of its own
  */
  return suffix === undefined ? [plain('{'), ...indentLines([...declarations, ...lines]), plain('}')] : [...declarations, ...lines];
}

/**
 * Ensures an attribute of the element of a component is written once at a time (see `assertUniqueAttributes`): an
 * attribute that is not an input of the component and the same one written with `attr.` (`title` and `attr.title`)
 * write the same attribute of the element, while an input and the attribute of its name (`attr.title`) are two things.
 *
 * @param node - The element of the component.
 * @param metadata - Metadata of the component.
 * @throws If an attribute is written twice.
 */
function assertUniqueComponentAttributes(node: ElementNode, metadata: ComponentMetadata): void {
  assertUniqueAttributes(
    node.attributes,
    node.conditionalBindings,
    // An attribute is named in any case: of two the HTML of the server holds, differing by their case, the browser keeps the first
    ({ name, attribute }) => attribute === undefined && metadata.properties.has(name) ? name : `attr.${readAttributeName(attribute ?? name)}`,
    (_key, attribute, previous) => describeDuplicateAttribute(node.tagName, attribute, previous, metadata.className)
  );
}

/**
 * Ensures an attribute of a custom element of another library is written once at a time (see
 * `assertUniqueAttributes`): without metadata, it has no input, so `title` and `attr.title` write the same attribute.
 *
 * @param node - The element.
 * @throws If an attribute is written twice.
 */
function assertUniqueForeignAttributes(node: ElementNode): void {
  assertUniqueAttributes(node.attributes, node.conditionalBindings, ({ name, attribute }) => readAttributeName(attribute ?? name), (_key, attribute, previous) => describeDuplicateAttribute(node.tagName, attribute, previous));
}

/**
 * Builds the message of an attribute of a custom element written twice, naming it as written: `title` written also
 * with `attr.`, where `title` is no input, or two names differing by their case, which the parser of the browser reads
 * as one (`lang` and `LANG`, `Lang` and `attr.lang`).
 *
 * @param tagName - The tag name of the element.
 * @param attribute - The attribute writing it again.
 * @param previous - The attribute writing it before.
 * @param className - The class of the component of the element, `undefined` for a custom element of another library.
 * @returns The message.
 */
function describeDuplicateAttribute(tagName: string, attribute: AttributeNode, previous: AttributeNode, className?: string): string {
  const name = attribute.attribute ?? attribute.name;
  if ((previous.attribute ?? previous.name) !== name) {
    return `Attribute "${name}" is written more than once on <${tagName}>: the parser of the browser reads the name of an attribute in any case, so ${previous.name}="…" and ${attribute.name}="…" write the same attribute of the element`;
  }

  const reason = className === undefined ? 'it is not a component imported in the template' : `"${name}" is not an input of ${className}`;
  return `Attribute "${name}" is written more than once on <${tagName}>: ${reason}, so ${name}="…" and attr.${name}="…" write the same attribute of the element`;
}

/**
 * Type-checks the directives and the structural directives applied to an element against their metadata.
 *
 * Every attribute declared in a directive must match one of its properties,
 * since a directive has no underlying element attribute to fall back to, and
 * every required property must always be bound: directly in the directive, or by
 * a conditional binding that binds it whatever branch is selected, since a
 * property bound inside a conditional binding is only set while its branch
 * is the selected one (see {@link getAlwaysBoundAttributes}). Values and events
 * are then checked like the ones of a component, except that an event not declared as an `@Event` of the
 * directive is a native event of the element it is applied to, since its listener is attached to the element.
 *
 * The element must be one the directive is written for (see {@link typeCheckDirectiveElement}). A structural directive is
 * checked the same way, except that it declares neither events nor conditional bindings, and has no element: it decides
 * whether there is one.
 *
 * @param directives - The directive and structural directive nodes applied to the element.
 * @param element - The element the directives are applied to, whose tag name the error messages read.
 * @param nativeEvents - What types the native events bound in the directives.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines.
 * @throws If a directive is not imported, binds an unknown property, misses a required property or binds it inside a conditional binding that may not bind it.
 */
function typeCheckDirectives(directives: (DirectiveNode | StructuralDirectiveNode)[], element: ElementNode, nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < directives.length; i++) {
    const directive = directives[i];
    const { selector, attributes, span, type, typeArguments } = directive;
    const { events, conditionalBindings } = type === ASTNodeType.Directive ? directive : { events: [], conditionalBindings: [] };
    const owner = `${type === ASTNodeType.Directive ? '@@' : '*'}${selector}`;
    const declaredMetadata = context.getDirectiveBySelector(selector);
    if (!declaredMetadata) {
      throw new Error(`${owner} selector is not associated to any Directive imported in the template`, { cause: span });
    }

    // Before the checks below, one of which may stop the node: the editor asks the extensions about its arguments all the same
    const entries = findDirectiveEntries(declaredMetadata, context.importNodes, context.registry);
    if (entries) {
      context.recordDirectiveArguments(collectDirectiveArguments(directive, element.tagName, declaredMetadata, entries));
    }

    assertTypeArguments(typeArguments, declaredMetadata, owner);
    const { metadata, declarations } = instantiateTypeParameters(declaredMetadata, { typeArguments, attributes, conditionalBindings }, directive.selectorSpan, context);
    assertDirectiveProperties(attributes, metadata, owner);
    const alwaysBoundAttributes = getAlwaysBoundAttributes(conditionalBindings);

    /*
      Checked before the missing required properties, so that a required property bound
      inside a conditional binding that may not bind it gets the more specific error.
    */
    const conditionalBindingLines = typeCheckConditionalBindings(conditionalBindings, context, (branch, branchContext) => {
      assertDirectiveProperties(branch.attributes, metadata, owner);
      assertRequiredPropertiesAlwaysBound(branch.attributes, metadata, owner, alwaysBoundAttributes);

      return [
        ...typeCheckComponentAttributes(branch.attributes, metadata, branchContext, element),
        ...typeCheckComponentEvents(branch.events, metadata, nativeEvents, branchContext)
      ];
    });

    const requiredProperties = getRequiredProperties(metadata);
    for (let j = 0; j < attributes.length; j++) {
      requiredProperties.delete(attributes[j].name);
    }

    for (const name of alwaysBoundAttributes) {
      requiredProperties.delete(name);
    }

    if (requiredProperties.size) {
      throw new Error(`${owner} on <${element.tagName}> is missing the following required properties:\n ● ${Array.from(requiredProperties.values()).join('\n ● ')}`, { cause: span });
    }

    const directiveLines = [
      ...(type === ASTNodeType.Directive ? typeCheckDirectiveElement(directive.selectorSpan, element, declaredMetadata, nativeEvents, context) : []),
      ...typeCheckComponentAttributes(attributes, metadata, context, element),
      ...typeCheckComponentEvents(events, metadata, nativeEvents, context),
      ...conditionalBindingLines
    ];

    // The type arguments the template passes are declared around the checks, as the types of the bindings name them
    if (declarations) {
      lines.push(plain('{'), ...indentLines([...declarations, ...directiveLines]), plain('}'));
    } else {
      lines.push(...directiveLines);
    }
  }

  return lines;
}

/**
 * Checks that the element a directive is applied to is one the directive is written for: the type its class gives to
 * `CustomDirective`, read from its `element`. A directive written for any element, an `HTMLElement` or an `Element`, is
 * accepted on every one, an SVG element too, which is no `HTMLElement`: the conditional type compares nothing then. Nor is
 * anything compared on an element whose type is not known, a custom element of another library.
 *
 * @example
 * // <div @@exMask> with `class MaskDirective extends CustomDirective<HTMLInputElement>`:
 * // Type 'HTMLDivElement' does not satisfy the expected type 'HTMLInputElement'.
 *
 * @param selectorSpan - The span of the selector of the directive, where the error is reported.
 * @param element - The element.
 * @param metadata - The metadata of the directive.
 * @param nativeEvents - What types the native events of the element, which tells whether it is a foreign one.
 * @param context - The context of the scope of the element.
 * @returns The line of the check, none when the type of the element is not known.
 */
function typeCheckDirectiveElement(selectorSpan: Span, element: ElementNode, metadata: ComponentOrDirectiveMetadata, { foreign }: NativeEvents, context: TypeCheckContext): Line[] {
  if (foreign) {
    return [];
  }

  const component = context.getImportBySelector(getElementSelector(element));
  const elementType = component ? getAnyInstanceType(component) : getElementType(getElementNamespace(element.tagName, context.namespace), element.tagName);

  return [line(`(null! as ${elementType}) `, mapped(`satisfies ${getAnyInstanceType(metadata)} extends { element: infer Type } ? globalThis.HTMLElement extends Type ? unknown : Type : unknown;`, selectorSpan))];
}

/**
 * Returns the type of the instances of the class of a component or of a directive, a generic one with `any` for each of
 * its type parameters.
 *
 * @param metadata - The metadata of the component or of the directive.
 * @returns The type.
 */
function getAnyInstanceType(metadata: ComponentOrDirectiveMetadata): string {
  const type = getOwnerType(metadata, false);
  return metadata.typeParameters ? `${type}<${metadata.typeParameters.map(() => 'any').join(', ')}>` : type;
}

/**
 * Ensures the type arguments a directive or an element declares fit the class of the directive or of the web component:
 * a class that is not generic accepts none, and a generic one at most as many as it has type parameters (see
 * {@link instantiateTypeParameters} for the omitted ones).
 *
 * @param typeArguments - The type arguments the directive or the element declares, if any.
 * @param metadata - Metadata of the directive or of the web component.
 * @param owner - The directive (`@@selector`), the structural directive (`*selector`) or the element (`<tag-name>`), used in error messages.
 * @throws If type arguments are declared and the class is not generic, or more than its type parameters are declared.
 */
function assertTypeArguments(typeArguments: DirectiveNode['typeArguments'], metadata: ComponentOrDirectiveMetadata, owner: string): void {
  if (!typeArguments) {
    return;
  }

  const cause = getTypeArgumentsSpan(typeArguments);
  if (!metadata.typeParameters) {
    throw new Error(`${owner} declares type arguments, but ${metadata.className} is not generic.`, { cause });
  }

  if (typeArguments.length > metadata.typeParameters.length) {
    throw new Error(`${owner} declares ${typeArguments.length} type arguments, but ${metadata.className} has ${metadata.typeParameters.length} type parameters (${metadata.typeParameters.map(({ name }) => name).join(', ')}).`, { cause });
  }
}

/**
 * Returns the span of a list of type arguments, from the start of the first one to the end of the last one.
 *
 * @param typeArguments - The type arguments, at least one.
 * @returns The span covering them.
 */
function getTypeArgumentsSpan(typeArguments: NonNullable<DirectiveNode['typeArguments']>): Span {
  return { start: typeArguments[0].span.start, end: typeArguments[typeArguments.length - 1].span.end };
}

/**
 * The function inferring the type parameters of a generic directive from the values bound to its properties.
 */
const PROBE = '__probe';

/**
 * The result of the call to {@link PROBE}.
 */
const PROBED_VALUE = '__probed';

/**
 * The type of {@link PROBED_VALUE}: the tuple of the types inferred for the type parameters.
 */
const PROBED = '__Probed';

/**
 * The constraint of a type parameter of {@link PROBE} standing for one with a constraint: every type satisfies it, but as it
 * names a primitive type TypeScript infers the literals bound as they are (`'id' | 'name'`), which the constraint of the
 * class may require (`Key extends keyof Row`). With a default type, a parameter nothing is inferred for stays `unknown`.
 */
const KEEP_LITERALS = ' extends string | {} | null | undefined = unknown';

/**
 * What tells the types of the type parameters of a generic component or directive, on its element or in its arguments:
 * the type arguments, or the values bound to its properties, directly or in the branches of conditional bindings.
 */
type TypeParametersSource = Pick<ElementNode, 'typeArguments' | 'attributes' | 'conditionalBindings'>;

/**
 * Instantiates the type parameters of a generic component or directive, so that the types of its properties and events,
 * written in terms of its type parameters, resolve to the types of the template.
 *
 * As TypeScript does for a call, the type parameters are either all given or all inferred:
 * - when the template passes type arguments (`@@list<Row>(…)`, `<my-list(Row)>`), the class is instantiated with them
 *   only, each one written as is and mapped onto its span in the template (`List<Row>`): the type parameters left out
 *   take their default type, and TypeScript reports the ones without it. A type argument can name a type the template
 *   imports, even one named like the type parameter;
 * - otherwise, a type parameter gets the type TypeScript infers from the values bound to the properties, when it finds
 *   one: a call to a function declared with the same type parameters and the types of those properties infers them, as
 *   it does for a function. The call is not checked: the real checks of the bindings report its errors. A type parameter
 *   nothing is inferred for gets its default type, if it has one, or `any`.
 *
 * The type parameters are always read through the class instantiated with them, in a line mapped onto the type arguments
 * (or the selector of the directive, or the tag name of the element, when there are none), so that a type that doesn't
 * satisfy a constraint is reported there, or on the value it is inferred from when a single one gives it (see
 * `locateConstraintError`).
 *
 * The declarations of a generic component named by an element ref are written in the scope of the ref, which
 * is typed with the instantiation: their names end with a suffix telling them apart from the ones of the other elements
 * of the scope, and the instantiation is declared even when nothing is inferred.
 *
 * @param metadata - Metadata of the component or of the directive.
 * @param source - The type arguments the template passes, if any, and the bindings whose values the type parameters are
 *   inferred from.
 * @param ownerSpan - Span of the selector of the directive, or of the tag name of the element.
 * @param context - Current type-check scope.
 * @param suffix - The suffix of the names of the declarations of a component named by an element ref (see
 *   `getInstantiationSuffix`), `undefined` when they are written around the checks of the bindings.
 * @returns The metadata to check the bindings against, and the lines to write before the checks, `undefined` when the
 *   type parameters are neither declared nor inferred, and the instantiation needs no name.
 */
function instantiateTypeParameters<Metadata extends ComponentOrDirectiveMetadata>(metadata: Metadata, source: TypeParametersSource, ownerSpan: Span, context: TypeCheckContext, suffix?: string): { metadata: Metadata, declarations?: Line[] } {
  const { typeArguments } = source;
  const { typeParameters } = metadata;
  if (!typeParameters) {
    return { metadata };
  }

  const base = getOwnerType(metadata, false);
  const generic = getOwnerType(metadata, true);
  const instanceName = `${INSTANCE}${suffix ?? ''}`;
  const probedName = `${PROBED}${suffix ?? ''}`;

  if (typeArguments) {
    // Each type argument is written as is, mapped onto its own span, inside the instantiation mapped onto all of them
    let instance = `${base}<`;
    const segments = new Array<LineMapping>();
    for (let i = 0; i < typeArguments.length; i++) {
      const { text, span } = typeArguments[i];
      instance = `${instance}${i ? ', ' : ''}`;
      segments.push({ columnStart: instance.length, columnEnd: instance.length + text.length, original: span });
      instance = `${instance}${text}`;
    }

    const declaration = line(`type ${instanceName} = `, mappedSegments(`${instance}>`, getTypeArgumentsSpan(typeArguments), segments), ';');
    return { metadata: withOwnerType(metadata, generic, instanceName), declarations: [declaration] };
  }

  const probe = inferTypeParameters(metadata, base, source, context, suffix);

  // The parameters with a default type come last: the ones nothing gives a type to take it when the class is instantiated without them
  const firstDefault = typeParameters.findIndex(({ hasDefault }) => hasDefault);
  const given = new Array<string>();
  for (let i = 0; i < (firstDefault === -1 ? typeParameters.length : firstDefault); i++) {
    given.push(typeArgumentOf(probedName, !!probe, i));
  }

  let instance = instantiate(base, given);
  if (!probe) {
    // An element ref is typed with the instantiation, even when nothing is inferred
    return suffix === undefined
      ? { metadata: withOwnerType(metadata, generic, instance) }
      : { metadata: withOwnerType(metadata, generic, instanceName), declarations: [plain(`type ${instanceName} = ${instance};`)] };
  }

  /*
    The type arguments end with the last parameter a type is inferred for. TypeScript checks the ones of the branches not
    taken too, against constraints that may be `never` (`Key extends keyof Row`), which `any` does not satisfy: they are `never`.
    The conditions compare arrays: after `unknown extends X`, TypeScript takes every other `unknown` of the branch for an `X`
  */
  for (let i = firstDefault; i !== -1 && i < typeParameters.length; i++) {
    const last = `${probedName}[${i}]`;
    const inferred = [...given];
    for (let j = firstDefault; j < i; j++) {
      inferred.push(`unknown[] extends ${last}[] ? never : ${typeArgumentOf(probedName, true, j)}`);
    }

    inferred.push(`unknown[] extends ${last}[] ? never : ${last}`);
    instance = `unknown[] extends ${last}[] ? ${instance} : ${instantiate(base, inferred)}`;
  }

  return { metadata: withOwnerType(metadata, generic, instanceName), declarations: [...probe, line(`type ${instanceName} = `, mapped(instance, ownerSpan), ';')] };
}

/**
 * Writes the lines inferring the type parameters of a generic component or directive from the values bound to its properties: a
 * function declared with the same type parameters, whose parameters have the types of those properties, called with
 * the values, returns the inferred types. The function and its call are not checked (`@ts-ignore`, each on one line, see
 * {@link toSingleLine}): its type parameters have no constraint of their class (see {@link KEEP_LITERALS}), and a value that doesn't fit its property is reported by
 * the real checks of the bindings.
 *
 * The values are read where the call is, never in a function called later, where TypeScript would drop what an `@if`
 * around the element tells of a property (`user().address`). The ones bound to a property in the branches of conditional
 * bindings are what a function called at once returns, choosing them as the branches do, each narrowed by its conditions:
 * `(() => { if (root.on) { return (root.items); } throw 0; })()`.
 *
 * @param metadata - Metadata of the generic component or directive.
 * @param base - The type of the class, without type arguments.
 * @param source - The bindings of the properties.
 * @param context - Current type-check scope.
 * @param suffix - The suffix of the names of the declarations, if any (see {@link instantiateTypeParameters}).
 * @returns The lines declaring `Probed`, the tuple of the inferred types, `undefined` if no property bound can infer one.
 */
function inferTypeParameters(metadata: ComponentOrDirectiveMetadata, base: string, { attributes, conditionalBindings }: TypeParametersSource, context: TypeCheckContext, suffix = ''): Line[] | undefined {
  const typeParameters = metadata.typeParameters!;
  const names = typeParameters.map((_, index) => `P${index}`);
  // A `const` type parameter, or one with a constraint, infers the literal of a static value, which the others would widen to `string` anyway
  const literals = typeParameters.some(({ isConst, isConstrained }) => isConst || isConstrained);
  const owner = `${base}<${names.join(', ')}>`;
  const parameters = new Array<string>();
  const values = new Array<LinePart>();
  const addValue = (property: ComponentPropertyMetadata, ...value: LinePart[]): void => {
    if (values.length) {
      values.push(', ');
    }

    parameters.push(`value${parameters.length}: ReturnType<${owner}['${property.name}']>`);
    values.push(...value);
  };

  for (let i = 0; i < attributes.length; i++) {
    const { value, span } = attributes[i];
    const property = findInferringProperty(attributes[i], metadata);
    if (property && typeof value === 'object') {
      addValue(property, parenthesized(mappedInterpolation(value, context)));
    } else if (property) {
      addValue(property, mapped(literals ? toStringLiteral(value as string) : '\'\' as string', span));
    }
  }

  // Not mapped onto the template: the real checks of the branches are
  for (const property of collectBranchProperties(conditionalBindings, metadata)) {
    const lines = typeCheckConditionalBindings(conditionalBindings, context, (branch, branchContext) => branch.attributes.filter(attribute => findInferringProperty(attribute, metadata) === property).map(({ value }) => {
      if (typeof value === 'object') {
        return line('return (', mappedInterpolation(value, branchContext), ');');
      }

      return plain(literals ? `return ${toStringLiteral(value)};` : 'return \'\' as string;');
    }));
    addValue(property, `(() => { ${lines.map(({ text }) => text.trim()).join(' ')} throw 0; })()`);
  }

  if (!parameters.length) {
    return undefined;
  }

  const call = line(`const ${PROBED_VALUE}${suffix} = ${PROBE}${suffix}(`, ...values, ');');
  return [
    plain('// @ts-ignore'),
    plain(`function ${PROBE}${suffix}<${typeParameters.map(({ isConst, isConstrained }, index) => isConst ? `const ${names[index]}` : `${names[index]}${isConstrained ? KEEP_LITERALS : ''}`).join(', ')}>(${parameters.join(', ')}): [${names.join(', ')}] { return null!; }`),
    plain('// @ts-ignore'),
    { ...call, text: toSingleLine(call.text) },
    plain(`type ${PROBED}${suffix} = typeof ${PROBED_VALUE}${suffix};`)
  ];
}

/**
 * Finds the property an attribute binds, when its value tells the types of the type parameters of its class: the type of
 * a property is the one of the value of its accessor only when it is read from it, and a static value bound to an
 * `@Attribute` input is converted by the component, as in {@link typeCheckComponentAttributes}.
 *
 * @param attribute - The attribute.
 * @param metadata - Metadata of the generic component or directive.
 * @returns The property, `undefined` when the value tells no type.
 */
function findInferringProperty({ name, value }: AttributeNode, metadata: ComponentOrDirectiveMetadata): ComponentPropertyMetadata | undefined {
  const property = metadata.properties.get(name);
  return property?.type.startsWith('ReturnType<') && (property.attribute === undefined || typeof value === 'object') ? property : undefined;
}

/**
 * Collects the properties the branches of conditional bindings, nested ones included, bind to values telling the types
 * of the type parameters of their class (see {@link findInferringProperty}).
 *
 * @param conditionalBindings - The conditional bindings.
 * @param metadata - Metadata of the generic component or directive.
 * @returns The properties, each once.
 */
function collectBranchProperties(conditionalBindings: ConditionalBindingNode[], metadata: ComponentOrDirectiveMetadata): Set<ComponentPropertyMetadata> {
  const properties = new Set<ComponentPropertyMetadata>();
  for (const { branches } of conditionalBindings) {
    for (const branch of branches) {
      for (const attribute of branch.attributes) {
        const property = findInferringProperty(attribute, metadata);
        if (property) {
          properties.add(property);
        }
      }

      for (const property of collectBranchProperties(branch.conditionalBindings, metadata)) {
        properties.add(property);
      }
    }
  }

  return properties;
}

/**
 * Copies the metadata of a component or of a directive writing the types of its properties, events and content
 * templates in terms of another type of its class.
 *
 * @param metadata - Metadata of the component or of the directive.
 * @param from - The type of the class the types are written in terms of.
 * @param to - The type of the class to write them in terms of.
 * @returns The metadata, with `from` replaced by `to` in every type.
 */
function withOwnerType<Metadata extends ComponentOrDirectiveMetadata>(metadata: Metadata, from: string, to: string): Metadata {
  const properties = new Map<string, ComponentPropertyMetadata>();
  for (const [name, property] of metadata.properties) {
    properties.set(name, new ComponentPropertyMetadata(property.name, property.type.replaceAll(from, () => to), { required: property.required, alias: property.alias, declaration: property.declaration, exposed: property.exposed, attribute: property.attribute }));
  }

  const events = new Map<string, ComponentEventMetadata>();
  for (const [name, event] of metadata.events) {
    events.set(name, { ...event, type: event.type.replaceAll(from, () => to) });
  }

  const copy = { ...metadata, properties, events };
  if (metadata.type === 'component' && metadata.contentTemplates) {
    const contentTemplates = new Map<string, ComponentContentTemplateMetadata>();
    for (const [name, template] of metadata.contentTemplates) {
      contentTemplates.set(name, { ...template, type: template.type.replaceAll(from, () => to) });
    }

    (copy as ComponentMetadata).contentTemplates = contentTemplates;
  }

  return copy;
}

/**
 * Ensures every attribute bound to a directive matches one of its properties.
 *
 * @param attributes - The attribute nodes bound to the directive.
 * @param metadata - Metadata of the directive the attributes are bound to.
 * @param owner - The directive (`@@selector`) or the structural directive (`*selector`) the attributes are bound to, used in error messages.
 * @throws If an attribute doesn't match any property of the directive, or is the name of the property of an input declaring
 *   an alias, or a two-way binding binds no model of the directive.
 */
function assertDirectiveProperties(attributes: AttributeNode[], metadata: ComponentOrDirectiveMetadata, owner: string): void {
  for (let i = 0; i < attributes.length; i++) {
    const { name, span } = attributes[i];
    assertTwoWayBindable(attributes[i], metadata);
    if (!metadata.properties.has(name)) {
      assertNotAliasedProperty(attributes[i], metadata);
      throw new Error(`Unknown property "${name}" on ${owner} (${metadata.className} has no @Property with this name).`, { cause: span });
    }
  }
}

/**
 * Ensures the input a two-way binding binds (`[(value)]`) has its event of change (`valueChange`): a model (`@Model`),
 * or an input and an event named so (`@Property` and `@Event`). Any other attribute passes.
 *
 * @param attribute - The attribute node.
 * @param metadata - Metadata of the component or directive the attribute is bound to.
 * @throws If the attribute is bound by a two-way binding and the component or the directive has no input with its name or
 *   no event of change.
 */
function assertTwoWayBindable({ name, span, twoWay }: AttributeNode, metadata: ComponentOrDirectiveMetadata): void {
  const event = toModelChangeEvent(name);
  if (twoWay && !(metadata.properties.has(name) && metadata.events.has(event))) {
    throw new Error(`[(${name})] binds the input "${name}" and its event "${event}", which ${metadata.className} does not both declare: declare a model with @Model, or an input and an event with these names.`, { cause: span });
  }
}

/**
 * Ensures an attribute matching no input is not the name of the property of an input declaring an alias, which is bound
 * only by its alias: the name of its property would be an attribute of the element, which the input never reads.
 *
 * @param attribute - The attribute node, matching no input.
 * @param metadata - Metadata of the component or directive the attribute is bound to.
 * @throws If the attribute is the name of the property of an input declaring an alias.
 */
function assertNotAliasedProperty({ name, span }: AttributeNode, metadata: ComponentOrDirectiveMetadata): void {
  for (const property of metadata.properties.values()) {
    if (property.name === name && property.alias && !property.exposed) {
      // A directive has no attribute of its own: only the element of a component has one with the name of the property
      const attribute = metadata.type === 'component' ? `, or write the attribute of the element with attr.${name}="…"` : '';
      throw new Error(`"${name}" is the property of an input of ${metadata.className} declaring the alias "${property.alias}": bind it as ${property.alias}="…"${attribute}.`, { cause: span });
    }
  }
}

/**
 * Ensures the required properties bound in a branch of a conditional binding are bound whatever branch
 * is selected: a required property the selected branch doesn't bind, or bound by a conditional binding
 * that may select no branch at all, would be left without a value.
 *
 * @param attributes - The attribute nodes bound in the branch.
 * @param metadata - Metadata of the component or directive the attributes are bound to.
 * @param owner - The element (`<tag-name>`) or the directive (`@@selector`) the attributes are bound to, used in error messages.
 * @param alwaysBoundAttributes - Names of the attributes the conditional bindings of the owner bind whatever branch is selected.
 * @throws If a required property is bound in the branch without being bound whatever branch is selected.
 */
function assertRequiredPropertiesAlwaysBound(attributes: AttributeNode[], metadata: ComponentOrDirectiveMetadata, owner: string, alwaysBoundAttributes: ReadonlySet<string>): void {
  for (let i = 0; i < attributes.length; i++) {
    const { name, span } = attributes[i];
    if (metadata.properties.get(name)?.required && !alwaysBoundAttributes.has(name)) {
      throw new Error(`Required property "${name}" of ${owner} must always be bound: bind it in every branch of its conditional binding, which an @else, a @default or @default never; closes, or outside of it.`, { cause: span });
    }
  }
}

/**
 * Lists the properties of a component or a directive an element using it must bind.
 *
 * @param metadata - Its metadata.
 * @returns The names of the attributes binding them, in a new set.
 */
function getRequiredProperties(metadata: ComponentOrDirectiveMetadata): Set<string> {
  const required = new Set<string>();
  for (const [name, property] of metadata.properties) {
    if (property.required) {
      required.add(name);
    }
  }

  return required;
}

/**
 * Collects the names of the attributes a list of conditional bindings binds whatever branch is selected.
 *
 * A conditional binding always binds an attribute when it always selects a branch, i.e. it ends with an
 * `@else` or a `@default` branch, or is a `@switch` ending with `@default never;` (whose cases the type-check requires
 * to cover every value), and each of its branches binds the attribute: directly, or through the
 * conditional bindings nested in the branch, which must in turn always bind it.
 *
 * @param conditionalBindings - The conditional bindings declared on an element, in a directive or in a branch.
 * @returns The names of the attributes bound whatever branch is selected.
 */
function getAlwaysBoundAttributes(conditionalBindings: ConditionalBindingNode[]): Set<string> {
  const alwaysBoundAttributes = new Set<string>();

  for (let i = 0; i < conditionalBindings.length; i++) {
    const conditionalBinding = conditionalBindings[i];
    const { branches } = conditionalBinding;

    /*
      Without an `@else`, a `@default` branch or a `@default never;` closing it, a conditional binding may select no branch
      at all; a `@switch` holding nothing but `@default never;` has no branch, binding nothing
    */
    if (!branches.length || (branches.at(-1)!.condition !== null && !(conditionalBinding.type === ASTNodeType.SwitchBinding && conditionalBinding.exhaustive))) {
      continue;
    }

    const [first, ...others] = branches.map(branch => new Set([
      ...branch.attributes.map(({ name }) => name),
      ...getAlwaysBoundAttributes(branch.conditionalBindings)
    ]));

    for (const name of first) {
      if (others.every(boundInBranch => boundInBranch.has(name))) {
        alwaysBoundAttributes.add(name);
      }
    }
  }

  return alwaysBoundAttributes;
}

/**
 * Type-checks attributes bound to component or directive properties, checking each value
 * `satisfies` the property's declared type. Expression values are checked
 * against the resolved expression, literal values as a `string`. Attributes
 * that don't match a property are written into the element, checked as on a native one, unless they are the name of the property of an input declaring an alias.
 * An attribute written with `attr.` is never a property: its expression is checked as on a native element.
 *
 * A property is an input, so it always needs a value: the form without one (`<my-el label>`), which is only valid
 * for the attributes of a native element, is rejected.
 *
 * @param attributes - The attribute nodes to type-check.
 * @param metadata - Metadata of the component or directive the attributes are bound to.
 * @param context - Current type-check scope.
 * @param element - The element of the component, or the one the directive is applied to.
 * @returns The generated type-check lines, one block per bound property.
 * @throws If a property is bound without a value, an attribute is the name of the property of an input declaring an alias,
 *   a two-way binding binds no model, or an attribute that is not an input is one the browser runs (see
 *   {@link assertSafeBinding}).
 */
function typeCheckComponentAttributes(attributes: AttributeNode[], metadata: ComponentOrDirectiveMetadata, context: TypeCheckContext, element: ElementNode): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < attributes.length; i++) {
    const { name, value, span, bare, attribute } = attributes[i];
    // Written with `attr.`, the attribute of the element takes any value, as on a native element
    if (attribute !== undefined) {
      assertSafeBinding(attributes[i], element, context);
      if (typeof value !== 'string') {
        lines.push(line(mappedRenderedValue(value, context, getWrittenRole(name))));
      }

      continue;
    }

    assertTwoWayBindable(attributes[i], metadata);
    const property = metadata.properties.get(name);
    if (!property) {
      assertNotAliasedProperty(attributes[i], metadata);
      // Not an input: the value is written into the attribute of the element
      assertSafeBinding(attributes[i], element, context);
      if (typeof value === 'object') {
        lines.push(line(mappedRenderedValue(value, context, getWrittenRole(name))));
      }
    } else if (property.attribute !== undefined && typeof value !== 'object') {
      // A static value goes into the attribute writing the input, which the component converts as any HTML
      continue;
    } else {
      if (bare) {
        throw new Error(`Property "${name}" needs a value: write ${name}="…" or ${name}="{ expression }". An attribute without a value is only valid on a native element, or on an input declaring @Attribute.`, { cause: span });
      }

      if (typeof value === 'object') {
        // `satisfies` and the type are mapped onto the binding, as TypeScript reports a value that doesn't satisfy the type on `satisfies`
        lines.push(plain('{'), ...indentLines([line(parenthesized(mappedInterpolation(value, context)), ' ', mapped(`satisfies ${property.type}`, span), ';')]), plain('}'));
      } else {
        // A static value is checked as its literal, so that it fits an input typed by a union of literals
        lines.push(line(mapped(`${toStringLiteral(value)} satisfies ${property.type};`, span)));
      }
    }
  }

  return lines;
}

/**
 * Type-checks event bindings against the component's or directive's `@Event`s, typing `$event` as
 * `CustomEvent<payload type>`, or `CustomEvent<null>` for an event without payload (see {@link typeCheckEvent}).
 * An event not declared as an `@Event` is a native event of the element the component is, or the directive is
 * applied to, since its listener is attached to the element (see {@link typeCheckNativeEvent}): an event name the
 * element doesn't declare either, such as a misspelled `@Event` or an event bubbling up from the content of the
 * element, is a warning. A key event (`keydown.enter`) is always the native event it names first, `keydown`.
 *
 * @param events - The event nodes to type-check.
 * @param metadata - Metadata of the component or directive emitting the events.
 * @param nativeEvents - What types the native events of the element.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines, one call per event, wrapped in a block when it declares `$event`.
 */
function typeCheckComponentEvents(events: EventNode[], metadata: ComponentOrDirectiveMetadata, nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    const declared = event.key ? undefined : metadata.events.get(event.name);

    // An event without payload is emitted without detail, which the CustomEvent sets to null
    lines.push(...(declared
      ? typeCheckEvent(event, `globalThis.CustomEvent<${declared.type === 'void' ? 'null' : declared.type}>`, context)
      : typeCheckNativeEvent(event, nativeEvents, context)
    ));
  }

  return lines;
}

/**
 * Type-checks the bindings of a native element, or of a custom element of another library: attributes, events and
 * conditional bindings.
 *
 * @param node - The element node.
 * @param nativeEvents - What types the native events of the element and of the directives applied to it.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines.
 * @throws If the element declares type arguments: only a web component imported in the template has a class to pass them
 *   to, or a two-way binding: only a component or a directive declares models.
 */
function typeCheckNativeBindings(node: ElementNode, nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  if (node.typeArguments) {
    throw new Error(`<${node.tagName}> declares type arguments, but only a WebComponent imported in the template can declare them.`, { cause: getTypeArgumentsSpan(node.typeArguments) });
  }

  return [
    ...typeCheckNativeAttributes(node.attributes, node, context),
    ...typeCheckClassBindings(node.classBindings, context),
    ...typeCheckClassBindings(node.partBindings, context),
    ...typeCheckStyleBindings(node.styleBindings, context),
    ...typeCheckNativeEvents(node.events, nativeEvents, context),
    ...typeCheckConditionalBindings(node.conditionalBindings, context, (branch, branchContext) => [
      ...typeCheckNativeAttributes(branch.attributes, node, branchContext),
      ...typeCheckClassBindings(branch.classBindings, branchContext),
      ...typeCheckClassBindings(branch.partBindings, branchContext),
      ...typeCheckStyleBindings(branch.styleBindings, branchContext),
      ...typeCheckNativeEvents(branch.events, nativeEvents, branchContext),
      ...typeCheckDirectives([...branch.directives, ...branch.structuralDirectives], node, nativeEvents, branchContext)
    ])
  ];
}

/**
 * Ensures a binding writing an attribute of an element does not write one the browser runs, or one lifting a restriction,
 * unless the `rejectUnsafeBindings` option of `security` is `false`: an event handler attribute (any name starting with
 * `on`, as Angular checks it) or a `srcdoc` on any element (see `describeUnsafeAttribute`), the attributes restricting
 * the page of an `<iframe>`, the `attributeName` of an SVG animation and the values of one animating an `href`, the
 * `http-equiv` of a `<meta>` and the `content` of a refresh (see `describeUnsafeElementAttribute`, reading the static
 * attributes of the element). A value written in the template is the author's own, and is allowed, except in a branch of
 * a conditional binding for:
 * - a restriction of an `<iframe>`: chosen when the page of the frame changes, it is written while that page is already
 *   loading without it, and the element shows a restriction the page does not have;
 * - the attribute making a URL of another one, on an element applying directives (see {@link exposesHostAttributes}):
 *   the runtime checks the host attributes of a directive with the attributes the element has once it starts.
 *
 * @param attribute - The attribute node, written with `attr.` or not.
 * @param element - The element holding it, or the one a directive is applied to.
 * @param context - Current type-check scope.
 * @throws If the attribute is bound to an expression and the browser runs its value, or it lifts a restriction, or if a
 *   branch of a conditional binding writes a restriction of an `<iframe>`, or makes a URL of another attribute of an
 *   element applying directives.
 */
function assertSafeBinding(node: AttributeNode, element: ElementNode, context: TypeCheckContext): void {
  const { name, attribute, value, span } = node;
  if (!context.rejectUnsafeBindings) {
    return;
  }

  const written = attribute ?? name;
  if (typeof value === 'string') {
    const restrictsFrame = isFramePolicyAttribute(element.tagName, written);
    // The attributes of the element itself are always on it: any other one is of a branch
    if (!restrictsFrame && !exposesHostAttributes(element.tagName, written, value) || element.attributes.includes(node)) {
      return;
    }

    if (restrictsFrame) {
      throw new Error(`${name} in a conditional binding of an <iframe> restricts only the page it loads next, not the one already loading: write it outside of the binding, or choose between two <iframe> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`, { cause: span });
    }

    if (appliesDirectives(element, element.conditionalBindings)) {
      throw new Error(`${name}="${value}" in a conditional binding of a <${element.tagName}> applying directives makes the browser follow a URL one of them may have written in another attribute, which no check reaches: write it outside of the binding, or choose between two <${element.tagName}> with an @if block, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`, { cause: span });
    }

    return;
  }

  const unsafe = describeUnsafeAttribute(written) ?? describeUnsafeInBranches(element, node, written);
  if (unsafe) {
    throw new Error(`Binding ${name} ${unsafe}, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.`, { cause: span });
  }
}

/**
 * Tells whether an element applies custom directives, itself or in a branch of its conditional bindings.
 *
 * @param element - The element, or a branch.
 * @param conditionalBindings - Its conditional bindings.
 * @returns `true` when it applies one.
 */
function appliesDirectives({ directives }: Pick<ElementNode, 'directives'>, conditionalBindings: readonly ConditionalBindingNode[]): boolean {
  return !!directives.length || conditionalBindings.some(({ branches }) => branches.some(branch => appliesDirectives(branch, branch.conditionalBindings)));
}

/**
 * Tells whether a static attribute of an element makes a URL of the value of another one, which a host attribute of a
 * directive may write (see `describeUnsafeElementAttribute`): the `attributeName` of an SVG animation of an `href`, the
 * `http-equiv` of a refresh.
 *
 * @param tagName - The tag name of the element.
 * @param written - The name of the attribute.
 * @param value - Its value.
 * @returns `true` when it does.
 */
function exposesHostAttributes(tagName: string, written: string, value: string): boolean {
  const reader = { getAttribute: (read: string) => written.toLowerCase() === read.toLowerCase() ? value : undefined };
  return !!(describeUnsafeElementAttribute(tagName, 'to', reader) ?? describeUnsafeElementAttribute(tagName, 'content', reader));
}

/**
 * Tells why binding an attribute of an element is unsafe for a static attribute that may apply with it (see
 * `describeUnsafeElementAttribute`), written on the element or in any branch of its conditional bindings:
 * `<set @if (on) { attributeName="href" } @if (url) { to="{ url }" } />` animates an `href` once both apply.
 *
 * N.B. Each static attribute is read alone: the reasons read one attribute at most, whose name the attributes applying
 * together write once (`assertUniqueAttributes`), the branches of one conditional binding giving it other values.
 *
 * @param element - The element.
 * @param binding - The attribute bound, of the element or of one of its branches.
 * @param name - The name of the attribute bound.
 * @returns What the binding does and what to do instead, `undefined` for an attribute that is safe to bind.
 */
function describeUnsafeInBranches(element: ElementNode, binding: AttributeNode, name: string): string | undefined {
  // Most attributes are safe, or unsafe, whatever the others are: only the ones asking for another walk the branches
  let readsOther = false;
  const alone = describeUnsafeElementAttribute(element.tagName, name, {
    getAttribute: () => {
      readsOther = true;
      return undefined;
    }
  });
  if (!readsOther) {
    return alone;
  }

  const applied = listAppliedAttributes(element.attributes, element.conditionalBindings, binding);
  for (let i = 0; i < applied.length; i++) {
    const { name: writtenName, attribute = writtenName, value } = applied[i];
    const unsafe = describeUnsafeElementAttribute(element.tagName, name, {
      getAttribute: read => typeof value === 'string' && attribute.toLowerCase() === read.toLowerCase() ? value : undefined
    });
    if (unsafe) {
      return unsafe;
    }
  }

  return undefined;
}

/**
 * Lists the attributes that may apply to an element together with one of them: its own and the ones of the branches of
 * its conditional bindings, nested ones included, but for the branches a branch holding that attribute excludes.
 *
 * @param attributes - The attributes of the element, or of a branch.
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @param binding - The attribute, one of the element or of one of its branches.
 * @returns The attributes, that one included.
 */
function listAppliedAttributes(attributes: readonly AttributeNode[], conditionalBindings: readonly ConditionalBindingNode[], binding: AttributeNode): AttributeNode[] {
  const applied = [...attributes];
  for (let i = 0; i < conditionalBindings.length; i++) {
    const inBranches = conditionalBindings[i].branches.map(branch => listAppliedAttributes(branch.attributes, branch.conditionalBindings, binding));
    const holding = inBranches.find(branchAttributes => branchAttributes.includes(binding));
    applied.push(...holding ?? inBranches.flat());
  }

  return applied;
}

/**
 * Type-checks the expression attributes of a native element by emitting each
 * resolved expression as a statement. Literal attributes are skipped.
 *
 * @param attributes - The attribute nodes to type-check.
 * @param element - The element, whose tag name the error messages and the checks of the attributes read.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines, one per expression attribute.
 * @throws If an attribute is bound by a two-way binding: a native element, or a custom element of another library, has no
 *   model, or binds an attribute the browser runs (see {@link assertSafeBinding}).
 */
function typeCheckNativeAttributes(attributes: AttributeNode[], element: ElementNode, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < attributes.length; i++) {
    const { name, value, span, twoWay } = attributes[i];
    if (twoWay) {
      throw new Error(`[(${name})] binds a model of a component or of a directive: <${element.tagName}> is not a component imported in the template.`, { cause: span });
    }

    assertSafeBinding(attributes[i], element, context);
    if (typeof value !== 'string') {
      lines.push(line(mappedRenderedValue(value, context, getWrittenRole(name))));
    }
  };

  return lines;
}

/**
 * Tells how the template uses the value of an attribute it writes.
 *
 * @param name - The name of the attribute.
 * @returns The name itself for the ones holding a list of names or of properties, which an object cannot be, `text` otherwise.
 */
function getWrittenRole(name: string): RenderedValue['role'] {
  return name === 'class' || name === 'style' || name === 'part' ? name : 'text';
}

/**
 * Type-checks the classes or the parts toggled on an element, native or not, by emitting each expression as a
 * statement: a value of any type toggles the class or the part, by whether it is truthy.
 *
 * @param classBindings - The class or part binding nodes to type-check.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines, one per binding.
 */
function typeCheckClassBindings(classBindings: ReadonlyArray<ClassBindingNode | PartBindingNode>, context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < classBindings.length; i++) {
    lines.push(line(mappedRenderedValue(classBindings[i].value, context, 'condition')));
  }

  return lines;
}

/**
 * Type-checks the style properties set on an element, native or not: the value of a property with a unit must be a
 * number, written followed by the unit, the one of any other property a string or a number, and `null` and `undefined`
 * leave the property to the other sources writing it.
 *
 * @param styleBindings - The style binding nodes to type-check.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines, one per style binding.
 */
function typeCheckStyleBindings(styleBindings: StyleBindingNode[], context: TypeCheckContext): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < styleBindings.length; i++) {
    const { value, unit } = styleBindings[i];
    const checked = parenthesized(mappedInterpolation(value, context));
    lines.push(line(checked, ' ', mapped(`satisfies ${unit ? 'number' : 'string | number'} | null | undefined;`, checked.span)));
  }

  return lines;
}

/**
 * Type-checks the event bindings of a native element (see {@link typeCheckNativeEvent}).
 *
 * @param events - The event nodes to type-check.
 * @param nativeEvents - What types the native events of the element.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines, one call per event, wrapped in a block when it declares `$event`.
 */
function typeCheckNativeEvents(events: EventNode[], nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  return events.flatMap(event => typeCheckNativeEvent(event, nativeEvents, context));
}

/**
 * Type-checks the binding of a native event of an element, typing `$event` through the event map of the element (see
 * {@link typeCheckEvent}), e.g. `MouseEvent` for `click`, the one of a key event by its event (`KeyboardEvent` for
 * `keydown.enter`), and `Event` for an event the map does not declare, such as an event dispatched by the content of the
 * element bubbling up to it (`any` on a custom element of another library, see {@link getNativeEventType}).
 *
 * With the `strictEvents` option, the name of an event that is not a key event, or a modifier of other frameworks read as
 * the key (`keydown.prevent`), is checked against the event map, on a
 * line of its own (`'bubbling' satisfies keyof HTMLElementEventMap;`), whether the handler is passed `$event` or not,
 * and the check is recorded: TypeScript rejecting it is a warning (see `findEventCheck`). The names of the events of a
 * custom element of another library are not checked, since it may dispatch events of its own.
 *
 * @param event - The event node to type-check.
 * @param nativeEvents - What types the native events of the element.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines: the check of the name, if any, then the call.
 */
function typeCheckNativeEvent(event: EventNode, nativeEvents: NativeEvents, context: TypeCheckContext): Line[] {
  const { name, key, span, nameSpan } = event;
  const lines = typeCheckEvent(event, getNativeEventType(nativeEvents, key?.event ?? name), context);
  const modifiers = describeEventModifiers(name);
  if (key && !modifiers || nativeEvents.foreign || !context.strictEvents) {
    return lines;
  }

  context.recordEventCheck({
    span,
    nameSpan,
    message: `'${name}' is not an event of <${nativeEvents.tagName}>: ${modifiers ?? 'the listener hears it only when it is dispatched on the element, or bubbles up to it from its content (composed, to leave a shadow root). Set "strictEvents": false in xaendar.json to turn this warning off.'}`
  });
  return [line(mappedEventName(`'${name}' satisfies keyof ${nativeEvents.eventMap};`, event)), ...lines];
}

/**
 * Describes what to write in place of the modifiers other frameworks give a listener (`(click.stop)`), which a template
 * does not have.
 *
 * @param name - The name of the event, as written.
 * @returns What to write, `undefined` when the name does not end with modifiers.
 */
function describeEventModifiers(name: string): string | undefined {
  const [event, ...modifiers] = name.split('.');
  if (!modifiers.length || modifiers.some(modifier => !EVENT_METHODS.has(modifier) && !LISTENER_OPTIONS.has(modifier))) {
    return undefined;
  }

  const options = modifiers.filter(modifier => LISTENER_OPTIONS.has(modifier));
  const calls = modifiers.filter(modifier => EVENT_METHODS.has(modifier)).map(modifier => `$event.${EVENT_METHODS.get(modifier)}()`);
  const listener = options.length ? `@HostListener('${event}', { ${options.map(option => `${option}: true`).join(', ')} }) in the class of the component, or of a directive` : `(${event})`;
  return `a listener has no ${modifiers.map(modifier => `.${modifier}`).join(' nor ')}. Write ${listener}${calls.length ? `, and call ${calls.join(' and ')} in the method` : ''}.`;
}

/**
 * Resolves the handler of an event binding as the generated code does, its keys included (`handlers[kind]` reads
 * `root.handlers[root.kind]`), but for its head, read on `root` unless it is a member, a variable of the template or a
 * name the template imports: a listener calls a method of the component, of one of its members or of an element ref,
 * never a global (`alert`, `console.log`). A head that is a reserved word (`delete`) can only be a method of the
 * component, read on `root` as the generated code reads it on `this` (see `parseReservedHandler`). A handler without a
 * head (`!save`, see `readHandlerHead`) is an expression as any other, written as the generated code writes it.
 *
 * @param handler - The handler, as written.
 * @param handlerSpan - The span of the handler in the template.
 * @param context - Current type-check scope.
 * @param segments - The mappings of the handler, filled in place: the whole handler onto its span (the handler alone,
 *   when it is written as is after its receiver), then finer ones, within its span.
 * @returns The start of the call, up to its arguments, and what closes it after them.
 */
function resolveHandler(handler: string, handlerSpan: Span, context: TypeCheckContext, segments: LineMapping[]): [start: string, end: string] {
  const handlerSegments = new Array<LineMapping>();
  const reserved = parseReservedHandler(handler, handlerSpan.start);
  if (reserved) {
    // `this.<handler>`, its keys resolved: `this` becomes `root`, as long, so that the mappings stay where they are
    const resolved = `${ROOT_NODE}${resolveExpression(reserved, context, { resolver: 'root', preserveTypeScript: true }, handlerSegments).expression.slice('this'.length)}`;
    segments.push({ columnStart: ROOT_RECEIVER.length, columnEnd: resolved.length, original: handlerSpan });
    for (let i = 0; i < handlerSegments.length; i++) {
      const { columnStart, columnEnd, original } = handlerSegments[i];
      // The receiver is not written in the template: a segment starting with it maps what follows it, the head first
      const receiver = handlerSpan.start - original.start;
      segments.push(receiver > 0 ? { columnStart: columnStart + receiver, columnEnd, original: { start: handlerSpan.start, end: original.end } } : handlerSegments[i]);
    }

    return [`${resolved}(`, ')'];
  }

  const head = readHandlerHead(handler);
  let resolved = resolveExpression(validateExpression(handler, handlerSpan.start).node, context, narrowingOptions(context), handlerSegments).expression;
  let shift = 0;
  let end = ')';
  if (resolved.startsWith('(') && resolved.endsWith(')')) {
    /*
      It starts with a signal an `@if` narrows, its call written first (`(root.menu(), __if12_menu.close)`): the arguments go
      inside the parentheses, or TypeScript would call the method on no object
    */
    resolved = resolved.slice(0, -1);
    end = '))';
  } else if (head && !resolved.startsWith(ROOT_RECEIVER) && !context.hasUnresolvableIdentifier(head.name) && !context.getImportedIdentifier(head.name)) {
    // A global, left as written
    resolved = `${ROOT_RECEIVER}${resolved}`;
    shift = ROOT_RECEIVER.length;
  }

  // One to one onto the handler when it is written as is after its receiver, as the editor maps a position through it
  const start = resolved.endsWith(handler) ? resolved.length - handler.length : 0;
  segments.push({ columnStart: start, columnEnd: resolved.length, original: handlerSpan });
  for (let i = 0; i < handlerSegments.length; i++) {
    const { columnStart, columnEnd, original } = handlerSegments[i];
    // The handler of a two-way binding, `count.set`, writes `.set` after its signal, the only part the template writes
    if (original.start < handlerSpan.end) {
      segments.push({ columnStart: columnStart + shift, columnEnd: Math.min(columnEnd + shift, resolved.length), original: { start: original.start, end: Math.min(original.end, handlerSpan.end) } });
    }
  }

  return [`${resolved}(`, end];
}

/**
 * Type-checks an event binding by emitting a call to the handler on `root`, or as written for a handler the template
 * imports, with its resolved arguments, each one cast to the type of its cast, if any (see `castExpression`).
 * When an argument reads `$event`, whole or in part, the call is wrapped in a block declaring `$event` with the type
 * of the event, so that the following events can declare it again. An argument that is the beginning of `$event` is
 * declared there too, as the member of the component it may name.
 *
 * @param event - The event node to type-check.
 * @param eventType - The type of `$event`.
 * @param context - Current type-check scope.
 * @returns The generated type-check lines: the call, wrapped in a block when it declares `$event`.
 */
function typeCheckEvent(event: EventNode, eventType: string, context: TypeCheckContext): Line[] {
  const { handler, handlerSpan, parameters, casts, span } = event;
  const eventContext = new TypeCheckContext(context);
  const members = new Array<Line>();
  eventContext.addUnresolvableIdentifier('$event');
  for (let i = 0; i < parameters.length; i++) {
    /*
      The beginning of `$event` is left as written, not read from the component, so that TypeScript proposes `$event`;
      declared once, at its first argument
    */
    const parameter = parameters[i];
    if (isEventBeginning(parameter) && parameter.text !== '$event' && parameters.findIndex(other => isIdentifier(other) && other.text === parameter.text) === i) {
      eventContext.addUnresolvableIdentifier(parameter.text);
      /*
        It may be the whole name of a member of the component (`$`, `$e`): the name left as written is then a constant
        holding the member, declared beside `$event`. Not for a variable of the template or an import, read as written
      */
      const member = resolveExpression(parameter, context, { resolver: 'root', preserveTypeScript: true }).expression;
      if (member !== parameter.text) {
        // Mapped whole onto the argument, where an unknown member is reported: its columns are the ones of the call
        members.push(line(`const ${parameter.text} = `, mapped(member, getTemplateSpan(parameter)!), ';'));
      }
    }
  }

  /*
    The whole call is mapped onto the span of the event binding (the whole `(click)="handler($event)"`),
    the handler onto its name and each argument finely, like any other expression.

    A handler on a variable of the template (`item.set()`, `dialog.showModal()`) or one the template imports (`track()`,
    `analytics.track()`) is called as written, as the generated code does, any other one as a method on the component
  */
  const segments = new Array<LineMapping>();
  // A handler reading the event itself (`$event.preventDefault()`) reads the `$event` declared, as the generated code does
  const readsOwnEvent = handlerReadsEvent(handler);
  let handlerContext = context;
  if (readsOwnEvent) {
    handlerContext = new TypeCheckContext(context);
    handlerContext.addUnresolvableIdentifier('$event');
  }

  const [start, end] = resolveHandler(handler, handlerSpan, handlerContext, segments);
  let call = start;

  for (let i = 0; i < parameters.length; i++) {
    const separator = i ? ', ' : '';
    const argumentSegments = new Array<LineMapping>();
    const resolved = resolveExpression(parameters[i], eventContext, narrowingOptions(eventContext), argumentSegments).expression;
    const cast = casts?.get(i);
    const argument = cast ? castExpression(parameters[i], resolved, argumentSegments, cast) : resolved;
    const column = call.length + separator.length;

    for (let j = 0; j < argumentSegments.length; j++) {
      const { columnStart, columnEnd, original } = argumentSegments[j];
      segments.push({ columnStart: column + columnStart, columnEnd: column + columnEnd, original });
    }

    call = `${call}${separator}${argument}`;
  }

  context.recordRenderedValue({ start: span.start, role: 'listener' });
  const callLine = line(mappedSegments(`${call}${end};`, span, segments));

  return readsOwnEvent || passesEvent(parameters)
    ? [
      plain('{'),
      ...indentLines([
        line(mappedEventName(`let $event!: ${eventType};`, event)),
        ...members,
        callLine
      ]),
      plain('}')
    ]
    : [callLine];
}

/**
 * Maps a text typing an event by its name (e.g. `let $event!: HTMLElementEventMap['click'];`) onto the span of the
 * event binding, and the name quoted in it onto the name of the event, where TypeScript reports an unknown event: the
 * beginning of the name of a key event, its event (`keydown` of `keydown.enter`).
 *
 * @param text - The text typing the event.
 * @param event - The event binding.
 * @returns The mapped fragment.
 */
function mappedEventName(text: string, { span, name, nameSpan, key }: EventNode): LinePart {
  const typed = key?.event ?? name;
  const nameColumn = text.indexOf(`'${typed}'`) + 1;
  return mappedSegments(text, span, nameColumn ? [{ columnStart: nameColumn, columnEnd: nameColumn + typed.length, original: { start: nameSpan.start, end: nameSpan.start + typed.length } }] : []);
}

/**
 * Tells whether an event binding passes `$event` to its handler: an argument reads it, whole or in part, as in
 * `$event`, `$event.target` or `format($event.detail)`.
 *
 * The beginning of `$event` being written (`$`, `$ev`…) counts too, so that `$event` is declared, and TypeScript
 * proposes it: the incomplete name itself is reported by TypeScript, as it is not declared.
 *
 * @param parameters - The parameters of the event binding.
 * @returns `true` if one of the parameters reads `$event`, or is its beginning, `false` otherwise.
 */
function passesEvent(parameters: Expression[]): boolean {
  return parameters.some(parameter => isEventBeginning(parameter) || readsEvent(parameter));
}

/**
 * Tells whether an expression is `$event`, or the beginning of it being written (`$`, `$ev`…).
 *
 * @param expression - The expression.
 * @returns `true` if the expression is an identifier `$event` starts with.
 */
function isEventBeginning(expression: Expression): expression is Identifier {
  return isIdentifier(expression) && expression.text.startsWith('$') && '$event'.startsWith(expression.text);
}

/**
 * Emits the type-check lines of the attributes, events and directives of a branch of a conditional binding, in the scope
 * of the branch: the one of its chain, where the signals its conditions narrow are read through their constants.
 */
type BranchBindings = (branch: ConditionalBindingBranchNode, context: TypeCheckContext) => Line[];

/**
 * Type-checks conditional bindings as real, nested TypeScript control flow, exactly like the `@if`
 * and `@switch` blocks declared in the template content: an `@if` chain becomes an `if` / `else if` / `else`
 * chain and a `@switch` a `switch` statement. Conditions and expressions are therefore checked (and narrow
 * inside their block), while the bound attributes/events/directives of each branch are checked by `bindings`,
 * exactly as if they were declared directly on the element or on the directive.
 *
 * @param conditionalBindings - The conditional bindings to type-check.
 * @param context - Current type-check scope.
 * @param bindings - Emits the type-check lines for the attributes, events and directives of a single branch.
 * @returns The generated type-check lines.
 */
function typeCheckConditionalBindings(conditionalBindings: ConditionalBindingNode[], context: TypeCheckContext, bindings: BranchBindings): Line[] {
  const lines = new Array<Line>();

  for (let i = 0; i < conditionalBindings.length; i++) {
    const conditionalBinding = conditionalBindings[i];
    lines.push(...(conditionalBinding.type === ASTNodeType.SwitchBinding
      ? typeCheckSwitchBinding(conditionalBinding, context, bindings)
      : typeCheckIfBinding(conditionalBinding, context, bindings)
    ));
  }

  return lines;
}

/**
 * Type-checks the content of a branch of a conditional binding: its bindings, followed by the conditional bindings
 * nested in it.
 *
 * @param branch - The branch.
 * @param context - Current type-check scope.
 * @param bindings - Emits the type-check lines for the attributes, events and directives of a single branch.
 * @returns The generated type-check lines, indented.
 */
function typeCheckBranch(branch: ConditionalBindingBranchNode, context: TypeCheckContext, bindings: BranchBindings): Line[] {
  return indentLines([
    ...bindings(branch, context),
    ...typeCheckConditionalBindings(branch.conditionalBindings, context, bindings)
  ]);
}

/**
 * Type-checks an `@if` conditional binding as a real TypeScript `if` / `else if` / `else` chain,
 * which gives each branch the negated narrowing of every condition preceding it.
 *
 * As in an `@if` block, the signals the conditions call are read, in the whole chain, through constants declared before
 * it (see `narrowSignals`), so that `@if (user()) { title="{ user().name }" }` reads a user that is not `null`.
 *
 * @param node - The `@if` conditional binding to type-check.
 * @param context - Current type-check scope.
 * @param bindings - Emits the type-check lines for the attributes, events and directives of a single branch.
 * @returns The generated type-check lines.
 */
function typeCheckIfBinding(node: IfBindingNode, context: TypeCheckContext, bindings: BranchBindings): Line[] {
  const { branches } = node;
  const chainContext = new TypeCheckContext(context);
  narrowSignals(branches.flatMap(({ condition }) => condition ?? []), `__if${node.span.start}`, context, chainContext);
  const contents = branches.map(branch => typeCheckBranch(branch, chainContext, bindings));
  const lines = declareNarrowedSignals(chainContext);

  for (let i = 0; i < branches.length; i++) {
    const { condition, span } = branches[i];

    lines.push(
      // Only the first branch opens the chain, only the `@else` one has no condition
      condition
        ? line(i ? 'else if (' : 'if (', mappedCondition(condition, chainContext, span), ') {')
        : plain('else {'),
      ...contents[i],
      plain('}')
    );
  }

  return lines;
}

/**
 * Type-checks a `@switch` conditional binding as a real TypeScript `switch` statement, which validates
 * each `@case` value against the type of the expression and narrows the expression inside each branch, with the signals
 * it calls (see `narrowSignals`).
 *
 * The `@case`s sharing a branch are emitted as stacked `case` labels sharing the same body. A `@switch` ending with
 * `@default never;` requires its cases to cover every value of the expression (see `typeCheckExhaustiveDefault`).
 *
 * @param node - The `@switch` conditional binding to type-check.
 * @param context - Current type-check scope.
 * @param bindings - Emits the type-check lines for the attributes, events and directives of a single branch.
 * @returns The generated type-check lines.
 */
function typeCheckSwitchBinding(node: SwitchBindingNode, context: TypeCheckContext, bindings: BranchBindings): Line[] {
  const { branches, exhaustive, span } = node;
  const switchContext = new TypeCheckContext(context);
  narrowSignals([node.expression], `__switch${span.start}`, context, switchContext, true);
  const lines = new Array<Line>();
  for (let i = 0; i < branches.length; i++) {
    const branch = branches[i];
    const labels = branch.condition?.map((condition, index) => line('case ', mappedCaseValue(condition, branch.conditionSpans[index], switchContext), ':')) ?? [plain('default:')];

    lines.push(...indentLines([
      ...labels,
      ...typeCheckBranch(branch, switchContext, bindings),
      ...indentLines([plain('break;')])
    ]));
  }

  if (exhaustive) {
    lines.push(...indentLines(typeCheckExhaustiveDefault(span, exhaustive, context)));
  }

  return [
    ...declareNarrowedSignals(switchContext),
    ...typeCheckSwitchHeader(node.expression, span, !!exhaustive, switchContext),
    ...lines,
    plain('}')
  ];
}

/**
 * Returns the type of `$event` for a native event: the type the event map of the element declares for the event name,
 * or, for an event the map doesn't declare, `Event`, or `any` on a custom element of another library, which may
 * dispatch events of its own. The type is inferred instead of indexed, since TypeScript checks an indexed access even in
 * the branch of a conditional type that excludes it.
 *
 * @param nativeEvents - What types the native events of the element the event is bound to.
 * @param name - Name of the event.
 * @returns The conditional type typing `$event`.
 */
function getNativeEventType({ eventMap, foreign }: NativeEvents, name: string): string {
  return `(${eventMap} extends { '${name}': infer Event } ? Event : ${foreign ? 'any' : 'globalThis.Event'})`;
}

/**
 * Writes the instantiation of a generic class with some type arguments.
 *
 * @param base - The name of the class.
 * @param names - The type arguments, none for the class without them.
 * @returns The type.
 */
function instantiate(base: string, names: readonly string[]): string {
  return names.length ? `${base}<${names.join(', ')}>` : base;
}

/**
 * Writes the type argument inferred for a type parameter by the probe of the class: `any` when nothing gives it a type.
 *
 * @param probedName - The name of the type of the inferred type arguments.
 * @param probed - Whether the probe is written.
 * @param index - The index of the type parameter.
 * @returns The type argument.
 */
function typeArgumentOf(probedName: string, probed: boolean, index: number): string {
  return probed ? `unknown[] extends ${probedName}[${index}][] ? any : ${probedName}[${index}]` : 'any';
}
