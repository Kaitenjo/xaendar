import { toKebabCase } from '@xaendar/common';
import { describeInvalidScopeName, isRawTextElement, isValidCustomElementName, isVoidElement } from '@xaendar/internals';
import type { Function, NoArgsFunction } from '@xaendar/types';
import { TokenType } from '../../../lexer/types/token-type.enum';
import type { AttributeToken } from '../../../lexer/types/tokens/attribute-token.type';
import type { CaseToken } from '../../../lexer/types/tokens/case-token.type';
import type { DefaultToken } from '../../../lexer/types/tokens/default-token.type';
import type { ElseIfToken } from '../../../lexer/types/tokens/else-if-token.type';
import type { ElseToken } from '../../../lexer/types/tokens/else-token.type';
import type { TagCloseNameToken } from '../../../lexer/types/tokens/tag-close-name-token.type';
import { TagOpenNameToken } from '../../../lexer/types/tokens/tag-open-name-token.type';
import { DeclaredNames } from '../../models/declared-names/declared-names.model';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { ASTNode } from '../../types/ast.type';
import type { MaybeASTNodeWithSpan } from '../../types/maybe-ast-node-with-span.type';
import { ASTNodeType } from '../../types/node.enum';
import { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ClassBindingNode } from '../../types/nodes/class-binding-node.type';
import { ConditionalBindingBranchNode } from '../../types/nodes/conditional-binding-branch-node.type';
import { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';
import { DirectiveNode } from '../../types/nodes/directive-node.type';
import { ElementNode } from '../../types/nodes/element-node.type';
import type { ElementRefNode } from '../../types/nodes/element-ref-node.type';
import { EventNode } from '../../types/nodes/event-node.type';
import type { PartBindingNode } from '../../types/nodes/part-binding-node.type';
import { StructuralDirectiveNode } from '../../types/nodes/structural-directive-node.type';
import type { StyleBindingNode } from '../../types/nodes/style-binding-node.type';
import type { TemplateDeclarationNode } from '../../types/nodes/template-declaration-node.type';
import type { TemplateNode } from '../../types/nodes/template-node.type';
import { readsContentAsText } from '../../../generator/utils/text-separators/text-separators.utils';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import type { Span } from '../../../types/span.type';
import { HTML_ELEMENTS } from '../../../costants/html-elements.constant';
import { getChildrenNamespace, getElementNamespace, readTagName } from '../../../utils/element-namespace/element-namespace.utils';
import { splitScopedSelector } from '../../../utils/element-selector/element-selector.utils';
import { isStructuralElement } from '../../utils/scope-declarations/scope-declarations.utils';
import { checkElementContent, takeElementData, toElementExtensions } from '../../utils/element-extensions/element-extensions.utils';
import { assertStandardTemplate, serializeTemplateContent } from '../../utils/template-content/template-content.utils';
import { parseTemplateParameters } from '../../utils/template-parameters/template-parameters.utils';
import { parseTypeArguments } from '../../utils/type-arguments/type-arguments.utils';
import { assertUniqueAttributes, assertUniqueInBranches, readAttributeName } from '../../utils/unique-attributes/unique-attributes.utils';
import { assertAttributeCase, parseAttribute } from '../parse-attribute/parse-attribute.state';
import { isStylingBinding, parseStylingBinding, pushStylingBinding } from '../parse-class-binding/parse-class-binding.state';
import { parseConditionalBinding } from '../parse-conditional-binding/parse-conditional-binding.state';
import { parseDirective } from '../parse-directive/parse-directive.state';
import { parseElementRef } from '../parse-element-ref/parse-element-ref.state';
import { parseEvent } from '../parse-event/parse-event.state';
import { parseOrphanElse } from '../parse-if/parse-if.state';
import { parseStructuralDirective } from '../parse-structural-directive/parse-structural-directive.state';
import { parseOrphanCase } from '../parse-switch/parse-switch.state';
import { parseTemplateDeclaration } from '../parse-template-declaration/parse-template-declaration.state';
import { isTwoWayBinding, parseTwoWayBinding } from '../parse-two-way-binding/parse-two-way-binding.state';

/**
 * The nodes the HTML rendered on the server marks with comments: the blocks and the `@render`s.
 */
const MARKED_NODES: ReadonlySet<ASTNodeType> = new Set([ASTNodeType.If, ASTNodeType.For, ASTNodeType.Switch, ASTNodeType.Hydrate, ASTNodeType.Client, ASTNodeType.Try, ASTNodeType.Defer, ASTNodeType.Await, ASTNodeType.Render, ASTNodeType.Extension]);

/**
 * Parses a TAG_OPEN_NAME token and the subsequent element ref or declaration of a template, attributes, class bindings,
 * two-way bindings (an attribute and an event each, see `parseTwoWayBinding`), events, conditional bindings, directives,
 * structural directives and children into an `ElementNode`. Handles both regular and self-closing tags.
 * A `<template>` declaring a template, e.g. `<template row(item: Item)>`, is not an element: it is parsed into a
 * `TemplateNode`. Any other `<template>` is a standard `<template>` element, whose content is static HTML (see
 * `ElementNode.content`).
 *
 * @param cursor - Parser cursor positioned at the TAG_OPEN_NAME token.
 * @param parseNode - Parser function for recursive child parsing.
 * @param token - The TAG_OPEN_NAME token containing the tag name, and the text of the type arguments if the element declares them.
 * @returns The parsed `ElementNode`, or `TemplateNode` for a `<template>` declaring a template.
 * The `is` attribute of a customized built-in element (`<button is="copy-button">`) is taken out of the attributes into
 * `ElementNode.is` (see {@link takeIs}), and the attributes the extensions reserve into `ElementNode.extensions` (see
 * {@link takeElementData}).
 *
 * @throws If the element is a `<script>` or a `<style>` (see {@link assertAllowedTag}), an attribute names `class`,
 *   `style`, `part` or `attr.` with upper-case letters (but on a `<template>` declaring a template, see
 *   `assertAttributeCase`) or, on an SVG or MathML element, is not named as the parser of the browser names it, an attribute, a class or a directive is bound more than once, the element declares more
 *   than one element ref
 *   or one it may not render, a `<template>` declaring a template declares anything but its name and its parameters, a
 *   standard `<template>` declares a shadow root or its content binds anything, the `is` attribute is not a static
 *   custom element name on a native element, an extension rejects the attributes it reserves or the content of the element
 *   (see {@link takeElementData} and {@link checkElementContent}), or the element is not closed correctly.
 */
export function parseElement(cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: TagOpenNameToken): MaybeASTNodeWithSpan<ElementNode> | MaybeASTNodeWithSpan<TemplateNode> {
  cursor.advance();
  const written = token.parts[0];
  const writtenSpan = cursor.findSpan(written, token.span.start);
  // `<legacy:acme-button>`: the component the scope `legacy` defines as `acme-button`
  const [scope, tagName] = splitScopedSelector(written);
  const nameSpan = scope === undefined ? writtenSpan : { start: writtenSpan.start + scope.length + 1, end: writtenSpan.end };
  const scopeSpan = scope === undefined ? undefined : { start: writtenSpan.start, end: writtenSpan.start + scope.length };
  assertAllowedTag(tagName, nameSpan);
  assertParsedAsWritten(tagName, cursor, nameSpan);
  assertTemplateCase(tagName, cursor.namespace, nameSpan);
  assertTagCase(tagName, scope, cursor, nameSpan);
  if (scope !== undefined) {
    assertScopedTag(scope, tagName, scopeSpan!, nameSpan);
  }

  const namespace = getElementNamespace(tagName, cursor.namespace);
  const attributes = new Array<AttributeNode>();
  const classBindings = new Array<ClassBindingNode>();
  const styleBindings = new Array<StyleBindingNode>();
  const partBindings = new Array<PartBindingNode>();
  const events = new Array<EventNode>();
  const conditionalBindings = new Array<ConditionalBindingNode>();
  const directives = new Array<DirectiveNode>();
  const structuralDirectives = new Array<StructuralDirectiveNode>();
  // The attributes of a `<template>`, which may declare a template after them: their names are checked once it is known
  const templateAttributes = new Array<AttributeToken>();
  let ref: ElementRefNode | undefined;
  let declaration: TemplateDeclarationNode | undefined;
  // The text of the parameters of a template, declared by a `<template>` after its name
  let parameters: string | undefined;
  let read = true;

  while (read) {
    const token = cursor.peek();
    switch (token.type) {
      case TokenType.ELEMENT_REF: {
        const declared = parseElementRef(cursor, token);
        if (ref) {
          throw new Error(`<${tagName}> declares more than one element ref (#${ref.name}, #${declared.name}): an element has a single name`, { cause: declared.span });
        }

        ref = declared;
        break;
      }

      case TokenType.TEMPLATE_DECLARATION:
        declaration = parseTemplateDeclaration(cursor, token);
        parameters = token.parts[1];
        break;

      case TokenType.ATTRIBUTE:
        if (tagName === 'template') {
          templateAttributes.push(token);
        } else {
          assertAttributeCase(cursor, token, namespace);
        }

        if (isTwoWayBinding(token)) {
          const { attribute, event } = parseTwoWayBinding(cursor, parseNode, token);
          attributes.push(attribute);
          events.push(event);
        } else if (isStylingBinding(token)) {
          pushStylingBinding(parseStylingBinding(cursor, parseNode, token), classBindings, styleBindings, partBindings);
        } else {
          attributes.push(parseAttribute(cursor, parseNode, token));
        }
        break;

      case TokenType.EVENT:
        events.push(parseEvent(cursor, parseNode, token));
        break;
      
      case TokenType.IF:
      case TokenType.SWITCH:
        conditionalBindings.push(parseConditionalBinding(cursor, parseNode, token, namespace));
        break;

      case TokenType.DIRECTIVE:
        directives.push(parseDirective(cursor, parseNode, token));
        break;

      case TokenType.STRUCTURAL_DIRECTIVE:
        structuralDirectives.push(parseStructuralDirective(cursor, parseNode, token));
        break;

      default:
        read = false;
    }
  }

  /*
    The static attributes of a template, which only a `<template>` declares, are the keys of a record of JavaScript (see
    `ContentTemplate`), which no browser parses: named in any case, like the ones of a custom element, which may be inputs
  */
  if (!declaration) {
    for (let i = 0; i < templateAttributes.length; i++) {
      assertAttributeCase(cursor, templateAttributes[i], namespace);
    }
  }

  const is = takeIs(tagName, attributes, conditionalBindings);
  const taken = takeElementData(cursor.registry, tagName, attributes, conditionalBindings);
  const keyOf = declaration || isValidCustomElementName(is?.value ?? tagName, false) ? writtenAttributeKey : nativeAttributeKey;
  // Named as written: the key of an attribute of a native element is in lower case
  assertUniqueAttributes(attributes, conditionalBindings, keyOf, (_key, attribute) => `Attribute "${keyOf === writtenAttributeKey ? attribute.name : attribute.attribute ?? attribute.name}" is bound more than once on <${tagName}>`);
  assertUniqueClassBindings(classBindings, conditionalBindings, tagName);
  assertUniqueStyleBindings(styleBindings, conditionalBindings, tagName);
  assertUniquePartBindings(partBindings, conditionalBindings, tagName);
  assertUniqueDirectives(tagName, directives, conditionalBindings, branch => branch.directives);
  assertUniqueDirectives(tagName, structuralDirectives, conditionalBindings, branch => branch.structuralDirectives);
  if (tagName === 'annotation-xml' && namespace === 'mathml') {
    assertStaticEncoding(attributes, conditionalBindings);
  }

  // The type arguments follow the tag name, after the `(` opening them
  const typeArguments = token.parts[1] === undefined ? undefined : parseTypeArguments(token.parts[1], nameSpan.end + 1);
  let node: MaybeASTNodeWithSpan<ElementNode> | MaybeASTNodeWithSpan<TemplateNode>;
  if (tagName === 'template' && declaration) {
    const binding = typeArguments?.[0] ?? ref ?? is ?? attributes.find(isBoundAttribute) ?? classBindings[0] ?? styleBindings[0] ?? partBindings[0] ?? events[0] ?? conditionalBindings[0] ?? directives[0] ?? structuralDirectives[0];
    if (binding) {
      throw new Error('A <template> declares only its name, its parameters and static attributes, e.g. <template column(order: Order) header="Total">: it renders nothing where it is declared, but where a @render calls it', { cause: binding.span });
    }

    node = toTemplateNode(nameSpan, declaration, parameters);
    // The static attributes describe a template given as content to the component reading it (see `ContentTemplate`)
    if (attributes.length) {
      node.attributes = attributes;
    }
  } else {
    node = {
      type: ASTNodeType.Element,
      tagName,
      nameSpan,
      attributes,
      classBindings,
      styleBindings,
      partBindings,
      events,
      children: [],
      conditionalBindings,
      directives,
      structuralDirectives
    };

    if (typeArguments) {
      node.typeArguments = typeArguments;
    }

    // A tag naming a scope is a custom element, which takeIs rejects an `is` on
    if (is) {
      node.is = is.value;
      node.isSpan = is.span;
    }

    if (scope !== undefined) {
      node.scope = scope;
      node.scopeSpan = scopeSpan;
    }

    // What the extensions took out of the attributes: no later stage sees it as attributes or inputs
    const extensions = toElementExtensions(taken);
    if (extensions) {
      node.extensions = extensions;
    }

    if (ref) {
      assertNameableElement(node, ref);
      node.ref = ref;
    }

    if (tagName === 'template' && cursor.namespace === 'html') {
      assertStandardTemplate(node);
    }
  }

  const peekedTokenType = cursor.peek().type;
  switch (peekedTokenType) {
    // Consume TAG_OPEN_END if present: <div>
    case TokenType.TAG_OPEN_END:
      assertNotVoid(tagName, nameSpan);
      cursor.advance();
      break;

    // Handle self-closing tags: <div />
    case TokenType.TAG_SELF_CLOSE:
      cursor.advance();
      setTemplateContent(node, cursor.namespace);
      checkElementContent(cursor.registry, taken, tagName, nameSpan, node.children);
      return node;

    // A keyword going on with a block, among attributes where no conditional binding goes on with it
    case TokenType.ELSE:
    case TokenType.ELSE_IF:
      return parseOrphanElse(cursor, parseNode, cursor.peek<ElseToken | ElseIfToken>());

    case TokenType.CASE:
    case TokenType.DEFAULT:
      return parseOrphanCase(cursor, parseNode, cursor.peek<CaseToken | DefaultToken>());

    default:
      throw new Error(`Unexpected token ${TokenType[peekedTokenType]}`);
  }

  // Parse children recursively until closing tag, in the namespace the element creates them in
  const { children } = node;
  const parentNamespace = cursor.namespace;
  const { parentTag, markupAncestor, inDeclaredTemplate } = cursor;
  cursor.namespace = getChildrenNamespace(tagName, namespace, attributes);
  cursor.parentTag = tagName;
  // An <mglyph> stays the ancestor below a <select> written in it: nothing below it is read as HTML
  if (readsRawTextAsMarkup(tagName, namespace) && (markupAncestor === undefined || markupAncestor === 'select')) {
    cursor.markupAncestor = tagName;
  }

  if (node.type === ASTNodeType.Template) {
    cursor.inDeclaredTemplate = true;
  }

  while (!isTagClose(cursor, tagName, written)) {
    const child = parseNode();
    if (child) {
      children.push(child);
    }
  }

  cursor.namespace = parentNamespace;
  cursor.parentTag = parentTag;
  cursor.markupAncestor = markupAncestor;
  cursor.inDeclaredTemplate = inDeclaredTemplate;
  if (namespace === 'html' && readsContentAsText(tagName)) {
    assertTextContent(tagName, children);
    if (inDeclaredTemplate && isRawTextElement(tagName) && children.some(child => child.type === ASTNodeType.Interpolation)) {
      // Where a @render writes the template is not known here: below a <select>, the browser reads this text as markup
      throw new Error(`<${tagName}> cannot hold an interpolation inside a <template>: a @render may write it where the parser of the browser reads its content as markup, as below a <select>, so its value would be elements of the page. Write the element where it is shown`, { cause: nameSpan });
    }
  }

  checkElementContent(cursor.registry, taken, tagName, nameSpan, children);

  // Consume closing tag </div>
  cursor.advance();
  const closing = cursor.getCurrentToken().value as TagCloseNameToken;
  const closeSpan = cursor.findSpan(closing.parts[0], closing.span.start);
  // `</legacy:acme-button>` closes the element too: the span is the one of the tag name
  node.closeNameSpan = closing.parts[0] === tagName ? closeSpan : { start: closeSpan.end - tagName.length, end: closeSpan.end };
  setTemplateContent(node, cursor.namespace);

  return node;
}


/**
 * Rejects an end tag closing no element: the elements of a template close in the order they are opened, each with
 * the end tag named like it.
 *
 * @param _cursor - The parser cursor (unused).
 * @param _parseNode - The child parser (unused).
 * @param token - The TAG_CLOSE_NAME token.
 * @throws Always, on the end tag.
 */
export function parseOrphanEndTag(_cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: TagCloseNameToken): never {
  const [name] = token.parts;
  throw new Error(`</${name}> closes no element: no <${name}> is open where it is written`, { cause: token.span });
}
/**
 * Ensures an element can be written in a template: a `<script>` or a `<style>` cannot, wherever it is (in an `<svg>`, in
 * the content of a standard `<template>`), with any case, since HTML and SVG run and apply them alike, nor a
 * `<plaintext>`, which the parser of the browser never closes: whatever follows its start tag in the HTML of the server
 * would be its text, the rest of the page included.
 *
 * N.B. The code of a component goes in its class and its styles in its stylesheet: a `<script>` in a template runs code
 * the compiler does not check, and its bindings, or the ones of a `<style>`, would write code or styles from the values
 * of the application. Do not accept them.
 *
 * @param tagName - The tag name of the element.
 * @param nameSpan - The span of the tag name.
 * @throws If the element is a `<script>`, a `<style>` or a `<plaintext>`.
 */
function assertAllowedTag(tagName: string, nameSpan: Span): void {
  switch (tagName.toLowerCase()) {
    case 'script':
      throw new Error(`<${tagName}> cannot be written in a template: the code of a component goes in its class, the scripts of the page in its HTML`, { cause: nameSpan });

    case 'style':
      throw new Error(`<${tagName}> cannot be written in a template: the styles of a component go in its stylesheet (styleUrl)`, { cause: nameSpan });

    case 'plaintext':
      throw new Error(`<${tagName}> cannot be written in a template: the parser of the browser never closes it, reading as its text whatever follows it, the rest of the page included. Show a preformatted text with <pre>`, { cause: nameSpan });
  }
}

/**
 * Tells whether the parser of the browser may read the raw text elements below an element otherwise than as their text:
 * inside a `<select>` it ignores their start tag, below an `<mglyph>` or an `<malignmark>`, which it keeps in MathML
 * where the compiler creates HTML, they are elements as any other, and the `<title>` of an `<svg>` it has closed before
 * (at a `<tr>` in a `<foreignObject>`, when the `<svg>` is in a `<table>`) is the one of HTML, whose text ends at the
 * first `</title>`.
 *
 * @param tagName - The tag name of the element.
 * @param namespace - The namespace of the element.
 * @returns `true` for such an element.
 */
function readsRawTextAsMarkup(tagName: string, namespace: ElementNamespace): boolean {
  const name = tagName.toLowerCase();
  return name === 'mglyph' || name === 'malignmark' || name === (namespace === 'html' ? 'select' : 'title');
}

/**
 * Ensures the parser of the browser reads an element where it is written as the compiler does: the server writes the
 * text of a raw text element (`<xmp>`, `<iframe>`, `<noembed>`, `<noframes>`) as it is, only its end tag neutralized,
 * which is safe only where the browser reads that text as text.
 *
 * N.B. Deliberate: these are refused rather than rendered. An `<svg>` inside MathML and a `<math>` inside SVG are
 * elements of the namespace around them for the browser, so the elements the compiler takes for their HTML integration
 * points hold no HTML, and a raw text element below them, a `<select>`, an `<mglyph>` or an `<malignmark>` is parsed as
 * markup: a value interpolated in it would be elements of the page. So are the elements only HTML has in SVG or MathML
 * content: created in that namespace they show nothing, while in the HTML of the server many of them close the `<svg>`,
 * so that a `<title>` below them is the one of HTML, whose text ends at the `</title>` of a value. The `<title>` of an
 * `<svg>`, of which the browser shows the text alone, holds no element at all, since what closes the `<svg>` is not
 * always known here: a table part in a `<foreignObject>`, or the content a `@render` writes. Do not accept them.
 *
 * @param tagName - The name of the tag.
 * @param cursor - The cursor, holding the namespace and the elements the element is written in.
 * @param nameSpan - The span of the tag name.
 * @throws If the element is a `<math>` in SVG content, an `<svg>` in MathML content out of an `<annotation-xml>`, a
 *   custom element in SVG or MathML content or below an `<mglyph>` or an `<malignmark>`, an element only HTML has in
 *   SVG or MathML content, any element in the `<title>` of an `<svg>`, or a raw text element below a `<select>`, an
 *   `<mglyph>` or an `<malignmark>`.
 */
function assertParsedAsWritten(tagName: string, cursor: ParserCursor, nameSpan: Span): void {
  const { namespace, parentTag, markupAncestor } = cursor;
  const name = tagName.toLowerCase();
  if (markupAncestor === 'title') {
    throw new Error(`<${tagName}> cannot be written inside the <title> of an <svg>: the browser shows its text alone. Write text, interpolations and blocks only`, { cause: nameSpan });
  }

  if (namespace === 'svg' && name === 'math') {
    throw new Error(`<${tagName}> cannot be written inside SVG content: the parser of the browser reads it as an SVG element, not as MathML. Write it inside a <foreignObject>`, { cause: nameSpan });
  }

  if (namespace === 'mathml' && name === 'svg' && parentTag !== 'annotation-xml') {
    throw new Error(`<${tagName}> cannot be written inside MathML content: the parser of the browser reads it as a MathML element, not as SVG. Write it inside an <annotation-xml>`, { cause: nameSpan });
  }

  // The server writes the shadow root of a component where its tag stands: there the browser reads it, and the raw
  // text elements of its template, as elements of SVG or MathML, whose text is markup
  if ((namespace !== 'html' || (markupAncestor !== undefined && markupAncestor !== 'select')) && isValidCustomElementName(name, false)) {
    throw new Error(`<${tagName}> cannot be written inside ${namespace === 'html' ? `<${markupAncestor}>` : namespace === 'svg' ? 'SVG content' : 'MathML content'}: the parser of the browser creates no custom element there, and reads what the server writes for it as markup. Write it inside an element whose content is HTML, as a <foreignObject>`, { cause: nameSpan });
  }

  if (namespace !== 'html' && (HTML_ELEMENTS.has(name) || (namespace === 'mathml' && name === 'title'))) {
    throw new Error(`<${tagName}> cannot be written inside ${namespace === 'svg' ? 'SVG' : 'MathML'} content: it is an HTML element, which the browser does not render there. Write it inside ${namespace === 'svg' ? 'a <foreignObject>' : 'an <mtext>'}`, { cause: nameSpan });
  }

  if (markupAncestor !== undefined && isRawTextElement(name)) {
    throw new Error(`<${tagName}> cannot be written inside <${markupAncestor}>: the parser of the browser reads its content as markup there, not as text, so a value interpolated in it would be elements of the page. Write it out of the <${markupAncestor}>`, { cause: nameSpan });
  }
}

/**
 * Ensures a `<template>` of HTML is written in lower case: the parser of the browser reads a `<TEMPLATE>` as a
 * `<template>`, its children as its content, while the browser would create an element holding them, never checked as
 * the content of a `<template>`.
 *
 * @param tagName - The name of the tag.
 * @param parentNamespace - The namespace of the element holding it.
 * @param nameSpan - The span of the tag name.
 * @throws If the tag names a `<template>` in another case.
 */
function assertTemplateCase(tagName: string, parentNamespace: ElementNamespace, nameSpan: Span): void {
  if (tagName !== 'template' && tagName.toLowerCase() === 'template' && getElementNamespace(tagName, parentNamespace) === 'html') {
    throw new Error(`<${tagName}> is written in lower case, <template>: the parser of the browser reads it as a <template> whatever its case`, { cause: nameSpan });
  }
}

/**
 * Ensures a tag names an element as the parser of the browser names it: in lower case, but for the SVG elements holding
 * upper-case letters (`clipPath`, `foreignObject`…), since the browser gives this name to the element the server writes,
 * while the code rendering the template creates the element as written (a `<DIV>` would be an element no style, query or
 * hydration finds as a `<div>`, an `<SVG>` an HTML element drawing nothing).
 *
 * A tag naming what the template imports, or written as the class of a component (`<UserCard>`, see
 * `namesComponentClass`), is told to be written with the selector of the component.
 *
 * @param tagName - The name of the tag.
 * @param scope - The scope the tag is written with, if any.
 * @param cursor - The parser cursor, holding the namespace of the element around the tag and the names imported.
 * @param nameSpan - The span of the tag name.
 * @throws If the tag names the element otherwise.
 */
function assertTagCase(tagName: string, scope: string | undefined, cursor: ParserCursor, nameSpan: Span): void {
  const name = readTagName(tagName, cursor.namespace);
  if (name !== tagName) {
    const imported = scope === undefined && cursor.importedNames.has(tagName);
    if (imported || namesComponentClass(tagName, name, cursor.namespace)) {
      const selector = toKebabCase(tagName);
      const tag = `<${scope === undefined ? '' : `${scope}:`}${selector.includes('-') ? selector : `my-${selector}`}>`;
      throw new Error(`<${tagName}> ${imported ? `names what the template imports as ${tagName}` : 'is no element of HTML'}: a component is written with the tag its selector gives it, e.g. ${tag}`, { cause: nameSpan });
    }

    throw new Error(`<${tagName}> is read by the parser of the browser as <${name}>: write <${name}>`, { cause: nameSpan });
  }
}

/**
 * Tells whether a tag looks like the class of a component, as other frameworks write one (`<UserCard>`): it starts with
 * an upper-case letter, holds no hyphen and names no element of HTML in lower case.
 *
 * @param tagName - The name of the tag, as written.
 * @param name - The name the parser of the browser gives to the element.
 * @param parentNamespace - The namespace of the element holding it.
 * @returns `true` if the tag looks like the class of a component.
 */
function namesComponentClass(tagName: string, name: string, parentNamespace: ElementNamespace): boolean {
  return /^[A-Z][^-]*$/.test(tagName) && getElementNamespace(name, parentNamespace) === 'html' && !HTML_ELEMENTS.has(name) && name !== 'a' && name !== 'title';
}

/**
 * Ensures the `encoding` of an `<annotation-xml>` is static: it decides whether the parser of the browser reads its
 * content as HTML or as MathML (see `getChildrenNamespace`), when it parses the HTML of the server, while the code
 * rendering the template creates the content in a namespace chosen when the template is compiled.
 *
 * @param attributes - The attributes of the element.
 * @param conditionalBindings - The conditional bindings of the element, whose branches cannot write `encoding`.
 * @throws If `encoding` is bound, or written by a branch.
 */
function assertStaticEncoding(attributes: readonly AttributeNode[], conditionalBindings: readonly ConditionalBindingNode[]): void {
  const bound = attributes.find(attribute => isEncoding(attribute) && typeof attribute.value !== 'string') ?? findBranchEncoding(conditionalBindings);
  if (bound) {
    throw new Error('The encoding of an <annotation-xml> decides whether the browser reads its content as HTML or as MathML: write it as a static attribute, e.g. encoding="text/html"', { cause: bound.span });
  }
}

/**
 * Finds the `encoding` a branch of the conditional bindings of an element writes, nested branches included.
 *
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @returns The attribute, `undefined` when no branch writes one.
 */
function findBranchEncoding(conditionalBindings: readonly ConditionalBindingNode[]): AttributeNode | undefined {
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      const encoding = branches[j].attributes.find(isEncoding) ?? findBranchEncoding(branches[j].conditionalBindings);
      if (encoding) {
        return encoding;
      }
    }
  }

  return undefined;
}

/**
 * Tells whether an attribute writes the `encoding` of an element, its name in any case, `attr.` included.
 *
 * @param attribute - The attribute.
 * @returns `true` for `encoding`.
 */
function isEncoding({ name, attribute }: AttributeNode): boolean {
  return (attribute ?? name).toLowerCase() === 'encoding';
}

/**
 * Ensures an element holding content is no void element of HTML (`<br>`, `<input>`, `<img>`…), which holds none: the
 * browser would get the content inside it, never shown, while the server writes no end tag for it, so that the parser
 * of the page puts the content beside it. SVG and MathML content holds none of them (see {@link assertParsedAsWritten}).
 *
 * @param tagName - The name of the tag.
 * @param nameSpan - The span of the tag name.
 * @throws If the element is void.
 */
function assertNotVoid(tagName: string, nameSpan: Span): void {
  if (isVoidElement(tagName)) {
    throw new Error(`<${tagName}> is a void element, which holds no content: close it with />, as <${tagName} />`, { cause: nameSpan });
  }
}

/**
 * Ensures the content of an element the HTML parser reads as text (`<textarea>`, `<title>`, the raw text elements, a
 * `<noscript>` in the browser running the scripts) holds only text and interpolations: the comments marking a block, a
 * `@render` or an element with a structural directive in the HTML rendered on the server would be text there, shown and
 * submitted, and so would the tags of an element, where the template renders the element, which hydration would find
 * nowhere.
 *
 * @param tagName - The tag name of the element.
 * @param children - The nodes of its content.
 * @throws If one of the nodes is a block, a `@render` or an element.
 */
function assertTextContent(tagName: string, children: readonly ASTNode[]): void {
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (MARKED_NODES.has(child.type) || (child.type === ASTNodeType.Element && isStructuralElement(child))) {
      throw new Error(`A block, a @render or an element with a structural directive cannot be written inside <${tagName}>, whose content the HTML parser reads as text: the comments marking it on the server would be text too. Compute the text with an interpolation instead, e.g. { done() ? 'Done' : 'Pending' }`, { cause: child.span });
    }

    if (child.type === ASTNodeType.Element) {
      throw new Error(`<${child.tagName}> cannot be written inside <${tagName}>, whose content the HTML parser reads as text: its tags would be text in the HTML of the server. Write text and interpolations only`, { cause: child.nameSpan });
    }
  }
}

/**
 * Sets the HTML of the content of a standard `<template>` element, once its children are parsed (see
 * `ElementNode.content`): any other node is left as it is. A `<template>` of an `<svg>` or of a `<math>` is an element
 * of that namespace, which has no content: the browser parses its children as the ones of any element, and so they
 * render.
 *
 * @param node - The node parsed.
 * @param namespace - The namespace of the node.
 * @throws If the content of a standard `<template>` binds anything (see `serializeTemplateContent`).
 */
function setTemplateContent(node: MaybeASTNodeWithSpan<ElementNode> | MaybeASTNodeWithSpan<TemplateNode>, namespace: ElementNamespace): void {
  if (node.type === ASTNodeType.Element && node.tagName === 'template' && namespace === 'html') {
    node.content = serializeTemplateContent(node.children);
  }
}

/**
 * Takes the `is` attribute of a customized built-in element out of the attributes of an element (see `ElementNode.is`):
 * it names the component the element is, and decides its class when it is created, so it is written once as a static
 * custom element name, on a native element, never bound nor written by a branch. Its name is read in any case, as the
 * parser of the browser reads it.
 *
 * @param tagName - The tag name of the element.
 * @param attributes - The attributes of the element, the `is` attribute removed.
 * @param conditionalBindings - The conditional bindings of the element, whose branches cannot write `is`.
 * @returns The `is` attribute, `undefined` when the element has none.
 * @throws If the attribute is written twice, bound, has no value or a value that is not a valid custom element name, is
 *   written on a custom element or by a branch of a conditional binding.
 */
function takeIs(tagName: string, attributes: AttributeNode[], conditionalBindings: ConditionalBindingNode[]): (AttributeNode & { value: string }) | undefined {
  assertNoBranchIs(tagName, conditionalBindings);
  const index = attributes.findIndex(isIsAttribute);
  if (index === -1) {
    return undefined;
  }

  const last = attributes.findLast(isIsAttribute)!;
  if (last !== attributes[index]) {
    throw new Error(`Attribute "is" is bound more than once on <${tagName}>`, { cause: last.span });
  }

  const attribute = attributes[index];
  const { value, span } = attribute;
  if (typeof value !== 'string' || attribute.bare) {
    throw new Error(`The is attribute of <${tagName}> must be a static selector, e.g. is="copy-button": it decides the class of the element when it is created`, { cause: span });
  }

  if (isValidCustomElementName(tagName, false)) {
    throw new Error(`<${tagName}> is a custom element: is="…" names the customized built-in element a native element is, e.g. <button is="copy-button">`, { cause: span });
  }

  if (!isValidCustomElementName(value, false)) {
    throw new Error(`"${value}" is not a valid custom element name: is="…" names the selector of a customized built-in element, e.g. <button is="copy-button">`, { cause: span });
  }

  attributes.splice(index, 1);
  return attribute as AttributeNode & { value: string };
}

/**
 * Ensures no branch of the conditional bindings of an element writes its `is` attribute, nested branches included: it
 * decides the class of the element when it is created.
 *
 * @param tagName - The tag name of the element.
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @throws If a branch writes `is`.
 */
function assertNoBranchIs(tagName: string, conditionalBindings: ConditionalBindingNode[]): void {
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      const branch = branches[j];
      const is = branch.attributes.find(isIsAttribute);
      if (is) {
        throw new Error(`The is attribute of <${tagName}> cannot be written by a branch: it decides the class of the element when it is created, written as a static attribute, e.g. <button is="copy-button">`, { cause: is.span });
      }

      assertNoBranchIs(tagName, branch.conditionalBindings);
    }
  }
}

/**
 * Tells whether an attribute is the `is` attribute, whose name the parser of the browser reads in any case.
 *
 * @param attribute - The attribute.
 * @returns `true` for `is`, `IS`…
 */
function isIsAttribute({ name }: AttributeNode): boolean {
  return name.toLowerCase() === 'is';
}

/**
 * Gives what an attribute of a native element binds: `title` and `attr.title` write the same attribute, which no input
 * takes, and so do `title` and `TITLE`, since the parser of the browser reads the name of an attribute in any case: of
 * two attributes of the HTML of the server differing by their case it keeps the first.
 *
 * @param attribute - The attribute.
 * @returns The name of the attribute it writes, as the parser of the browser reads it (see `readAttributeName`).
 */
function nativeAttributeKey({ name, attribute }: AttributeNode): string {
  return readAttributeName(attribute ?? name);
}

/**
 * Gives what an attribute of a custom element binds, as far as the parser knows: the name as written, since `title` may
 * be an input of the component, which the type-check knows (see `assertUniqueComponentAttributes`).
 *
 * @param attribute - The attribute.
 * @returns The name as written.
 */
function writtenAttributeKey({ name }: AttributeNode): string {
  return name;
}

/**
 * Ensures every class is toggled at most once at a time on an element, across the element itself and all of its
 * (nested) conditional bindings, as {@link assertUniqueAttributes} does for the attributes: the branches of a
 * conditional binding can toggle the same class, since only one of them is applied at a time.
 *
 * @param classBindings - Class binding nodes to check.
 * @param conditionalBindings - Conditional bindings whose class bindings are checked recursively.
 * @param tagName - Tag name of the element, used in the error message.
 * @param bound - Names of the classes already toggled on the element.
 * @throws If a class is toggled more than once.
 */
function assertUniqueClassBindings(classBindings: ClassBindingNode[], conditionalBindings: ConditionalBindingNode[], tagName: string, bound = new DeclaredNames()): void {
  for (let i = 0; i < classBindings.length; i++) {
    const { className, span } = classBindings[i];
    if (bound.has(className)) {
      throw new Error(`Class "${className}" is bound more than once on <${tagName}>`, { cause: span });
    }

    bound.add(className);
  }

  assertUniqueInBranches(conditionalBindings, bound, branch => assertUniqueClassBindings(branch.classBindings, branch.conditionalBindings, tagName, bound));
}

/**
 * Ensures every part is toggled at most once at a time on an element, across the element itself and all of its
 * (nested) conditional bindings, as {@link assertUniqueClassBindings} does for the classes.
 *
 * @param partBindings - Part binding nodes to check.
 * @param conditionalBindings - Conditional bindings whose part bindings are checked recursively.
 * @param tagName - Tag name of the element, used in the error message.
 * @param bound - Names of the parts already toggled on the element.
 * @throws If a part is toggled more than once.
 */
function assertUniquePartBindings(partBindings: PartBindingNode[], conditionalBindings: ConditionalBindingNode[], tagName: string, bound = new DeclaredNames()): void {
  for (let i = 0; i < partBindings.length; i++) {
    const { partName, span } = partBindings[i];
    if (bound.has(partName)) {
      throw new Error(`Part "${partName}" is bound more than once on <${tagName}>`, { cause: span });
    }

    bound.add(partName);
  }

  assertUniqueInBranches(conditionalBindings, bound, branch => assertUniquePartBindings(branch.partBindings, branch.conditionalBindings, tagName, bound));
}

/**
 * Ensures every style property is set at most once at a time on an element, across the element itself and all of its
 * (nested) conditional bindings, as {@link assertUniqueAttributes} does for the attributes: the branches of a
 * conditional binding can set the same property, since only one of them is applied at a time. A property set with
 * different units counts once.
 *
 * @param styleBindings - Style binding nodes to check.
 * @param conditionalBindings - Conditional bindings whose style bindings are checked recursively.
 * @param tagName - Tag name of the element, used in the error message.
 * @param bound - Names of the properties already set on the element.
 * @throws If a property is set more than once.
 */
function assertUniqueStyleBindings(styleBindings: StyleBindingNode[], conditionalBindings: ConditionalBindingNode[], tagName: string, bound = new DeclaredNames()): void {
  for (let i = 0; i < styleBindings.length; i++) {
    const { property, span } = styleBindings[i];
    if (bound.has(property)) {
      throw new Error(`Style property "${property}" is bound more than once on <${tagName}>`, { cause: span });
    }

    bound.add(property);
  }

  assertUniqueInBranches(conditionalBindings, bound, branch => assertUniqueStyleBindings(branch.styleBindings, branch.conditionalBindings, tagName, bound));
}

/**
 * Ensures every directive (or structural directive) is applied at most once at a time on an element, across the element
 * itself and all of its (nested) conditional bindings, and every directive property is
 * bound at most once at a time, across the directive itself and all of its (nested) conditional bindings.
 *
 * Directive properties don't clash with the element attributes, nor with the
 * properties of other directives, since each directive binds its own instance.
 * Directives and structural directives are checked separately, each kind through its own call.
 *
 * @param tagName - Tag name of the element, used in the error messages.
 * @param directives - Directive nodes to check.
 * @param conditionalBindings - Conditional bindings whose directives are checked recursively.
 * @param getDirectives - Returns the directives of the kind being checked applied by a branch of a conditional binding.
 * @param applied - Selectors of the directives already applied on the element.
 * @throws If a directive is applied more than once, or one of its properties is bound more than once.
 */
function assertUniqueDirectives(tagName: string, directives: (DirectiveNode | StructuralDirectiveNode)[], conditionalBindings: ConditionalBindingNode[], getDirectives: Function<[branch: ConditionalBindingBranchNode], (DirectiveNode | StructuralDirectiveNode)[]>, applied = new DeclaredNames()): void {
  for (let i = 0; i < directives.length; i++) {
    const directive = directives[i];
    const { selector, attributes, span, type } = directive;
    const [kind, property] = type === ASTNodeType.Directive
      ? ['Directive', 'directive']
      : ['Structural directive', 'structural directive'];

    if (applied.has(selector)) {
      throw new Error(`${kind} "${selector}" is applied more than once on <${tagName}>`, { cause: span });
    }

    applied.add(selector);
    // A structural directive declares no conditional binding of its own
    assertUniqueAttributes(attributes, type === ASTNodeType.Directive ? directive.conditionalBindings : [], writtenAttributeKey, name =>`Property "${name}" of ${property} "${selector}" is bound more than once on <${tagName}>`);
  }

  assertUniqueInBranches(conditionalBindings, applied, branch => assertUniqueDirectives(tagName, getDirectives(branch), branch.conditionalBindings, getDirectives, applied));
}

/**
 * Builds the node of the declaration of a template, `<template name(…)>`, without its children.
 *
 * @param nameSpan - Span of the tag name, `template`.
 * @param declaration - The name of the template.
 * @param parameters - The text of the parameters the template declares after its name, if any.
 * @returns The node of the template.
 * @throws If the template has no parameters (`name()` declares none), or they are not valid.
 */
function toTemplateNode(nameSpan: TemplateNode['nameSpan'], declaration: TemplateDeclarationNode, parameters: string | undefined): MaybeASTNodeWithSpan<TemplateNode> {
  if (parameters === undefined) {
    throw new Error(`A template lists its parameters in parentheses after its name, even when it has none: <template ${declaration.name}()>`, { cause: declaration.nameSpan });
  }

  return {
    type: ASTNodeType.Template,
    nameSpan,
    declaration,
    // The parameters follow the name, after the `(` opening them
    parameters: parseTemplateParameters(parameters, declaration.nameSpan.end + 1, declaration.name),
    children: []
  };
}

/**
 * Tells whether an attribute of a `<template>` declaring a template is bound: an expression or an `attr.` binding,
 * where a template takes only static attributes.
 *
 * @param attribute - The attribute.
 * @returns `true` for a bound attribute.
 */
function isBoundAttribute({ value, attribute, twoWay }: AttributeNode): boolean {
  return typeof value !== 'string' || attribute !== undefined || twoWay === true;
}

/**
 * Ensures an element can be named by an element ref: the ref names it in the whole of its scope, so the
 * element must exist as long as the scope does. A structural directive, applied directly or by a conditional binding,
 * may not render it.
 *
 * @param element - The element.
 * @param ref - The element ref the element declares.
 * @throws If a structural directive is applied to the element.
 */
function assertNameableElement(element: Pick<ElementNode, 'tagName' | 'structuralDirectives' | 'conditionalBindings'>, ref: ElementRefNode): void {
  const { tagName } = element;
  if (isStructuralElement(element)) {
    throw new Error(`<${tagName}> cannot declare #${ref.name}: its structural directives may not render it. Declare the ref on an element inside it, whose content is a scope of its own`, { cause: ref.span });
  }
}

/**
 * Ensures the tag of an element naming a scope (`<legacy:acme-button>`) can be one: a valid name of a scope before a
 * custom element name, since a scope holds only components.
 *
 * @param scope - The name of the scope.
 * @param tagName - The tag name after it.
 * @param scopeSpan - The span of the name of the scope.
 * @param nameSpan - The span of the tag name.
 * @throws When the name of the scope is invalid, or the tag name is not a custom element name.
 */
function assertScopedTag(scope: string, tagName: string, scopeSpan: Span, nameSpan: Span): void {
  const invalid = describeInvalidScopeName(scope);
  if (invalid) {
    throw new Error(invalid, { cause: scopeSpan });
  }

  if (!isValidCustomElementName(tagName, false)) {
    throw new Error(`<${scope}:${tagName}> names a scope, which holds only components: ${tagName} is not a custom element name`, { cause: nameSpan });
  }
}

/**
 * Returns `true` if the next token in the stream is a closing tag for the given tag name.
 *
 * @param cursor - Parser cursor to peek from.
 * @param tagName - The expected tag name to match.
 * @param written - The tag name as the opening tag writes it, with the scope it names, which the closing tag may write
 *   too (`</legacy:acme-button>`).
 * @returns `true` if the next token is TAG_CLOSE_NAME matching `tagName`.
 */
function isTagClose(cursor: ParserCursor, tagName: string, written: string): boolean {
  const nextToken = cursor.peek();
  
  switch (nextToken.type) {
    case TokenType.EOF:
      throw new Error(`Expected closing tag ${tagName} while file is over`);

    // In a block, a `}` closes it: the elements opened in the block close before it. The token spans the text before it
    case TokenType.BLOCK_CLOSE:
      throw new Error(`'}' closes the block holding <${tagName}>, which is still open: write </${tagName}> before it, or the brace as text, &rbrace; or { '}' }`, { cause: { start: nextToken.span.end - 1, end: nextToken.span.end } });
    
    case TokenType.TAG_CLOSE_NAME:
      const tokenTagName = nextToken.parts[0]; 
      if (tokenTagName === tagName || tokenTagName === written) {
        return true;
      } else {
        throw `Expected closing tag ${tagName}, found ${tokenTagName}`;
      }
    
    default:
      return false;
  }
}
