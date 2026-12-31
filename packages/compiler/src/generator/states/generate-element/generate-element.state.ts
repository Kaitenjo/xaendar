import type { KeyEventFilter } from '@xaendar/internals';
import type { AsyncFunction, Function } from '@xaendar/types';
import type { Expression } from 'typescript';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ClassBindingNode } from '../../../parser/types/nodes/class-binding-node.type';
import { ConditionalBindingBranchNode } from '../../../parser/types/nodes/conditional-binding-branch-node.type';
import { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';
import { DirectiveNode } from '../../../parser/types/nodes/directive-node.type';
import { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { EventNode } from '../../../parser/types/nodes/event-node.type';
import type { StructuralDirectiveNode } from '../../../parser/types/nodes/structural-directive-node.type';
import type { PartBindingNode } from '../../../parser/types/nodes/part-binding-node.type';
import type { StyleBindingNode } from '../../../parser/types/nodes/style-binding-node.type';
import { parseReservedHandler, validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { isStructuralElement } from '../../../parser/utils/scope-declarations/scope-declarations.utils';
import type { ComponentPropertyMetadata } from '../../../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import { mapContentTemplates } from '../../../utils/content-templates/content-templates.utils';
import { getChildrenNamespace, getElementNamespace } from '../../../utils/element-namespace/element-namespace.utils';
import { getElementSelector, isCustomElementSelector, splitScopedSelector } from '../../../utils/element-selector/element-selector.utils';
import { handlerReadsEvent, readsEvent } from '../../../utils/event-reads/event-reads.utils';
import { GeneratorContext } from '../../context/context';
import type { DescriptorOwner } from '../../types/descriptor-owner.type';
import { GeneratorTransitionFunctionReturnType } from '../../types/generator-transition-function-return-type.type';
import type { ScopeKind } from '../../types/scope-kind.type';
import type { StylingAttributeName } from '../../types/styling-attribute-name.type';
import type { StylingExpressions } from '../../types/styling-expressions.type';
import type { TemplateListenerCode } from '../../types/template-listener-code.type';
import { appendBlockPosition, appendContainer, rendersBlock } from '../../utils/block-position/block-position.utils';
import { resolveCaseValues } from '../../utils/case-values/case-values.utils';
import { getElementIdentifier, isConstantExpression, joinVariables, resolveExpression, toStringLiteral } from '../../utils/generator/generator.utils';
import { deferLateAttributes, orderLateAttributes, splitPictureAttributes } from '../../utils/late-attributes/late-attributes.utils';
import { declareExpression, toArrayLiteral, toObjectLiteral, toRoleName } from '../../utils/module-code/module-code.utils';
import { isTrustedAttribute } from '../../utils/trusted-attributes/trusted-attributes.utils';
import { STYLING_SHIFT, describeStyling, getDirectiveOrder, orderDirectives, splitStylingAttributes, toTokensText } from '../../utils/styling/styling.utils';
import { readScopeReference } from '../../utils/scope-reference/scope-reference.utils';
import { getTextSeparators, readsContentAsText } from '../../utils/text-separators/text-separators.utils';
import { declareTextBinding } from '../generate-text-and-interpolation/generate-text-and-interpolation.state';
import { appendUrlCheck, getUrlCheck } from '../../utils/url-check/url-check.utils';

/**
 * The functions the nodes of an element need, by name (see `GeneratorTransitionFunctionReturnType`).
 */
type FunctionsToProcess = NonNullable<GeneratorTransitionFunctionReturnType['functionsToProcess']>;

/**
 * Generates code for an HTML element node: creates the DOM element, sets attributes,
 * attaches event listeners, applies conditional bindings and directives, appends it to the parent,
 * and recursively processes children.
 *
 * The element is described by a constant of the module (`td0$element`, see `RenderElement` of the runtime), which
 * the function of the runtime chosen from what it holds receives (see `getRenderFunction`): its tag, its static
 * attributes when no other source writes them (`statics`, names and values), its other attributes, its listeners, its
 * conditional bindings, its directives, its children, and its element ref. Every expression it holds is a function of the
 * module, named after the element and the role of the expression (`tr0$class`, `td0$on_click`), which the runtime calls
 * with the component and the context: nothing of it is created at each render. The lists the element does not declare are left
 * out, and so is the namespace of an HTML element: an SVG or a MathML one, which the compiler knows from its place in the
 * template, names its namespace, so that the runtime creates it there wherever it is rendered, in a block, in a template
 * declared in an `<svg>` and rendered elsewhere, or in the HTML of a `<foreignObject>`.
 *
 * The children are rendered by the runtime, since an element applying structural directives is created, and created
 * again, by the runtime only while they allow it: from their descriptions, for a text held alone (`text`) and for texts,
 * interpolations and plain elements (see `listChildren`), otherwise through the function the constant names, which
 * receives the context the children are rendered in, whose strategy gets their nodes, created or adopted from the HTML
 * rendered on the server.
 * A standard `<template>` element has no function of the children: its constant holds the HTML of its static content
 * (`content`), which the runtime assigns to the `innerHTML` of a `<template>` it creates.
 * Its `class` and its `style` are described one each (see `mapStyling`), merged key by key with the other sources writing
 * them: `styling` flags the states the runtime creates before applying them (see `stylingFlags`). The other attributes
 * of a component, or of an element applying directives, are merged with the ones the component and the directives write
 * with their host attributes: `shared` lists them, each flagged in its descriptor, and `sharedAlways` tells the runtime
 * to create the states of all of them, when a branch applies directives (see `_prepareAttributes`).
 * The conditional bindings declared on the element are split in two lists: the descriptors of the element bindings
 * leave out the structural directives, the ones of the structural conditional bindings keep only them.
 *
 * @param node - The `ElementNode` to process.
 * @param parentNode - Variable name of the parent DOM node to append to.
 * @param index - The position of the element among its siblings.
 * @param generatorContext - Current render scope context.
 * @param anchor - The node the element is rendered before, `null` to append it.
 * @param _separated - Unused: an element is never separated from a text.
 * @param last - Whether the element is the last node of its parent: applying structural directives, it is a block
 *   rendered without anchor (see `isLastRenderedChild`).
 * @returns The generated code and the function rendering the children, if any.
 */
export async function generateElement(node: ElementNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, _separated = false, last = false): Promise<GeneratorTransitionFunctionReturnType> {
  const functionsToProcess: FunctionsToProcess = new Map();
  const { description, render } = await describeElement(node, parentNode, index, generatorContext, last, functionsToProcess);
  const element = generatorContext.declareConstant(`${getElementIdentifier(node, parentNode, index)}$element`, description);
  return { code: [`${render}(${parentNode}, context, ${anchor}, ${element});`], functionsToProcess };
}

/**
 * Describes an element: the object its constant holds, or the item of the list of the children of its parent (see
 * {@link generateElement}, {@link listChildren}).
 *
 * @param node - The element.
 * @param parentNode - Variable name of its parent.
 * @param index - The position of the element among its siblings.
 * @param generatorContext - Current render scope context.
 * @param last - Whether the element is the last node of its parent.
 * @param functionsToProcess - Receives the functions rendering its children, or the ones of the elements inside it.
 * @returns The code of the description, and the name of the function of the runtime rendering it.
 */
async function describeElement(node: ElementNode, parentNode: string, index: string, generatorContext: GeneratorContext, last: boolean, functionsToProcess: FunctionsToProcess): Promise<{ description: string; render: string }> {
  const tagName = node.tagName;
  // The name its component is looked up by: the `is` of a customized built-in element, the tag name of any other element
  const selector = getElementSelector(node);
  const nodeName = getElementIdentifier(node, parentNode, index);
  // A custom element of another library has no metadata: it is generated like a native element
  const isCustomElement = isCustomElementSelector(selector) && !generatorContext.isForeignElement(selector);
  const structural = isStructuralElement(node);
  const owner: DescriptorOwner = { name: nodeName, tagName, generatorContext };
  /*
    An element structural directives are applied to is rendered in a scope of its own, which the runtime creates and
    clears with it: its bindings, its directives and its children are resolved in a generator context standing for it,
    while the structural directives are bound in the scope of the element
  */
  const elementOwner: DescriptorOwner = structural ? { name: nodeName, tagName, generatorContext: new GeneratorContext(generatorContext, undefined, 'runtime') } : owner;
  orderDirectives(node);
  // The attributes the component or the directives may write too, collected while the bindings are mapped
  const branchDirectives = !!(branchStyling(node.conditionalBindings) & 8);
  const shared = isCustomElement || node.directives.length || branchDirectives ? new Array<string>() : undefined;
  // The static attributes of a native element no other source writes, a flat list of names and values
  const statics = shared || node.is || selector.includes('-') ? undefined : new Array<string>();
  // Its static `class` and `part` join them when no other source of the template writes them (see `stylingFlags`)
  const liftable = statics && !structural ? ~branchStyling(node.conditionalBindings) & 5 : 0;
  const [early, late] = statics && tagName === 'img' && generatorContext.inPicture ? splitPictureAttributes(node.attributes) : [node.attributes, []];
  const bindings = deferLateAttributes(tagName, { ...node, attributes: early });
  const [attributes, written] = await mapBindings(bindings, elementOwner, selector, isCustomElement, false, false, shared, statics, liftable);
  const events = mapEvents(node.events, elementOwner);
  const conditionalBindings = await mapConditionalBindings(bindings.conditionalBindings, elementOwner, selector, isCustomElement, false, shared);
  const directives = await mapDirectives(node.directives, elementOwner);
  const structuralDirectives = await mapStructuralDirectives(node.structuralDirectives, owner);
  const structuralConditionalBindings = await mapStructuralConditionalBindings(node.conditionalBindings, owner);
  // The children of a standard <template> are its static content, written as HTML
  const hasChildren = node.content === undefined && !!node.children.length;
  const namespace = getElementNamespace(tagName, generatorContext.namespace);
  const childrenNamespace = getChildrenNamespace(tagName, namespace, node.attributes);
  const text = hasChildren ? describeOnlyText(node, nodeName, structural, childrenNamespace, generatorContext) : undefined;
  const listed = hasChildren && text === undefined && !structural && isListable(node, childrenNamespace, generatorContext)
    ? await listChildren(node, nodeName, getChildrenContext(generatorContext, tagName, childrenNamespace), functionsToProcess)
    : undefined;
  const members = [`tagName: '${tagName}'`];
  // An element of a scope is created by the registry of the scope, which decides its class
  if (node.scope !== undefined) {
    members.push(`scope: ${readScopeReference(await generatorContext.cache?.getOrInsert(selector), selector, generatorContext)}`);
  }

  // A customized built-in element is created with its `is`, which decides its class
  if (node.is) {
    members.push(`is: ${toStringLiteral(node.is)}`);
  }

  appendNamespace(members, namespace);
  appendList(members, 'statics', statics ?? []);
  appendList(members, 'attributes', attributes);
  appendList(members, 'events', events);
  appendList(members, 'conditionalBindings', conditionalBindings);
  appendList(members, 'directives', directives);
  appendList(members, 'structuralDirectives', structuralDirectives);
  appendList(members, 'structuralConditionalBindings', structuralConditionalBindings);
  const styling = stylingFlags(node, written, structural);
  if (styling) {
    members.push(`styling: ${styling}`);
  }

  if (shared?.length) {
    members.push(`shared: ${toArrayLiteral(shared.map(toStringLiteral))}`);
    if (branchDirectives) {
      members.push('sharedAlways: true');
    }
  }

  if (text !== undefined) {
    members.push(`text: ${text}`);
  } else if (listed) {
    members.push(`children: ${toArrayLiteral(listed)}`);
  } else if (hasChildren) {
    members.push(`children: ${nodeName}Children`);
  }

  if (late.length) {
    generatorContext.addRuntimeHelper({ module: '@xaendar/core', name: '_bindOnceInserted' });
    members.push(`children: /* @__PURE__ */ _bindOnceInserted(${toArrayLiteral(await mapAttributes(late, elementOwner, selector, false, false, false))})`);
  }

  if (node.content) {
    members.push(`content: ${toStringLiteral(node.content)}`);
  }

  const templates = isCustomElement ? mapContentTemplates(node, generatorContext) : undefined;
  if (templates) {
    appendList(members, 'templates', templates);
  }

  /*
    The element ref naming the element, declared by the scope rendering it (an element structural directives are applied
    to declares none), is initialized in its slot once the element is created
  */
  if (node.ref) {
    members.push(`ref: '${node.ref.name}'`, `refSlot: ${generatorContext.addressOf(node.ref.name)!.slot}`);
  }

  // Only an element applying structural directives is a block: its slot is the one of its anchor, if it has one
  appendBlockPosition(members, last && structural, structural && last ? undefined : generatorContext.allocateNodeSlot());
  if (structural) {
    appendContainer(members, generatorContext);
  }

  const merged = !!(shared?.length || styling);
  const directed = !!(directives.length || conditionalBindings.length);
  const contents = node.content !== undefined || !!templates?.length;
  const render = structural ? '_renderStructuralElement' : getRenderFunction(contents, merged, directed, isCustomElement, !!node.ref);
  if (hasChildren && text === undefined && !listed) {
    functionsToProcess.set(`${nodeName}Children`, {
      fn: {
        node,
        parentNode: nodeName,
        /*
          The content of an element a structural directive is applied to is a scope of its own, created and destroyed with
          it, and the children of an element opening a namespace are generated in it, so that their elements name it: at
          runtime they are rendered in the context of the element all the same. The content of an element a structural
          directive is applied to rendering a block opens a runtime scope even without names, which holds the container of
          the block (see `allocateContainer`)
        */
        context: structural
          ? createChildrenContext(elementOwner.generatorContext, tagName, childrenNamespace, rendersBlock(node.children) ? 'scope' : 'declarations')
          : getChildrenContext(generatorContext, tagName, childrenNamespace)
      },
      // The function takes the context of the element instead, when it renders the children in it (see `Generator`)
      args: [nodeName, 'parentContext']
    });
  }

  return { description: toObjectLiteral(members), render };
}

/**
 * Gives the context generating the children of an element applying no structural directive: the one of the element,
 * unless it opens a namespace, whose elements name it, or it is a `<picture>`, whose image is written differently.
 *
 * @param generatorContext - The context of the element.
 * @param tagName - The tag name of the element.
 * @param childrenNamespace - The namespace of its children.
 * @returns The context.
 */
function getChildrenContext(generatorContext: GeneratorContext, tagName: string, childrenNamespace: ElementNamespace): GeneratorContext {
  return childrenNamespace === generatorContext.namespace && tagName !== 'picture'
    ? generatorContext
    : createChildrenContext(generatorContext, tagName, childrenNamespace, 'declarations');
}

/**
 * Creates a context generating the children of an element.
 *
 * @param generatorContext - The context of the element.
 * @param tagName - The tag name of the element.
 * @param childrenNamespace - The namespace of its children.
 * @param scopeKind - Whether the children have a scope of the runtime (see `ScopeKind`).
 * @returns The context.
 */
function createChildrenContext(generatorContext: GeneratorContext, tagName: string, childrenNamespace: ElementNamespace, scopeKind: ScopeKind): GeneratorContext {
  const context = new GeneratorContext(generatorContext, childrenNamespace, scopeKind);
  context.inPicture = tagName === 'picture';
  return context;
}

/**
 * Tells whether the children of an element are described as a list (see {@link listChildren}): texts, interpolations and
 * elements `_renderPlainElement` renders whatever their bindings, which hold no ref, directive, conditional binding nor
 * static content, and are no component. The runtime tells by itself the texts the server separates (see
 * `getTextSeparators`), but in an element whose content the parser reads as text, where it separates none.
 *
 * @param node - The element.
 * @param childrenNamespace - The namespace of its children.
 * @param generatorContext - The context of the element, telling the custom elements of other libraries.
 * @returns `true` when they are.
 */
function isListable({ tagName, children }: ElementNode, childrenNamespace: ElementNamespace, generatorContext: GeneratorContext): boolean {
  return (childrenNamespace !== 'html' || !readsContentAsText(tagName)) && children.every(child => {
    if (child.type === ASTNodeType.Text || child.type === ASTNodeType.Interpolation) {
      return true;
    }

    if (child.type !== ASTNodeType.Element || child.ref || child.content !== undefined || child.directives.length || child.conditionalBindings.length || child.structuralDirectives.length) {
      return false;
    }

    const selector = getElementSelector(child);
    return !isCustomElementSelector(selector) || generatorContext.isForeignElement(selector);
  });
}

/**
 * Describes the children of an element as a list, which the constant of the element holds and the runtime walks (see
 * `RenderElement.children`): a static text as its literal, an interpolation as its binding (see `declareTextBinding`),
 * an element as its description, whose own children are a list too when they can be.
 *
 * N.B. Deliberate, for the size of the bundles: a function rendering the children costs its code, a call and a constant
 * per child, and most elements of a template hold nothing else. Do not generate one where a list is enough.
 *
 * @param node - The element, whose children can be listed (see {@link isListable}).
 * @param nodeName - The name of the element, which its children are named after.
 * @param context - The context of the children.
 * @param functionsToProcess - Receives the functions rendering the children of the elements listed.
 * @returns The code of the items.
 */
async function listChildren({ children }: ElementNode, nodeName: string, context: GeneratorContext, functionsToProcess: FunctionsToProcess): Promise<string[]> {
  const items = new Array<string>();
  // The nodes of the list are inside the element: no scope tracks them
  const { tracksNodes } = context;
  context.tracksNodes = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === ASTNodeType.Text) {
      items.push(toStringLiteral(child.value));
    } else if (child.type === ASTNodeType.Interpolation) {
      items.push(declareTextBinding(child, nodeName, i.toString(), context));
    } else {
      items.push((await describeElement(child as ElementNode, nodeName, i.toString(), context, false, functionsToProcess)).description);
    }
  }

  context.tracksNodes = tracksNodes;
  return items;
}

/**
 * Writes the code of the text an element holds alone, which goes into its constant in place of a function rendering its
 * children (see `RenderElement.text`): a static text as its literal, an interpolation as its binding, declared in the
 * scope of the element (see `declareTextBinding`), when the server writes `<!---->` before it, as the runtime adopts it,
 * and the element opens no namespace. An element applying structural directives, whose children are a scope of their
 * own, keeps its function.
 *
 * @param node - The element.
 * @param nodeName - The name of the element.
 * @param structural - Whether structural directives are applied to the element.
 * @param childrenNamespace - The namespace of its children.
 * @param generatorContext - The context of the element.
 * @returns The code, `undefined` when the children are rendered by a function.
 */
function describeOnlyText(node: ElementNode, nodeName: string, structural: boolean, childrenNamespace: ElementNamespace, generatorContext: GeneratorContext): string | undefined {
  const { children } = node;
  if (structural || children.length !== 1) {
    return undefined;
  }

  const [onlyChild] = children;
  if (onlyChild.type === ASTNodeType.Text) {
    return toStringLiteral(onlyChild.value);
  }

  return onlyChild.type === ASTNodeType.Interpolation && childrenNamespace === generatorContext.namespace && getTextSeparators(children, node.tagName, childrenNamespace, generatorContext)[0] ? declareTextBinding(onlyChild, nodeName, '0', generatorContext) : undefined;
}

/**
 * Chooses the function of the runtime rendering an element applying no structural directive from what it holds, so that
 * the code rendering what no element of the application holds stays out of its bundle (see `_renderPlainElement` of the
 * runtime).
 *
 * @param contents - Whether it holds content templates, or the static content of a `<template>`.
 * @param merged - Whether it holds shared attributes, or styling another source may write (see `stylingFlags`).
 * @param directed - Whether it applies directives or conditional bindings.
 * @param component - Whether it is a component.
 * @param ref - Whether it holds a ref.
 * @returns The name of the function.
 */
function getRenderFunction(contents: boolean, merged: boolean, directed: boolean, component: boolean, ref: boolean): string {
  if (contents) {
    return '_renderBoundElement';
  }

  // Only the component writes beside the template: what merges the two comes with the host attributes of the components
  if (merged) {
    return component && !directed ? '_renderComponentElement' : '_renderBoundElement';
  }

  if (directed) {
    return '_renderDirectiveElement';
  }

  return ref ? '_renderRefElement' : '_renderPlainElement';
}

/**
 * Appends the namespace of an element to the members of its configuration, as the runtime reads it (see
 * `RenderElementNamespace`): `1` for SVG, `2` for MathML, nothing for HTML.
 *
 * N.B. Deliberate, to save memory: nothing for an HTML element, nearly every element, whose configuration keeps the shape
 * it had, and a number for the others, instead of the factory each context held and the context the children of an
 * `<svg>` needed only to change it. Do not write the namespace of an HTML element.
 *
 * @param members - The members of the object literal being written.
 * @param namespace - The namespace of the element.
 */
function appendNamespace(members: string[], namespace: ElementNamespace): void {
  switch (namespace) {
    case 'svg':
      members.push('namespace: 1');
      break;

    case 'mathml':
      members.push('namespace: 2');
      break;
  }
}

/**
 * Appends a list member of the configuration of an element, a directive or a branch, unless the list is empty: the
 * runtime reads a list left out as empty.
 *
 * @param members - The members of the object literal being written.
 * @param name - The name of the member.
 * @param items - The code of the items of the list.
 */
function appendList(members: string[], name: string, items: readonly string[]): void {
  if (items.length) {
    members.push(`${name}: ${toArrayLiteral(items)}`);
  }
}

/**
 * Declares the function of the module computing the value of an expression of an element (see `declareExpression`).
 *
 * @param owner - The element.
 * @param role - What the expression is, the part of the name of the function after `$`.
 * @param expression - The resolved expression.
 * @param parameters - The parameters of the function. Defaults to the context alone.
 * @returns The name of the function.
 */
function declareElementExpression(owner: DescriptorOwner, role: string, expression: string, parameters?: string): string {
  return declareExpression(owner.generatorContext, `${owner.name}$${role}`, expression, parameters);
}

/**
 * Maps attribute nodes to their descriptors.
 *
 * An input of a component or of a directive, known from the metadata of its owner, is set by the name of its property,
 * never by its alias, through the setters of the inputs: an element whose class is not defined yet, e.g. one of a
 * component loaded lazily, holds the value until the class recovers it. An input a host directive of the component
 * exposes is set by the name it is exposed with, through the setters of the exposed inputs (`_setExposedInput`…), which
 * write into the instance of the directive, never through a property of the element; its `unbind` is
 * `_resetExposedInput`. Every attribute of a directive is one of its inputs, since a directive has no underlying attribute.
 * The text of an input an attribute writes (`@Attribute`) goes into the attribute, which the component converts: the
 * static one of the template (`_setAttributeInput`), or the one an extension replaced it with (`replacesText`,
 * `_setReactiveAttributeInput`), whose setters the template then imports by itself.
 * A value is a literal, written once, or an expression, a function of the module named after the element and the
 * attribute: one reading no name is evaluated once (`_setExpressionProperty`, `_setExpressionInput`), any other one is a
 * binding (`_setReactiveProperty`, `_setReactiveInput`) the runtime runs again when a signal it reads changes,
 * receiving in `reads` the names of the variables of the template it reads, so that it runs again when they change too.
 * Attributes declared inside a conditional binding also get the `unbind` applied when their
 * branch is no longer the selected one: a property of a custom element or of a directive, known from
 * the metadata of its owner, is reset at runtime to the default value its owner declares, any other
 * attribute is removed.
 * A required property gets no `unbind`, since the branch selected next binds it again.
 * An attribute written with `attr.` (`attr.title`) is always the attribute of the element, written with the setters of
 * the attributes (`_setAttribute`, `_setExpressionAttribute`, `_setReactiveAttribute`), which look up no input, even
 * when the component declares one with its name.
 * The attributes of an element whose component or directives may write them too are flagged `shared` and collected,
 * so that the runtime merges them with the host attributes writing them (see `_prepareAttributes`).
 *
 * The attributes the browser reads with others of the element are written after them (see `orderLateAttributes`), a static
 * one among the bindings when it waits for a bound one.
 *
 * @param declared - The attribute nodes to map onto the element or the directive.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param target - The tag name of the element, or the selector of the directive as applied in templates (`@@selector`), the attributes are bound to.
 * @param isCustomElement - Whether the owner is a custom element.
 * @param isDirective - Whether the owner is a directive.
 * @param conditional - Whether the attributes are declared inside a conditional binding.
 * @param shared - Collects the attributes, which are not inputs, other sources may write too: `undefined` when no other
 *   source writes the attributes of the element.
 * @param statics - Collects the names and the values of the static attributes of a native element no other source
 *   writes, which the runtime writes from a flat list instead of a descriptor each (see `RenderElement.statics`):
 *   `undefined` for any other element.
 * @returns The code of the descriptors, one per attribute.
 * @throws If the metadata of a directive property can't be resolved, or a two-way binding binds no input.
 */
async function mapAttributes(declared: AttributeNode[], owner: DescriptorOwner, target: string, isCustomElement: boolean, isDirective: boolean, conditional: boolean, shared?: string[], statics?: string[]): Promise<string[]> {
  const mappedAttributes = new Array<string>();
  const { generatorContext } = owner;
  const [attributes, afterBindings] = isDirective ? [declared, undefined] : orderLateAttributes(owner.tagName, declared);
  // Native elements have no metadata
  const metadata = attributes.length && (isCustomElement || isDirective) ? await generatorContext.cache?.getOrInsert(target) : undefined;
  for (let i = 0; i < attributes.length; i++) {
    const { name, value, twoWay, attribute } = attributes[i];
    const trusted = typeof value === 'string' && !isDirective && isTrustedAttribute(owner.tagName, attribute ?? name);
    if (statics && typeof value === 'string' && !trusted && !afterBindings?.has(attributes[i])) {
      statics.push(toStringLiteral(attribute ?? name), toStringLiteral(value));
      continue;
    }

    const input = attribute === undefined ? metadata?.properties.get(name) : undefined;
    if (twoWay && !input) {
      throw new Error(`[(${name})] binds a model of a component or of a directive: ${target} has no input "${name}"`, { cause: attributes[i].span });
    }

    if (isDirective && !input) {
      // Unlike components, a non-recognized property cannot be applied as an attribute on the DOM element itself
      throw new Error(`Unable to resolve the metadata of property "${name}" of ${target}`, { cause: attributes[i].span });
    }

    // A static value of an input an attribute writes goes into the attribute, which the component converts
    const attributeInput = (typeof value === 'string' || value.replacesText) && input?.attribute !== undefined && !input.exposed ? input.attribute : undefined;
    if (attributeInput !== undefined && typeof value === 'string') {
      const attributeMembers = [`name: ${toStringLiteral(attributeInput)}`, `value: ${toStringLiteral(value)}`, 'setter: _setAttributeInput'];
      if (conditional) {
        attributeMembers.push('unbind: _removeAttributeInput');
      }

      mappedAttributes.push(toObjectLiteral(attributeMembers));
      continue;
    }

    const property = attributeInput ?? attribute ?? (input && !input.exposed ? input.name : name);
    const members = [`name: '${property}'`];
    if (shared && !input) {
      members.push('shared: true');
      if (!shared.includes(property)) {
        shared.push(property);
      }
    }

    // The family of the setters: an input, one a host directive exposes, an attribute written with `attr.`, or any other attribute
    const kind = getSetterFamily(input, attribute, attributeInput !== undefined);
    // The setter evaluating the expression once, which runs a binding again too: `undefined` for a descriptor written once
    let update: string | undefined;
    let role = '';
    let reads: string | undefined;
    if (typeof value === 'string') {
      // Only an attribute no other source writes: the runtime writes the shared ones from what it keeps of all of them
      const setter = trusted && !input && !shared ? '_setTrustedProperty' : `_set${kind}`;
      members.push(`value: ${toStringLiteral(value)}`, `setter: ${setter}`);
      if (setter === '_setTrustedProperty') {
        generatorContext.addRuntimeHelper({ module: '@xaendar/core', name: setter });
      }
    } else {
      const { expression, variables } = resolveExpression(value.expression, generatorContext);
      const once = `_setExpression${kind}`;
      role = isDirective ? `${toRoleName(target.slice(2))}_${toRoleName(property)}` : toRoleName(attribute === undefined ? property : name);
      members.push(`value: ${declareElementExpression(owner, role, expression)}`);
      // A URL written into the attribute is checked by the runtime, as the security of the project asks
      const check = input ? undefined : getUrlCheck(owner.tagName, property, value);
      if (check) {
        appendUrlCheck(members, check);
      }

      if (isConstantExpression(value.expression)) {
        members.push(`setter: ${once}`);
      } else {
        update = once;
        reads = generatorContext.getReads(variables);
        members.push(`setter: _setReactive${kind}`);
        appendReads(members, reads);
      }

      // Imported only by the templates an extension writes such a text in, not by every one as the other setters
      if (attributeInput !== undefined) {
        generatorContext.addRuntimeHelper({ module: '@xaendar/core', name: once });
        if (update) {
          generatorContext.addRuntimeHelper({ module: '@xaendar/core', name: '_setReactiveAttributeInput' });
        }
      }
    }

    if (conditional) {
      /*
        A required property has no default value to be reset to, and it doesn't need one: the typechecker
        accepts it inside a conditional binding only when every branch binds it, up to an `@else` or a
        `@default` one, so the branch selected next always binds it again.
      */
      if (attributeInput !== undefined) {
        members.push('unbind: _removeAttributeInput');
      } else if (!input) {
        members.push('unbind: _removeAttribute');
      } else if (!input.required) {
        members.push(`unbind: ${input.exposed ? '_resetExposedInput' : '_resetProperty'}`);
      }
    }

    mappedAttributes.push(update ? declareAttribute(owner, role, update, members, reads) : toObjectLiteral(members));
  }

  return mappedAttributes;
}

/**
 * Gives the family of the setters of an attribute, the end of their names (`_set…`, `_setExpression…`, `_setReactive…`).
 *
 * @param input - The input it binds, if any.
 * @param attribute - The attribute an attribute written with `attr.` names, if it is one.
 * @param converted - Whether its text goes into the attribute writing the input, which the component converts.
 * @returns `AttributeInput` for that text, `ExposedInput` for an input a host directive exposes, `Input` for another one,
 *   `Attribute` for an attribute written with `attr.`, `Property` for any other attribute.
 */
function getSetterFamily(input: ComponentPropertyMetadata | undefined, attribute: string | undefined, converted: boolean): string {
  if (converted) {
    return 'AttributeInput';
  }

  if (input) {
    return input.exposed ? 'ExposedInput' : 'Input';
  }

  return attribute === undefined ? 'Property' : 'Attribute';
}

/**
 * Writes the descriptor of a binding of an element, an attribute or a class: rendered in a scope of the compiler, it is a
 * constant of the module, named after the element and its role (`td0$class$binding`), which the layout of the scope lists
 * (see `declareBinding`), otherwise an object literal of the list holding it.
 *
 * @param owner - The element.
 * @param role - The role of the binding.
 * @param update - The callback of the binding: the setter evaluating the expression once.
 * @param members - The members of the descriptor.
 * @param reads - The constant listing the variables of the template the binding reads, if any.
 * @returns The code of the descriptor.
 */
function declareAttribute(owner: DescriptorOwner, role: string, update: string, members: string[], reads: string | undefined): string {
  return owner.generatorContext.declareBinding(`${owner.name}$${role}$binding`, members, update, !!reads) ?? toObjectLiteral(members);
}

/**
 * Maps the bindings of an element, or of a branch of one of its conditional bindings, to their descriptors: its `class`
 * and its `style`, each one described once (see {@link mapStyling}), unless the component declares an input with their
 * name, then its other attributes and its inputs (see {@link mapAttributes}). The bindings of a directive are its
 * inputs.
 *
 * @param bindings - The attributes, the classes and the style properties bound.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param target - The tag name of the element, or the selector of the directive as applied in templates (`@@selector`).
 * @param isCustomElement - Whether the owner is a custom element.
 * @param isDirective - Whether the owner is a directive.
 * @param conditional - Whether the bindings are declared inside a conditional binding.
 * @param shared - Collects the attributes other sources may write too (see {@link mapAttributes}).
 * @param statics - Collects the static attributes of a native element no other source writes (see {@link mapAttributes}).
 * @param liftable - Which of its static `class` (`1`) and `part` (`4`) join them: the ones no other source of the
 *   template writes.
 * @returns The code of the descriptors, and what they write: `1` for `class`, `2` for `style`, `4` for `part`.
 * @throws If the metadata of a directive property can't be resolved.
 */
async function mapBindings({ attributes, classBindings, styleBindings, partBindings }: Pick<ElementNode, 'attributes' | 'classBindings' | 'styleBindings' | 'partBindings'>, owner: DescriptorOwner, target: string, isCustomElement: boolean, isDirective: boolean, conditional: boolean, shared?: string[], statics?: string[], liftable = 0): Promise<[descriptors: string[], styling: number]> {
  if (isDirective) {
    return [await mapAttributes(attributes, owner, target, false, true, conditional), 0];
  }

  // Native elements have no metadata
  const metadata = isCustomElement && attributes.length ? await owner.generatorContext.cache?.getOrInsert(target) : undefined;
  const [rest, classAttribute, styleAttribute, partAttribute] = splitStylingAttributes(attributes, name => !!metadata?.properties.has(name));
  const mapped = new Array<string>();
  let styling = 0;
  const classes = liftStyling(statics, liftable & 1, classAttribute, classBindings) ? undefined : mapStyling('class', classAttribute, classBindings, owner, conditional);
  if (classes) {
    mapped.push(classes);
    styling |= 1;
  }

  const style = mapStyling('style', styleAttribute, styleBindings, owner, conditional);
  if (style) {
    mapped.push(style);
    styling |= 2;
  }

  const parts = liftStyling(statics, liftable & 4, partAttribute, partBindings) ? undefined : mapStyling('part', partAttribute, partBindings, owner, conditional);
  if (parts) {
    mapped.push(parts);
    styling |= 4;
  }

  return [mapped.concat(await mapAttributes(rest, owner, target, isCustomElement, false, conditional, shared, statics)), styling];
}

/**
 * Moves the static `class` or `part` of a native element into its static attributes, written as the server writes it (see
 * `toTokensText`), when no other source writes it and it binds no key: the runtime then sets the attribute, with no
 * styling descriptor. One without names is left out.
 *
 * @param statics - The static attributes of the element, `undefined` when it has none (see {@link mapAttributes}).
 * @param liftable - Whether no other source of the template writes the attribute.
 * @param attribute - The attribute holding the string, if any.
 * @param keys - The keys bound one by one.
 * @returns Whether the attribute was moved, or left out.
 */
function liftStyling(statics: string[] | undefined, liftable: number, attribute: AttributeNode | undefined, keys: readonly unknown[]): boolean {
  if (!statics || !liftable || typeof attribute?.value !== 'string' || keys.length) {
    return false;
  }

  const text = toTokensText(attribute.value);
  if (text) {
    statics.push(toStringLiteral(attribute.name), toStringLiteral(text));
  }

  return true;
}

/**
 * Maps the `class` or the `style` of an element, its string and the keys it binds one by one, to one descriptor
 * `_renderElement` applies like the ones of its attributes (see `_RenderStyling` of the runtime): `_setStyling` for a
 * static string alone, `_setExpressionStyling` once for expressions reading no name, otherwise a binding of the scope
 * (`_setReactiveStyling`), keeping its element and the values computed last in its slots, with the names of the
 * variables of the template its expressions read. Inside a conditional binding it is removed when its branch is no
 * longer the selected one.
 *
 * N.B. Deliberate, to save memory: one descriptor and one binding for the whole attribute instead of one per class or
 * property, so that an element keeps one effect and three slots. Do not map a binding per key again.
 *
 * @param attribute - The attribute.
 * @param string - The attribute holding the string, if any.
 * @param keys - The keys bound one by one.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param conditional - Whether the bindings are declared inside a conditional binding.
 * @returns The code of the descriptor, `undefined` when the element writes nothing on the attribute.
 */
function mapStyling(attribute: StylingAttributeName, string: AttributeNode | undefined, keys: ReadonlyArray<ClassBindingNode | StyleBindingNode | PartBindingNode>, owner: DescriptorOwner, conditional: boolean): string | undefined {
  const { generatorContext } = owner;
  const found: StylingExpressions = { count: 0, constant: true, variables: undefined };
  const members = describeStyling(attribute, string, keys, (role, expression) => declareStylingExpression(owner, role, expression, found));
  if (!members) {
    return undefined;
  }

  if (found.count && !found.constant) {
    const reads = generatorContext.getReads(found.variables);
    members.push('setter: _setReactiveStyling');
    appendReads(members, reads);
    appendStylingUnbind(members, conditional);
    return generatorContext.declareBinding(`${owner.name}$${attribute}$binding`, members, '_setExpressionStyling', true, true) ?? toObjectLiteral(members);
  }

  members.push(`setter: ${found.count ? '_setExpressionStyling' : '_setStyling'}`);
  appendStylingUnbind(members, conditional);
  return toObjectLiteral(members);
}

/**
 * Declares the function of the module computing an expression of the `class` or of the `style` of an element,
 * collecting whether the expressions read a name, and the variables of the template they read.
 *
 * @param owner - The element.
 * @param role - The role the function is named after.
 * @param expression - The expression.
 * @param found - Collects what the expressions read.
 * @returns The name of the function.
 */
function declareStylingExpression(owner: DescriptorOwner, role: string, expression: Expression, found: StylingExpressions): string {
  const resolved = resolveExpression(expression, owner.generatorContext);
  found.count++;
  found.constant &&= isConstantExpression(expression);
  found.variables = joinVariables(found.variables, resolved.variables);
  return declareElementExpression(owner, role, resolved.expression);
}

/**
 * Appends the unbind of a descriptor of `class` or `style` declared inside a conditional binding.
 *
 * @param members - The members of the descriptor.
 * @param conditional - Whether it is declared inside a conditional binding.
 */
function appendStylingUnbind(members: string[], conditional: boolean): void {
  if (conditional) {
    members.push('unbind: _removeStyling');
  }
}

/**
 * Flags the states merging the sources of the `class`, of the `style` and of the `part` of an element the runtime
 * creates before applying its bindings (see `_prepareStyling` of the runtime), for an attribute the element writes:
 * - `1` (`class`), `2` (`style`) and `4` (`part`) when another source of the template writes it, or may: a branch of
 *   one of its conditional bindings writing it or applying directives, or, for an element applying structural
 *   directives, whose bindings the runtime keeps without slots, always;
 * - the same flags shifted by {@link STYLING_SHIFT} (`8`, `16`, `32`) when a source outside the template may write it:
 *   the component the element is, or a directive it applies, which the runtime checks.
 *
 * N.B. Deliberate, to save memory: an element written by its template alone, nearly every one, gets no flag, so that
 * the runtime creates no state for it. Do not flag every element.
 *
 * @param node - The element.
 * @param writes - What the element writes itself: `1` for `class`, `2` for `style`, `4` for `part`.
 * @param structural - Whether it applies structural directives.
 * @returns The flags, `0` for none.
 */
function stylingFlags(node: ElementNode, writes: number, structural: boolean): number {
  if (!writes) {
    return 0;
  }

  const branches = branchStyling(node.conditionalBindings);
  let flags = structural || branches & 8 ? writes : writes & branches;
  if (isCustomElementSelector(getElementSelector(node)) || node.directives.length) {
    flags |= (writes & ~flags) << STYLING_SHIFT;
  }

  return flags;
}

/**
 * Tells which of `class`, `style` and `part` a branch writes itself, by its bindings: a `class` an input of the
 * component takes counts too, which only makes the runtime create a state it needs not.
 *
 * @param bindings - The branch.
 * @returns `1` for `class`, `2` for `style`, `4` for `part`, combined, `0` for none.
 */
function writtenStyling({ attributes, classBindings, styleBindings, partBindings }: Pick<ElementNode, 'attributes' | 'classBindings' | 'styleBindings' | 'partBindings'>): number {
  let flags = classBindings.length ? 1 : 0;
  if (styleBindings.length) {
    flags |= 2;
  }

  if (partBindings.length) {
    flags |= 4;
  }

  for (let i = 0; i < attributes.length; i++) {
    switch (attributes[i].name) {
      case 'class':
        flags |= 1;
        break;

      case 'style':
        flags |= 2;
        break;

      case 'part':
        flags |= 4;
        break;
    }
  }

  return flags;
}

/**
 * Tells what the branches of conditional bindings, nested ones included, write: `1` `class`, `2` `style`, `4` `part`,
 * `8` the directives they apply.
 *
 * @param conditionalBindings - The conditional bindings.
 * @returns The flags.
 */
function branchStyling(conditionalBindings: ConditionalBindingNode[]): number {
  let flags = 0;
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      const branch = branches[j];
      flags |= writtenStyling(branch) | branchStyling(branch.conditionalBindings);
      if (branch.directives.length) {
        flags |= 8;
      }
    }
  }

  return flags;
}

/**
 * Appends to the members of a descriptor the constant listing the variables of the template its value reads, if any.
 *
 * @param members - The members of the descriptor.
 * @param reads - The name of the constant, `undefined` when the value reads no variable.
 */
function appendReads(members: string[], reads: string | undefined): void {
  if (reads) {
    members.push(`reads: ${reads}`);
  }
}

/**
 * Generates the descriptors of the event listeners of a DOM element.
 *
 * The handler of each descriptor is a function of the module named after the element and the event (`td0$on_click`),
 * making the whole call of the template, with the method and its arguments resolved like any other expression: a method
 * of a member (`cart.clear()`) is called on that member. The runtime calls it with the component, the context of the
 * scope declaring the listener and the native event, which the function declares as `$event` when an argument reads it,
 * whole or in part (`$event.target`).
 *
 * A key event (`(keydown.enter)="save()"`) is listened to as its event, `keydown`, whose handler makes the call only for
 * its key: `if (_isKey($event, 'enter', 0)) this.save();`. A key event making the same call as the last listener of its
 * event in the list, filtered too, joins it, its key added to the condition: `(keydown.enter)="save()"
 * (keydown.escape)="save()"` is one listener, calling `save()` for either key.
 *
 * N.B. Deliberate, to save memory: the keys of the listeners joined are tested by one handler, so that every element
 * keeps one listener, and the element one registration, instead of one per key. A key event names one key, with
 * exactly its modifiers, so the listeners joined would never both have called it for the same event; only the last
 * listener of the event is joined, so that the listeners of an event are called in the order they are written. Do not
 * join a listener without filter, nor listeners making different calls.
 *
 * @param events - The event nodes to bind to the element.
 * @param owner - The element, which the functions of the handlers are named after.
 * @param prefix - The part of the name of the functions telling what declares the events: the selector of a directive
 *   followed by `_`, empty for the element.
 * @returns The code of the descriptors, one per event listener.
 */
function mapEvents(events: EventNode[], owner: DescriptorOwner, prefix = ''): string[] {
  const { generatorContext } = owner;
  // The listeners of a branch rendered inline are kept by a slot of the branch
  if (events.length) {
    generatorContext.reserveCleanup();
  }

  generatorContext.addUnresolvableIdentifier('$event');

  const listeners = new Array<TemplateListenerCode>();
  // The last listener of each event, which a key event making the same call joins
  const lastListeners = new Map<string, TemplateListenerCode>();
  for (let i = 0; i < events.length; i++) {
    const { name, handler, parameters, key } = events[i];
    const method = resolveHandler(handler, generatorContext);
    const args = parameters.map(parameter => resolveExpression(parameter, generatorContext).expression).join(', ');
    const call = `${method}(${args})`;
    const event = key?.event ?? name;
    const last = lastListeners.get(event);
    if (key && last?.keys && last.call === call) {
      last.keys.push(toKeyCondition(key));
      last.role = `${last.role}_${toRoleName(name.slice(event.length + 1))}`;
      continue;
    }

    // The handler may read the event itself (`$event.preventDefault()`), not only its arguments
    const listener: TemplateListenerCode = { event, call, role: toRoleName(name), readsEvent: handlerReadsEvent(handler) || parameters.some(readsEvent) };
    if (key) {
      listener.keys = [toKeyCondition(key)];
    }

    listeners.push(listener);
    lastListeners.set(event, listener);
  }

  const mappedEvents = listeners.map(({ event, call, role, readsEvent: passesEvent, keys }) => {
    const body = keys ? `if (${keys.join(' || ')}) ${call};` : `${call};`;
    const declared = generatorContext.declareFunction(`${owner.name}$${prefix}on_${role}`, keys || passesEvent ? 'context, $event' : 'context', [body]);
    return toObjectLiteral([`name: '${event}'`, `handler: ${declared}`]);
  });

  generatorContext.removeUnresolvabledIdentifier('$event');
  return mappedEvents;
}

/**
 * Writes the test of the key of a key event the handler of its listener makes (see `_isKey` of the runtime).
 *
 * @param key - The key the listener is filtered by.
 * @returns The code of the test, e.g. `_isKey($event, 'enter', 0)`.
 */
function toKeyCondition({ key, modifiers, code }: KeyEventFilter): string {
  return `_isKey($event, ${toStringLiteral(key)}, ${modifiers}${code ? ', true' : ''})`;
}

/**
 * Resolves the method an event binding calls.
 *
 * A handler starting with a reserved word (`delete()`, `new()`, `void()`) is a method of the component: no variable
 * of the template can have that name. As an expression it would be read as an operator, so it is read on the
 * component, its keys resolved as in any expression (see `parseReservedHandler`).
 *
 * @param handler - The handler of the event binding, as written before its parenthesis.
 * @param generatorContext - Current render scope context, used to resolve identifier references.
 * @returns The expression of the method to call.
 * @throws If the handler is not a valid expression.
 */
function resolveHandler(handler: string, generatorContext: GeneratorContext): string {
  return resolveExpression(parseReservedHandler(handler) ?? validateExpression(handler).node, generatorContext).expression;
}

/**
 * Maps conditional binding nodes to the descriptors `_renderElement` binds: the branches of the conditional
 * binding and, for a `@switch`, the expression whose value selects the branch to apply.
 *
 * Conditional bindings whose branches declare no binding at all are skipped. The structural directives are left out,
 * since they are applied through the descriptors generated by {@link mapStructuralConditionalBindings}.
 *
 * @param conditionalBindings - The conditional binding nodes to map.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param target - The tag name of the element, or the selector of the directive as applied in templates (`@@selector`), the conditional bindings are declared in.
 * @param isCustomElement - Whether the target is a custom element.
 * @param isDirective - Whether the target is a directive.
 * @param shared - Collects the attributes other sources may write too (see {@link mapAttributes}).
 * @returns The code of the descriptors, one per conditional binding.
 */
async function mapConditionalBindings(conditionalBindings: ConditionalBindingNode[], owner: DescriptorOwner, target: string, isCustomElement = false, isDirective = false, shared?: string[]): Promise<string[]> {
  return mapConditionalBindingDescriptors(conditionalBindings, owner, isEmptyBranch, (branch, condition, branchOwner) => mapBranch(branch, condition, branchOwner, target, isCustomElement, isDirective, shared));
}

/**
 * Maps the conditional binding nodes declared on an element to the descriptors of the conditional bindings applying
 * its structural directives: the branches of the conditional binding, holding only the structural directives and the
 * nested conditional bindings applying them, and, for a `@switch`, the expression whose value selects the branch to apply.
 *
 * Conditional bindings whose branches apply no structural directive at all, neither directly nor through their nested
 * conditional bindings, are skipped.
 *
 * @param conditionalBindings - The conditional binding nodes to map.
 * @param owner - The element, which the functions of the expressions are named after.
 * @returns The code of the descriptors, one per conditional binding.
 */
async function mapStructuralConditionalBindings(conditionalBindings: ConditionalBindingNode[], owner: DescriptorOwner): Promise<string[]> {
  return mapConditionalBindingDescriptors(conditionalBindings, owner, branch => !appliesStructuralDirectives(branch), (branch, condition, branchOwner) => mapStructuralBranch(branch, condition, branchOwner));
}

/**
 * Maps conditional binding nodes to descriptors: the branches of the conditional binding, each one mapped by `mapBranch`,
 * and, for a `@switch`, the expression whose value selects the branch to apply, and the identifiers of the variables of
 * the template the conditions or the expression read, if any. The conditions and the expression are functions of the
 * module named after the element (`div0$if`, `div0$switch`).
 *
 * The runtime evaluates the conditions, the expression and the bindings of the branches in the scope of the branch, a
 * child of the scope the conditional binding is bound in (see `bindConditionalBindings` of the runtime): they are
 * resolved in a generator context standing for it, one more scope up the chain for each conditional binding nesting it.
 *
 * @param conditionalBindings - The conditional binding nodes to map.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param isEmpty - Tells whether a branch has nothing to apply: a conditional binding whose branches all have nothing to apply is skipped.
 * @param mapBranch - Maps a branch, given the member declaring its condition, if any, and the owner standing for the scope
 *   of the branch, to its descriptor.
 * @returns The code of the descriptors, one per conditional binding.
 */
async function mapConditionalBindingDescriptors(
  conditionalBindings: ConditionalBindingNode[],
  owner: DescriptorOwner,
  isEmpty: Function<[branch: ConditionalBindingBranchNode], boolean>,
  mapBranch: AsyncFunction<[branch: ConditionalBindingBranchNode, condition: string | undefined, branchOwner: DescriptorOwner], string>
): Promise<string[]> {
  const mappedConditionalBindings = new Array<string>();

  for (let i = 0; i < conditionalBindings.length; i++) {
    const conditionalBinding = conditionalBindings[i];
    const { branches } = conditionalBinding;
    if (branches.every(isEmpty)) {
      continue;
    }

    const branchOwner: DescriptorOwner = { name: owner.name, tagName: owner.tagName, generatorContext: new GeneratorContext(owner.generatorContext, undefined, 'runtime') };
    const mappedBranches = new Array<string>();
    const variables: { read?: readonly number[] } = {};
    for (let j = 0; j < branches.length; j++) {
      mappedBranches.push(await mapBranch(branches[j], mapCondition(conditionalBinding, j, branchOwner, variables), branchOwner));
    }

    const members = new Array<string>();
    if (conditionalBinding.type === ASTNodeType.SwitchBinding) {
      const { expression, variables: read } = resolveExpression(conditionalBinding.expression, branchOwner.generatorContext);
      // The values of its cases may read variables too
      variables.read = joinVariables(read, variables.read);
      members.push(`expression: ${declareElementExpression(branchOwner, 'switch', expression)}`);
    }

    members.push(`branches: ${toArrayLiteral(mappedBranches)}`);
    const reads = owner.generatorContext.getReads(variables.read);
    appendReads(members, reads);
    // The selection is a binding of the scope holding the conditional binding, writing the run applying the branches
    mappedConditionalBindings.push(owner.generatorContext.declareBinding(`${owner.name}$conditional$binding`, members, '_runConditionalBinding', !!reads) ?? toObjectLiteral(members));
  }

  return mappedConditionalBindings;
}

/**
 * Tells whether a branch of a conditional binding declares no binding at all, apart from structural directives:
 * neither directly nor through its nested conditional bindings.
 *
 * @param branch - The branch to check.
 * @returns `true` if the branch has nothing to apply, `false` otherwise.
 */
function isEmptyBranch({ attributes, classBindings, styleBindings, partBindings, events, conditionalBindings, directives }: ConditionalBindingBranchNode): boolean {
  return !attributes.length && !classBindings.length && !styleBindings.length && !partBindings.length && !events.length && !directives.length && conditionalBindings.every(({ branches }) => branches.every(isEmptyBranch));
}

/**
 * Tells whether a branch of a conditional binding applies any structural directive,
 * either directly or through its nested conditional bindings.
 *
 * @param branch - The branch to check.
 * @returns `true` if the branch applies a structural directive, `false` otherwise.
 */
function appliesStructuralDirectives({ structuralDirectives, conditionalBindings }: ConditionalBindingBranchNode): boolean {
  return !!structuralDirectives.length || conditionalBindings.some(({ branches }) => branches.some(appliesStructuralDirectives));
}

/**
 * Maps what selects a branch of a conditional binding: the condition of an `@if` or `@else if` branch, a function of
 * the module resolved against the current scope, or the values of the `@case`s of a `@switch` branch, a constant array
 * of literals, or a function of the module for values reading names (see `resolveCaseValues`).
 *
 * A branch selected when no other one is has no condition to evaluate:
 * an `@else` branch doesn't declare the condition at all, a `@default` one declares a `null` one.
 *
 * @param conditionalBinding - The conditional binding node the branch belongs to.
 * @param index - The index of the branch among the ones of the conditional binding.
 * @param owner - The element, which the functions of the conditions are named after.
 * @param variables - Collects the variables of the template the conditions read.
 * @returns The member declaring the condition of the branch, `undefined` for an `@else`.
 */
function mapCondition(conditionalBinding: ConditionalBindingNode, index: number, owner: DescriptorOwner, variables: { read?: readonly number[] }): string | undefined {
  if (conditionalBinding.type === ASTNodeType.SwitchBinding) {
    const { condition, conditionSpans } = conditionalBinding.branches[index];
    if (!condition) {
      return 'condition: null';
    }

    // Values reading names are read by a function of the module, when the case is reached
    const values = resolveCaseValues(condition, conditionSpans, owner.generatorContext);
    variables.read = joinVariables(variables.read, values.variables);
    return `condition: ${values.constant ? values.values : declareElementExpression(owner, 'case', values.values)}`;
  }

  const { condition } = conditionalBinding.branches[index];
  if (!condition) {
    return undefined;
  }

  const resolved = resolveExpression(condition, owner.generatorContext);
  variables.read = joinVariables(variables.read, resolved.variables);
  return `condition: ${declareElementExpression(owner, 'if', resolved.expression)}`;
}

/**
 * Maps a branch of a conditional binding to the descriptor of the bindings `_renderElement` applies while
 * the branch is selected: the attributes, the events, the nested conditional bindings and, for a conditional
 * binding declared on an element, the directives. The lists the branch does not declare are left out.
 *
 * @param branch - The branch node to map.
 * @param condition - The member declaring the condition of the branch, if any.
 * @param owner - The element, which the functions of the expressions are named after.
 * @param target - The tag name of the element, or the selector of the directive as applied in templates (`@@selector`), the branch is declared in.
 * @param isCustomElement - Whether the target is a custom element.
 * @param isDirective - Whether the target is a directive.
 * @param shared - Collects the attributes other sources may write too (see {@link mapAttributes}).
 * @returns The code of the descriptor of the branch.
 */
async function mapBranch(branch: ConditionalBindingBranchNode, condition: string | undefined, owner: DescriptorOwner, target: string, isCustomElement: boolean, isDirective: boolean, shared: string[] | undefined): Promise<string> {
  const bindings = isDirective ? branch : deferLateAttributes(owner.tagName, branch);
  const { events, conditionalBindings, directives } = bindings;
  const members = condition ? [condition] : new Array<string>();
  const [attributes, styling] = await mapBindings(bindings, owner, target, isCustomElement, isDirective, true, shared);
  appendList(members, 'attributes', attributes);
  // A branch writing `class` or `style` is a source that comes and goes, merged by the state of the element
  if (styling) {
    members.push(`styling: ${styling}`);
  }

  appendList(members, 'events', mapEvents(events, owner, isDirective ? `${toRoleName(target.slice(2))}_` : ''));
  appendList(members, 'conditionalBindings', await mapConditionalBindings(conditionalBindings, owner, target, isCustomElement, isDirective, shared));

  // A conditional binding declared inside a directive cannot apply other directives
  if (!isDirective) {
    appendList(members, 'directives', await mapDirectives(directives, owner));
  }

  return toObjectLiteral(members);
}

/**
 * Maps directive nodes to the descriptors `_renderElement` applies to the element:
 * the directive selector, its properties, its events and its conditional bindings, the lists it does not declare left
 * out.
 *
 * Properties bound directly in the directive are never unbound, since they live as long as the directive.
 *
 * @param directives - The directive nodes applied to the element.
 * @param owner - The element, which the functions of the expressions are named after.
 * @returns The code of the descriptors, one per directive.
 */
async function mapDirectives(directives: DirectiveNode[], owner: DescriptorOwner): Promise<string[]> {
  const mappedDirectives = new Array<string>();

  for (let i = 0; i < directives.length; i++) {
    const directive = directives[i];
    const { selector, attributes, events, conditionalBindings } = directive;
    const members = await mapDirectiveSelector(selector, owner.generatorContext);
    const order = getDirectiveOrder(directive);
    if (order) {
      members.push(`order: ${order}`);
    }

    appendList(members, 'attributes', await mapAttributes(attributes, owner, `@@${selector}`, false, true, false));
    appendList(members, 'events', mapEvents(events, owner, `${toRoleName(selector)}_`));
    appendList(members, 'conditionalBindings', await mapConditionalBindings(conditionalBindings, owner, `@@${selector}`, false, true));
    mappedDirectives.push(toObjectLiteral(members));
  }

  return mappedDirectives;
}

/**
 * Maps a branch of a conditional binding declared on an element to the descriptor of the structural directives
 * `_renderElement` applies while the branch is selected: the structural directives and the nested conditional
 * bindings applying them.
 *
 * @param branch - The branch node to map.
 * @param condition - The member declaring the condition of the branch, if any.
 * @param owner - The element, which the functions of the expressions are named after.
 * @returns The code of the descriptor of the branch.
 */
async function mapStructuralBranch(branch: ConditionalBindingBranchNode, condition: string | undefined, owner: DescriptorOwner): Promise<string> {
  const members = condition ? [condition] : new Array<string>();
  appendList(members, 'structuralDirectives', await mapStructuralDirectives(branch.structuralDirectives, owner));
  appendList(members, 'conditionalBindings', await mapStructuralConditionalBindings(branch.conditionalBindings, owner));
  return toObjectLiteral(members);
}

/**
 * Maps the selector of a directive to the members of its descriptor: the selector, and the scope it names, if any
 * (`@@legacy:tooltip` gives `selector: 'tooltip', scope: legacy`).
 *
 * @param selector - The selector as the template writes it.
 * @param generatorContext - The context of the generation.
 * @returns The members.
 * @throws When the selector names a scope the template does not import.
 */
async function mapDirectiveSelector(selector: string, generatorContext: GeneratorContext): Promise<string[]> {
  const [scope, name] = splitScopedSelector(selector);
  const members = [`selector: '${name}'`];
  if (scope !== undefined) {
    members.push(`scope: ${readScopeReference(await generatorContext.cache?.getOrInsert(`@@${selector}`), `@@${selector}`, generatorContext)}`);
  }

  return members;
}

/**
 * Maps structural directive nodes to the descriptors `_renderElement` applies to decide whether the element is rendered:
 * the directive selector and its properties.
 *
 * Properties are never unbound, since they live as long as the structural directive and cannot be bound conditionally.
 *
 * @param structuralDirectives - The structural directive nodes applied to the element.
 * @param owner - The element, which the functions of the expressions are named after.
 * @returns The code of the descriptors, one per structural directive.
 */
async function mapStructuralDirectives(structuralDirectives: StructuralDirectiveNode[], owner: DescriptorOwner): Promise<string[]> {
  const mappedStructuralDirectives = new Array<string>();

  for (let i = 0; i < structuralDirectives.length; i++) {
    const { selector, attributes } = structuralDirectives[i];
    const members = await mapDirectiveSelector(selector, owner.generatorContext);
    appendList(members, 'attributes', await mapAttributes(attributes, owner, `@@${selector}`, false, true, false));
    mappedStructuralDirectives.push(toObjectLiteral(members));
  }

  return mappedStructuralDirectives;
}
