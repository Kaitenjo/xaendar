import { type ASTNode, ASTNodeType, type AttributeNode, type ElementNode, type ExtensionRegistry, type Span, walkTemplate } from '@xaendar/compiler';
import { ARIA_ATTRIBUTES, ARIA_ROLES, type AriaValue, INTERACTIVE_ROLES, REQUIRED_ARIA_ATTRIBUTES } from '../costants/aria.constant';
import type { TemplateWarning } from '../types/template-warning.type';
import { collectElementBindings, type ElementBindings } from '../utils/element-bindings/element-bindings.utils';
import { findMisspelledName } from '../utils/misspelled-name/misspelled-name.utils';

/**
 * The elements the keyboard reaches, or whose clicks are not the ones of an action: a `<canvas>` reads where it is clicked.
 */
const INTERACTIVE_ELEMENTS: ReadonlySet<string> = new Set(['a', 'area', 'audio', 'button', 'canvas', 'details', 'dialog', 'embed', 'iframe', 'input', 'label', 'object', 'option', 'select', 'summary', 'textarea', 'video']);
/**
 * The elements a `<label>` names.
 */
const LABELED_ELEMENTS: ReadonlySet<string> = new Set(['button', 'input', 'meter', 'output', 'progress', 'select', 'textarea']);
/**
 * The elements which may have a name, or a content, the template does not show.
 */
const OPAQUE_ELEMENTS: ReadonlySet<string> = new Set(['audio', 'canvas', 'embed', 'iframe', 'input', 'meter', 'object', 'progress', 'select', 'selectedcontent', 'textarea', 'video']);
/**
 * The elements without a meaning of their own, which `role="presentation"` takes nothing from.
 */
const MEANINGLESS_ELEMENTS: ReadonlySet<string> = new Set(['div', 'span']);
/**
 * The attributes giving a name to an element.
 */
const NAMING_ATTRIBUTES = ['aria-label', 'aria-labelledby', 'title'];
/**
 * A heading.
 */
const HEADING = /^h[1-6]$/;
/**
 * A listener only holding an event back, which is no action.
 */
const HOLDING_HANDLER = /^\$event\.(?:stopPropagation|stopImmediatePropagation|preventDefault)$/;
/**
 * An address which is none: the page is written for the click alone.
 */
const EMPTY_ADDRESS = /^\s*(?:#\s*$|javascript:)/i;

/**
 * An element whose content is being walked.
 */
type OpenElement = {
  /**
   * The element.
   */
  readonly node: ElementNode;
  /**
   * What the template writes on it.
   */
  readonly bindings: ElementBindings;
  /**
   * Whether the template may not show all the element is: a component, an element of another library, one with a directive.
   */
  readonly opaque: boolean;
  /**
   * Whether the element, or one around it, may be hidden from the screen readers.
   */
  readonly hidden: boolean;
  /**
   * Whether an opaque element is around it, which may handle the keyboard for it, or tie a `<label>` to its field.
   */
  readonly adopted: boolean;
  /**
   * Whether the element, or one around it, handles the keyboard for what it holds.
   */
  readonly keyboard: boolean;
  /**
   * Whether the element is drawn by an `<svg>`, or is one.
   */
  readonly svg: boolean;
  /**
   * Whether a `<label>` around the element names it.
   */
  readonly labeled: boolean;
  /**
   * Whether its content may hold a text a screen reader reads.
   */
  named: boolean;
  /**
   * Whether its content may hold something the keyboard reaches.
   */
  control: boolean;
  /**
   * Whether its content may hold an element a `<label>` names.
   */
  field: boolean;
};

/**
 * Finds what keeps a part of a template from who does not see the page or does not use a mouse: a picture without its
 * text, a button without a name, a click the keyboard cannot make, a mistake in ARIA.
 *
 * Nothing is reported unless it is sure: a bound value is never read, an attribute written in one branch of a
 * conditional binding counts as written, a component, a `<slot>` and a `@render` may hold anything, and an element with a
 * directive may get from it what it lacks.
 *
 * @param ast - The top-level nodes of the template.
 * @param registry - The compiler extensions, which tell what the nodes of an extension hold.
 * @returns The warnings, in the order of the template.
 */
export function getAccessibilityWarnings(ast: readonly ASTNode[], registry?: ExtensionRegistry): TemplateWarning[] {
  return new AccessibilityCheck().run(ast, registry);
}

/**
 * Checks a template on behalf of {@link getAccessibilityWarnings}.
 */
class AccessibilityCheck {
  /**
   * The warnings found.
   */
  private readonly _warnings = new Array<TemplateWarning>();
  /**
   * The elements whose content is being walked, the innermost last.
   */
  private readonly _open = new Array<OpenElement>();
  /**
   * The warnings on the buttons without a name whose `id` a `<label>` may point to.
   */
  private readonly _unnamed = new Array<TemplateWarning>();
  /**
   * Whether a `<label>` of the template points to an element by its `id`.
   */
  private _labels = false;

  /**
   * Checks a template.
   *
   * @param ast - The top-level nodes of the template.
   * @param registry - The compiler extensions.
   * @returns The warnings, in the order of the template.
   */
  public run(ast: readonly ASTNode[], registry?: ExtensionRegistry): TemplateWarning[] {
    walkTemplate(ast, [], {
      element: node => this._enter(node),
      leaveElement: () => this._leave(this._open.pop()!),
      text: node => {
        if (node.type !== ASTNodeType.Text || node.value.trim()) {
          this._mark({ named: true });
        }
      },
      render: () => this._mark({ named: true, control: true, field: true }),
      extensionNode: () => this._mark({ named: true })
    }, false, registry);

    return this._warnings.concat(this._labels ? [] : this._unnamed).sort((a, b) => a.span.start - b.span.start);
  }

  /**
   * Records what the innermost element holds.
   *
   * @param held - What it holds: what is left out, or `false`, changes nothing.
   */
  private _mark({ named, control, field }: Partial<Pick<OpenElement, 'named' | 'control' | 'field'>>): void {
    const parent = this._open.at(-1);
    if (parent) {
      parent.named ||= !!named;
      parent.control ||= !!control;
      parent.field ||= !!field;
    }
  }

  /**
   * Adds a warning.
   *
   * @param span - Where the mistake is.
   * @param message - The message.
   */
  private _warn(span: Span, message: string): void {
    this._warnings.push({ span, message });
  }

  /**
   * Opens an element, and checks what does not depend on its content.
   *
   * @param node - The element.
   */
  private _enter(node: ElementNode): void {
    const { tagName, is } = node;
    const parent = this._open.at(-1);
    const bindings = collectElementBindings(node);
    const component = tagName.includes('-') || is !== undefined;
    const open: OpenElement = {
      node,
      bindings,
      opaque: component || bindings.directives,
      adopted: !!parent?.adopted || !!parent?.opaque,
      hidden: !!parent?.hidden || node.attributes.some(({ name, value }) => name === 'hidden' && typeof value === 'string' && value !== 'until-found') || mayBe(find(bindings, 'aria-hidden'), 'true'),
      keyboard: !!parent?.keyboard || !!find(bindings, 'tabindex') && listensToKeys(bindings),
      svg: tagName === 'svg' || !!parent?.svg && parent.node.tagName !== 'foreignObject',
      labeled: tagName === 'label' || !!parent?.labeled,
      named: false,
      control: false,
      field: false
    };
    this._open.push(open);
    this._labels ||= tagName === 'label' && pointsToField(bindings);
    if (component) {
      return;
    }

    this._checkAria(open);
    const tabindex = find(bindings, 'tabindex');
    if (typeof tabindex?.value === 'string' && Number(tabindex.value) > 0) {
      this._warn(tabindex.span, `tabindex="${tabindex.value}" comes before everything else of the page, out of its order: write tabindex="0", or tabindex="{ ${Number(tabindex.value)} }" when it is meant.`);
    }

    if (!open.opaque && !open.hidden) {
      this._checkAlternative(open);
      this._checkLink(open);
    }
  }

  /**
   * Checks the role and the `aria-*` attributes of an element: their names, their values and the ones its role needs.
   *
   * @param element - The element.
   */
  private _checkAria({ node, bindings, opaque }: OpenElement): void {
    for (let i = 0; i < bindings.attributes.length; i++) {
      const { name, nameSpan, value, valueSpan, attribute } = bindings.attributes[i];
      if (attribute !== undefined) {
        continue;
      }

      const expected = ARIA_ATTRIBUTES.get(name.toLowerCase());
      if (/^aria-/i.test(name) && !expected) {
        this._warn(nameSpan, `"${name}" is no attribute of ARIA: a screen reader ignores it.${suggest(name, ARIA_ATTRIBUTES.keys())}`);
      } else if (expected && typeof value === 'string') {
        const choices = describeExpectedValue(value, expected);
        if (choices) {
          this._warn(valueSpan ?? nameSpan, `"${value}" is no value of ${name}: write ${choices}.`);
        }
      }
    }

    const roles = readRoles(bindings);
    for (let i = 0; i < roles.length; i++) {
      const { name, span } = roles[i];
      if (!ARIA_ROLES.has(name) && !/^(?:doc|graphics)-/.test(name)) {
        this._warn(span, `"${name}" is no role of ARIA: a screen reader ignores it.${suggest(name, ARIA_ROLES)}`);
      }
    }

    const required = roles.length === 1 && !opaque && !hasState(node.tagName, roles[0].name, bindings) ? REQUIRED_ARIA_ATTRIBUTES.get(roles[0].name) : undefined;
    if (required && !find(bindings, required.attribute)) {
      this._warn(roles[0].span, `role="${roles[0].name}" needs ${required.attribute}, which a screen reader reads with it: write it${required.native ? `, or use ${required.native}` : ''}.`);
    }
  }

  /**
   * Checks that what is not a text has one: a picture, the link of a map, a frame.
   *
   * @param element - The element.
   */
  private _checkAlternative({ node: { tagName, nameSpan }, bindings }: OpenElement): void {
    if (isNamed(bindings)) {
      return;
    }

    if (tagName === 'iframe') {
      this._warn(nameSpan, '<iframe> has no title: a screen reader cannot tell what it holds. Write title="…", or aria-hidden="true" when there is nothing to read.');
    } else if (find(bindings, 'alt')) {
      return;
    } else if (tagName === 'img' && !find(bindings, 'role')) {
      this._warn(nameSpan, '<img> has no alt: a screen reader may read the name of its file. Describe the picture, alt="…", or write alt="" when it is decorative.');
    } else if (tagName === 'area' && find(bindings, 'href')) {
      this._warn(nameSpan, '<area> has no alt: write where its link leads, alt="…".');
    } else if (tagName === 'input' && find(bindings, 'type')?.value === 'image') {
      this._warn(nameSpan, '<input type="image"> has no alt: write what it does, alt="…".');
    }
  }

  /**
   * Checks that a link leads somewhere: without an address the keyboard does not reach it.
   *
   * @param element - The element.
   */
  private _checkLink({ node: { tagName, nameSpan }, bindings, svg, adopted, keyboard }: OpenElement): void {
    // The place of a link that is not one now (`aria-current`, `aria-disabled`) has no address, as HTML says
    if (tagName !== 'a' || svg || ['role', 'name', 'aria-current', 'aria-disabled'].some(name => find(bindings, name))) {
      return;
    }

    const href = find(bindings, 'href');
    if (!href) {
      // An id alone is the target of another link; the keyboard may be handled by the element, or by what is around it
      if (!adopted && !keyboard && (bindings.events.length || !find(bindings, 'id'))) {
        this._warn(nameSpan, '<a> without href is no link, and the keyboard does not reach it: write where it leads, href="…", or a <button> for an action.');
      }
    } else if (typeof href.value === 'string' && EMPTY_ADDRESS.test(href.value)) {
      this._warn(href.span, `href="${href.value}" leads nowhere: write the address of the link, "#top" for the top of the page, or a <button> for an action.`);
    }
  }

  /**
   * Closes an element: checks what depends on its content, and tells the one around it what it holds.
   *
   * @param element - The element.
   */
  private _leave(element: OpenElement): void {
    const { node: { tagName, attributes }, bindings, opaque, named, control, field } = element;
    if (!opaque) {
      if (!element.hidden) {
        this._checkName(element);
      }

      this._checkClick(element);
    }

    const unknown = opaque || tagName === 'slot';
    // Hidden for sure: what it holds names nothing around it
    const silent = attributes.some(attribute => nameOf(attribute) === 'aria-hidden' && attribute.value === 'true');
    const alt = tagName === 'img' ? find(bindings, 'alt')?.value !== '' : undefined;
    this._mark({
      named: !silent && (unknown || named || alt || isNamed(bindings) || OPAQUE_ELEMENTS.has(tagName)),
      control: unknown || control || INTERACTIVE_ELEMENTS.has(tagName),
      field: unknown || field || LABELED_ELEMENTS.has(tagName)
    });
  }

  /**
   * Checks that a button, a link and a heading hold a text, and that a `<label>` has a field.
   *
   * @param element - The element, its content walked.
   */
  private _checkName({ node: { tagName, nameSpan }, bindings, named, field, labeled, adopted }: OpenElement): void {
    if (tagName === 'label') {
      // One with an id may name an element through its aria-labelledby
      if (!field && !adopted && !pointsToField(bindings) && !find(bindings, 'id')) {
        this._warn(nameSpan, '<label> names no field: put the field inside it, or write its id, for="…".');
      }
    } else if (named || isNamed(bindings)) {
      return;
    } else if (tagName === 'button' && !labeled || tagName === 'a' && find(bindings, 'href')) {
      const warning = { span: nameSpan, message: `<${tagName}> has no text a screen reader can read: write one in it, or aria-label="…".` };
      (tagName === 'button' && find(bindings, 'id') ? this._unnamed : this._warnings).push(warning);
    } else if (HEADING.test(tagName) && !find(bindings, 'role')) {
      this._warn(nameSpan, `<${tagName}> is empty, and a screen reader announces a heading without text: write its text, or take it away.`);
    }
  }

  /**
   * Checks that the keyboard can do what a click on an element does.
   *
   * @param element - The element, its content walked.
   */
  private _checkClick({ node: { tagName }, bindings, hidden, adopted, keyboard, svg, control }: OpenElement): void {
    const click = bindings.events.find(({ name, handler }) => (name === 'click' || name === 'dblclick') && !HOLDING_HANDLER.test(handler));
    if (!click || hidden || adopted || keyboard || svg || control || INTERACTIVE_ELEMENTS.has(tagName) || tagName === 'slot' || listensToKeys(bindings)) {
      return;
    }

    // Esc closes a popover as it closes a <dialog>, and the keyboard writes in an editable element
    const editable = find(bindings, 'contenteditable');
    if (find(bindings, 'popover') || editable && editable.value !== 'false') {
      return;
    }

    const role = find(bindings, 'role');
    if (role && (typeof role.value !== 'string' || readRoles(bindings).some(({ name }) => INTERACTIVE_ROLES.has(name) || name === 'presentation' || name === 'none'))) {
      return;
    }

    this._warn(click.nameSpan, `(${click.name}) on <${tagName}> is out of reach of the keyboard: put a <button> ${tagName === 'img' ? 'around' : 'inside'} it${MEANINGLESS_ELEMENTS.has(tagName) ? ', or write role="presentation" when another control does the same' : ''}.`);
  }
}

/**
 * Gives the name of the attribute an attribute writes.
 *
 * @param attribute - The attribute.
 * @returns The name, without `attr.`, in lower case.
 */
function nameOf({ name, attribute }: AttributeNode): string {
  return (attribute ?? name).toLowerCase();
}

/**
 * Finds an attribute a template writes on an element, in any branch.
 *
 * @param bindings - What the template writes on the element.
 * @param name - The name of the attribute.
 * @returns The attribute, `undefined` when the element has none.
 */
function find({ attributes }: ElementBindings, name: string): AttributeNode | undefined {
  return attributes.find(attribute => nameOf(attribute) === name);
}

/**
 * Tells whether an attribute may have a value.
 *
 * @param attribute - The attribute, if any.
 * @param value - The value.
 * @returns `true` for an attribute with that value, or with a bound one.
 */
function mayBe(attribute: AttributeNode | undefined, value: string): boolean {
  return !!attribute && (typeof attribute.value !== 'string' || attribute.value === value);
}

/**
 * Tells whether an attribute of an element names it.
 *
 * @param bindings - What the template writes on the element.
 * @returns `true` with an `aria-label`, an `aria-labelledby` or a `title` that is not empty.
 */
function isNamed(bindings: ElementBindings): boolean {
  return NAMING_ATTRIBUTES.some(name => {
    const attribute = find(bindings, name);
    return attribute && attribute.value !== '';
  });
}

/**
 * Tells whether a `<label>` names its field by its `id`.
 *
 * @param bindings - What the template writes on the `<label>`.
 * @returns `true` with a `for`, its name in JSX included, which has a warning of its own.
 */
function pointsToField(bindings: ElementBindings): boolean {
  return !!find(bindings, 'for') || !!find(bindings, 'htmlfor');
}

/**
 * Tells whether the browser gives an element the state its role asks for.
 *
 * @param tagName - The tag of the element.
 * @param role - The role written on it.
 * @param bindings - What the template writes on it.
 * @returns `true` for a heading, a `<select>`, a `<meter>`, an `<input>` (as a combobox, one with a `list` alone) and a
 *   button opening a popover.
 */
function hasState(tagName: string, role: string, bindings: ElementBindings): boolean {
  if (role === 'combobox' && (tagName === 'input' || tagName === 'button')) {
    return !!find(bindings, tagName === 'input' ? 'list' : 'popovertarget');
  }

  return tagName === 'input' || tagName === 'meter' || tagName === 'select' || HEADING.test(tagName);
}

/**
 * Tells whether an element listens to the keyboard.
 *
 * @param bindings - What the template writes on the element.
 * @returns `true` with a listener of `keydown`, `keyup` or `keypress`, of any key.
 */
function listensToKeys({ events }: ElementBindings): boolean {
  return events.some(({ name }) => name.startsWith('key'));
}

/**
 * Reads the roles a template writes on an element, the ones of every branch.
 *
 * @param bindings - What the template writes on the element.
 * @returns The names of the roles, in lower case, and where they are written.
 */
function readRoles({ attributes }: ElementBindings): { name: string, span: Span }[] {
  return attributes.flatMap(attribute => {
    const { value, valueSpan } = attribute;
    // A static value holding a name is written, so it has its span
    return nameOf(attribute) === 'role' && typeof value === 'string' ? value.toLowerCase().split(/\s+/).filter(Boolean).map(name => ({ name, span: valueSpan! })) : [];
  });
}

/**
 * Describes the values an `aria-*` attribute takes, when the one written is none of them.
 *
 * @param value - The value written.
 * @param expected - What the attribute holds.
 * @returns The values to write, `undefined` for a right one.
 */
function describeExpectedValue(value: string, expected: AriaValue): string | undefined {
  const text = value.trim().toLowerCase();
  if (expected === 'text') {
    return undefined;
  }

  if (expected === 'number') {
    return text && Number.isFinite(Number(text)) ? undefined : 'a number';
  }

  const { words, list } = expected;
  if ((list ? text.split(/\s+/) : [text]).every(word => words.includes(word))) {
    return undefined;
  }

  // `undefined` is what an attribute left out means: nobody has to write it
  const choices = words.filter(word => word !== 'undefined');
  return `${choices.slice(0, -1).join(', ')} or ${choices.at(-1)}`;
}

/**
 * Suggests the name a mistyped one stands for.
 *
 * @param name - The name written.
 * @param names - The names that exist.
 * @returns The sentence to add to a message, empty when no name is close.
 */
function suggest(name: string, names: Iterable<string>): string {
  const meant = findMisspelledName(name, names);
  return meant ? ` Did you mean "${meant}"?` : '';
}
