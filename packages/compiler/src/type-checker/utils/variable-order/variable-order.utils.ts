import type { Expression } from 'typescript';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { getNodeScopes } from '../../../extension/utils/node-scopes/node-scopes.utils';
import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { CatchNode } from '../../../parser/types/nodes/catch-node.type';
import type { ConditionalBindingBranchNode } from '../../../parser/types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';
import type { DeferNode } from '../../../parser/types/nodes/defer-node.type';
import type { ElementNode } from '../../../parser/types/nodes/element-node.type';
import type { ElseIfNode } from '../../../parser/types/nodes/else-if-node.type';
import type { ElseNode } from '../../../parser/types/nodes/else-node.type';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import type { IfNode } from '../../../parser/types/nodes/if-node.type';
import type { RenderNode } from '../../../parser/types/nodes/render-node.type';
import type { TemplateNode } from '../../../parser/types/nodes/template-node.type';
import type { HydrateTrigger } from '../../../parser/types/triggers/hydrate-trigger.type';
import { getTemplateSpan, validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { getForVariables } from '../../../parser/utils/for-variables/for-variables.utils';
import { isStructuralElement, visitScopeDeclarations } from '../../../parser/utils/scope-declarations/scope-declarations.utils';
import type { Span } from '../../../types/span.type';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import type { Declaration } from '../../types/variable-order/declaration.type';
import type { Level } from '../../types/variable-order/level.type';
import type { OrderCheck } from '../../types/variable-order/order-check.type';
import type { ScopeNames } from '../../types/variable-order/scope-names.type';

/**
 * Checks that the element refs are read when their element exists, and the `@let` once they are initialized. A
 * element ref is visible in the whole of its scope, before its element too, but its element is created when the
 * render reaches it: an expression evaluated as soon as its part of the template is rendered (an interpolation, the
 * value of a binding, the condition of a block, the iterable of a `@for`, an argument of a `@render`, the value of a
 * `@let`) cannot read an element ref whose element comes after it in its scope. The same holds for a `@let`, whose
 * value cannot read the `@let` itself either. An event handler can, since it runs once the template is rendered. The
 * track expression of a `@for` reads none, since it only reads the item and the implicit variables of the `@for`.
 *
 * The content of a template is rendered where a `@render` calls it: an element ref or a `@let` declared outside of
 * the template, which its content reads, must be created before each `@render` of the template. The content, the
 * `@loading` and the `@error` of a `@defer` are rendered once the template holding it is (its triggers are armed in a
 * microtask after the render), so they read any variable declared outside of them, like an event handler; the
 * `@placeholder` is rendered where the block is, and the content of a `@hydrate` where the server rendered it.
 *
 * @example
 * checkVariableOrder(parseTemplate('<p>{ field.value }</p><input #field />'));             // [Error: "field" is read before …]
 * checkVariableOrder(parseTemplate('<button (click)="pick(field)">x</button><input #field />')); // undefined
 *
 * @param ast - The top-level nodes of the template.
 * @param registry - The extensions, which tell what the nodes of an extension hold.
 * @returns The errors, each one carrying the span of the read (or of the `@render`) as its cause, `undefined` if every
 *   read is valid.
 */
export function checkVariableOrder(ast: readonly ASTNode[], registry?: ExtensionRegistry): Error[] | undefined {
  const check: OrderCheck = { scopes: [], level: null, freeReads: new Map(), renders: [], registry };
  checkScope(ast, check);
  checkRenders(check);
  return check.errors;
}

/**
 * Checks the nodes of a scope, with the names it declares.
 *
 * @param nodes - The nodes of the scope.
 * @param check - The state of the check.
 */
function checkScope(nodes: readonly ASTNode[], check: OrderCheck): void {
  check.scopes.push(declareNames(nodes, new Map(), check.level));
  checkNodes(nodes, check);
  check.scopes.pop();
}

/**
 * Adds the element refs, the templates and the `@let` a scope declares to its names: the parser rejects a name declared
 * twice in a scope (`assertUniqueDeclarations`), but for the templates, the first one of a name several share only.
 *
 * @param nodes - The nodes of the scope.
 * @param names - The names of the scope.
 * @param level - The part of the template declaring the scope.
 * @returns The names of the scope.
 */
function declareNames(nodes: readonly ASTNode[], names: ScopeNames, level: Level): ScopeNames {
  // The namespaces of the elements don't decide when they are created
  visitScopeDeclarations(nodes, 'html', {
    ref: (element, { name }) => declareOnce(names, name, { position: element.span.start, level }),
    template: template => declareOnce(names, template.declaration.name, { position: null, level, template }),
    let: node => declareOnce(names, node.name, { position: node.span.end, level, let: node })
  });

  return names;
}

/**
 * Adds a name to the names of a scope, unless the scope declares it already: a name several templates share.
 *
 * @param names - The names of the scope.
 * @param name - The name.
 * @param declaration - Where the name is declared.
 */
function declareOnce(names: ScopeNames, name: string, declaration: Declaration): void {
  if (!names.has(name)) {
    names.set(name, declaration);
  }
}

/**
 * Checks the content of a template, as a part of the template of its own: a scope declaring the parameters of the
 * template.
 *
 * @param node - The template.
 * @param check - The state of the check.
 */
function checkTemplate(node: TemplateNode, check: OrderCheck): void {
  const { level } = check;
  check.level = node;
  const { parameters } = node;
  const names: ScopeNames = new Map(parameters.map(({ name }) => [name, { position: null, level: node }]));
  check.scopes.push(declareNames(node.children, names, node));
  // The default values are evaluated in the instance, like the bindings of its content
  for (let i = 0; i < parameters.length; i++) {
    const { initializer } = parameters[i];
    if (initializer) {
      checkReads(initializer, node.span, check);
    }
  }

  checkNodes(node.children, check);
  check.scopes.pop();
  check.level = level;
}

/**
 * Checks a `@render`: its arguments, evaluated when it is rendered, and the template it renders, whose free reads are
 * checked once the whole template is (see {@link checkRenders}).
 *
 * @param node - The `@render`.
 * @param check - The state of the check.
 */
function checkRender(node: RenderNode, check: OrderCheck): void {
  for (let i = 0; i < node.arguments.length; i++) {
    checkReads(node.arguments[i], node.span, check);
  }

  // A @render calling anything but the name of a template reads it, evaluated when it is rendered, like its arguments
  const template = resolve(node.callee, check)?.template;
  if (template) {
    check.renders.push({ template, node, level: check.level });
  } else {
    checkReads(node.calleeExpression, node.calleeSpan, check);
  }
}

/**
 * Checks the free reads of the templates (see {@link OrderCheck.freeReads}) against their `@render`s: a template
 * variable declared in the part of the template a `@render` is written in must come before it, while one declared
 * further out becomes a free read of the template the `@render` is written in, up to the part declaring it.
 *
 * @param check - The state of the check.
 */
function checkRenders(check: OrderCheck): void {
  const { freeReads, renders } = check;
  // A template rendering another one reads what the other one reads: the free reads spread until none is added
  for (let added = true; added;) {
    added = false;
    for (let i = 0; i < renders.length; i++) {
      const { template, level } = renders[i];
      const reads = freeReads.get(template);
      if (reads?.size) {
        for (const [declaration, name] of reads) {
          added = (declaration.level !== level && addFreeRead(check, level, declaration, name)) || added;
        }
      }
    }
  }

  for (let i = 0; i < renders.length; i++) {
    const { template, node, level } = renders[i];
    const reads = freeReads.get(template);
    if (reads?.size) {
      for (const [{ position, level: declarationLevel, let: letNode }, name] of reads) {
        if (declarationLevel === level && node.span.start < position!) {
          const message = letNode
            ? `"${name}" is read by the template rendered by @render ${node.callee} before its @let: render the template after the @let, or read it from an event handler`
            : `"${name}" is read by the template rendered by @render ${node.callee} before the element it names is created: render the template after the element, or read the ref from an event handler`;
          report(check, message, node.calleeSpan);
        }
      }
    }
  }
}

/**
 * Records a free read of a part of the template (see {@link OrderCheck.freeReads}).
 *
 * @param check - The state of the check.
 * @param level - The part of the template.
 * @param declaration - The element ref read.
 * @param name - The name of the variable.
 * @returns `true` if the read was not recorded yet.
 */
function addFreeRead(check: OrderCheck, level: Level, declaration: Declaration, name: string): boolean {
  let reads = check.freeReads.get(level);
  if (!reads) {
    reads = new Map();
    check.freeReads.set(level, reads);
  }

  const added = !reads.has(declaration);
  reads.set(declaration, name);
  return added;
}

/**
 * Checks a list of nodes of the current scope.
 *
 * @param nodes - The nodes.
 * @param check - The state of the check.
 */
function checkNodes(nodes: readonly ASTNode[], check: OrderCheck): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case ASTNodeType.Interpolation:
        checkReads(node.expression, node.span, check);
        break;

      case ASTNodeType.Element:
        checkElement(node, check);
        break;

      case ASTNodeType.If:
        checkIf(node, check);
        break;

      case ASTNodeType.For:
        checkFor(node, check);
        break;

      case ASTNodeType.Switch:
        checkReads(node.expression, node.span, check);
        for (let j = 0; j < node.children.length; j++) {
          const caseNode = node.children[j];
          checkCaseValues(caseNode.condition, caseNode.conditionSpans, check);
          checkScope(caseNode.children, check);
        }
        break;

      case ASTNodeType.Hydrate:
        checkTriggers(node.triggers, check);
        checkTriggers(node.prefetch, check);
        checkScope(node.children, check);
        break;

      case ASTNodeType.Client:
        checkScope(node.children, check);
        if (node.placeholder) {
          checkScope(node.placeholder.children, check);
        }
        break;

      case ASTNodeType.Try:
        checkScope(node.children, check);
        checkErrorScope(node.catch, check);
        break;

      case ASTNodeType.Defer:
        checkDefer(node, check);
        break;

      case ASTNodeType.Await:
        // Rendered as an @if: its resources are read where it is, and its parts may render in the first run
        for (let j = 0; j < node.resources.length; j++) {
          checkReads(node.resources[j], node.resourceSpans[j], check);
        }

        checkScope(node.children, check);
        if (node.loading) {
          checkScope(node.loading.children, check);
        }

        if (node.error) {
          checkErrorScope(node.error, check);
        }
        break;

      case ASTNodeType.Template:
        checkTemplate(node, check);
        break;

      case ASTNodeType.Render:
        checkRender(node, check);
        break;

      case ASTNodeType.Let:
        checkReads(node.value, node.span, check);
        break;

      case ASTNodeType.Extension:
        checkExtension(node, check);
        break;

      default:
        // Texts and imports read nothing
        break;
    }
  }
}

/**
 * Checks a node of an extension: the expressions it evaluates where it is, and each scope it opens, which declares the
 * variables the extension gives it, like the loop of a `@for` declares its item.
 *
 * @param node - The node.
 * @param check - The state of the check.
 */
function checkExtension(node: ExtensionNode, check: OrderCheck): void {
  const { expressions, scopes } = getNodeScopes(node, check.registry);
  for (let i = 0; i < expressions.length; i++) {
    checkReads(expressions[i].expression, expressions[i].span, check);
  }

  for (let i = 0; i < scopes.length; i++) {
    const { nodes, variables = [], expressions: scopeExpressions = [] } = scopes[i];
    const names: ScopeNames = new Map(variables.map(({ name }) => [name, { position: null, level: check.level }]));
    check.scopes.push(declareNames(nodes, names, check.level));
    for (let j = 0; j < scopeExpressions.length; j++) {
      checkReads(scopeExpressions[j].expression, scopeExpressions[j].span, check);
    }

    checkNodes(nodes, check);
    check.scopes.pop();
  }
}

/**
 * Checks the expressions of the triggers of a block evaluated where the block is: the one of `when`, and the options of
 * the observer of `visible`. The element ref a trigger watches is not checked: it is read once the template holding the
 * block is rendered.
 *
 * @param triggers - The triggers.
 * @param check - The state of the check.
 */
function checkTriggers(triggers: readonly HydrateTrigger[], check: OrderCheck): void {
  for (let i = 0; i < triggers.length; i++) {
    const trigger = triggers[i];
    switch (trigger.kind) {
      case 'when':
        checkReads(trigger.expressionNode, trigger.span, check);
        break;

      case 'visible':
        if (trigger.options) {
          checkReads(trigger.options.expressionNode, trigger.options.span, check);
        }
        break;

      default:
        // The other triggers read no expression of the template
        break;
    }
  }
}

/**
 * Checks a `@defer` block: its triggers, the ones following `prefetch` too (see {@link checkTriggers}), then its
 * content and each block following it, each one a scope of its own: the `@placeholder` rendered where the block is, the
 * content, the `@loading` and the `@error` as a part of the template rendered once the template holding the block is
 * (see {@link Level}), what they read outside of them being created by then.
 *
 * @param node - The defer block.
 * @param check - The state of the check.
 */
function checkDefer(node: DeferNode, check: OrderCheck): void {
  checkTriggers(node.triggers, check);
  checkTriggers(node.prefetch, check);
  const { level } = check;
  check.level = node;
  checkScope(node.children, check);
  check.level = level;
  if (node.placeholder) {
    checkScope(node.placeholder.children, check);
  }

  check.level = node;
  if (node.loading) {
    checkScope(node.loading.children, check);
  }

  if (node.error) {
    checkErrorScope(node.error, check);
  }

  check.level = level;
}

/**
 * Checks an element: its bindings and the ones of its directives, evaluated once it is created, and its children. Its
 * events are not checked, since their handlers run once the template is rendered.
 *
 * @param node - The element.
 * @param check - The state of the check.
 */
function checkElement(node: ElementNode, check: OrderCheck): void {
  checkBindings(node, check);

  // The content of an element a structural directive is applied to is a scope of its own
  if (isStructuralElement(node)) {
    checkScope(node.children, check);
  } else {
    checkNodes(node.children, check);
  }
}

/**
 * Checks the attributes, the class, style and part bindings and the conditional bindings declared on an element, in a
 * directive or in a branch of a conditional binding, with the directives the branch applies.
 *
 * @param bindings - The bindings.
 * @param check - The state of the check.
 */
function checkBindings(bindings: Pick<ConditionalBindingBranchNode, 'attributes' | 'conditionalBindings'> & Partial<Pick<ConditionalBindingBranchNode, 'classBindings' | 'styleBindings' | 'partBindings' | 'directives' | 'structuralDirectives'>>, check: OrderCheck): void {
  checkAttributes(bindings.attributes, check);

  const { classBindings, styleBindings, partBindings, directives, structuralDirectives } = bindings;
  if (classBindings?.length) {
    for (let i = 0; i < classBindings.length; i++) {
      const { value, span } = classBindings[i];
      checkReads(value.expression, span, check);
    }
  }

  if (partBindings?.length) {
    for (let i = 0; i < partBindings.length; i++) {
      const { value, span } = partBindings[i];
      checkReads(value.expression, span, check);
    }
  }

  if (styleBindings?.length) {
    for (let i = 0; i < styleBindings.length; i++) {
      const { value, span } = styleBindings[i];
      checkReads(value.expression, span, check);
    }
  }

  for (let i = 0; i < bindings.conditionalBindings.length; i++) {
    checkConditionalBinding(bindings.conditionalBindings[i], check);
  }

  if (directives?.length) {
    for (let i = 0; i < directives.length; i++) {
      checkBindings(directives[i], check);
    }
  }

  if (structuralDirectives?.length) {
    for (let i = 0; i < structuralDirectives.length; i++) {
      checkAttributes(structuralDirectives[i].attributes, check);
    }
  }
}

/**
 * Checks the values of a list of attributes.
 *
 * @param attributes - The attributes.
 * @param check - The state of the check.
 */
function checkAttributes(attributes: readonly AttributeNode[], check: OrderCheck): void {
  for (let i = 0; i < attributes.length; i++) {
    const { value, span } = attributes[i];
    if (typeof value === 'object') {
      checkReads(value.expression, span, check);
    }
  }
}

/**
 * Checks a conditional binding: the expression or the conditions selecting its branches, and their bindings.
 *
 * @param node - The conditional binding.
 * @param check - The state of the check.
 */
function checkConditionalBinding(node: ConditionalBindingNode, check: OrderCheck): void {
  if (node.type === ASTNodeType.SwitchBinding) {
    checkReads(node.expression, node.span, check);
    for (let i = 0; i < node.branches.length; i++) {
      const branch = node.branches[i];
      checkCaseValues(branch.condition, branch.conditionSpans, check);
      checkBindings(branch, check);
    }
  } else {
    for (let i = 0; i < node.branches.length; i++) {
      const branch = node.branches[i];
      if (branch.condition) {
        checkReads(branch.condition, branch.span, check);
      }

      checkBindings(branch, check);
    }
  }
}

/**
 * Checks a branch of an `@if` chain, and the branches following it: the condition in the current scope, the content in
 * a scope of its own.
 *
 * @param node - The `@if`, `@else if` or `@else` branch.
 * @param check - The state of the check.
 */
/**
 * Checks the values a `@case` matches, evaluated with the expression of its `@switch`, before the content of any case
 * is rendered.
 *
 * @param values - The values of the `@case`, `null` for the `@default`.
 * @param spans - The span of each value in the template.
 * @param check - The state of the check.
 */
function checkCaseValues(values: readonly string[] | null, spans: readonly Span[], check: OrderCheck): void {
  if (values) {
    for (let i = 0; i < values.length; i++) {
      checkReads(validateExpression(values[i], spans[i].start).node, spans[i], check);
    }
  }
}

function checkIf(node: IfNode | ElseIfNode | ElseNode, check: OrderCheck): void {
  if (node.type !== ASTNodeType.Else) {
    checkReads(node.conditionNode, node.span, check);
  }

  checkScope(node.children, check);
  if (node.type !== ASTNodeType.Else && node.alternate) {
    checkIf(node.alternate, check);
  }
}

/**
 * Checks a `@for`: the iterable in the current scope, the track expression and the content in the scope of the loop,
 * which declares its item and its implicit variables.
 *
 * @param node - The `@for`.
 * @param check - The state of the check.
 */
function checkFor(node: ForNode, check: OrderCheck): void {
  checkReads(node.iterableExpression, node.span, check);

  // The variables of the loop exist as soon as its body is created, before the element refs of the body
  const names: ScopeNames = new Map(getForVariables(node).map(name => [name, { position: null, level: check.level }]));
  check.scopes.push(declareNames(node.children, names, check.level));

  const reads = collectReads(node.trackExpression);
  for (let i = 0; i < reads.length; i++) {
    const read = reads[i];
    const declaration = resolve(read.text, check);
    if (typeof declaration?.position === 'number') {
      const name = declaration.let ? `the @let "${read.text}"` : `the element ref "${read.text}"`;
      report(check, `The track expression of a @for cannot read ${name}: it only reads the item of the @for and its implicit variables`, getTemplateSpan(read) ?? node.span);
    }
  }

  checkNodes(node.children, check);
  check.scopes.pop();

  // The content of the @empty is a scope of its own, in the enclosing one: it reads none of the variables of the loop
  if (node.empty) {
    checkScope(node.empty.children, check);
  }
}

/**
 * Checks a block receiving an error, a `@catch` or an `@error`, a scope of its own: the error exists as soon as its
 * content is created, before the element refs of the content.
 *
 * @param node - The block.
 * @param check - The state of the check.
 */
function checkErrorScope({ name, children }: Pick<CatchNode, 'name' | 'children'>, check: OrderCheck): void {
  const names: ScopeNames = new Map();
  if (name) {
    names.set(name, { position: null, level: check.level });
  }

  check.scopes.push(declareNames(children, names, check.level));
  checkNodes(children, check);
  check.scopes.pop();
}

/**
 * Checks the reads of an expression evaluated as soon as its part of the template is rendered: an element ref
 * declared in the part of the template being checked must be declared by an element coming before, and a `@let` must
 * end before, while one declared outside of the content of the template being checked is a free read of the template
 * (see {@link OrderCheck.freeReads}).
 *
 * @param expression - The expression.
 * @param span - The span of the part declaring the expression, for the reads of an expression without positions.
 * @param check - The state of the check.
 */
function checkReads(expression: Expression, span: Span, check: OrderCheck): void {
  const reads = collectReads(expression);
  for (let i = 0; i < reads.length; i++) {
    const read = reads[i];
    const readSpan = getTemplateSpan(read) ?? span;
    const declaration = resolve(read.text, check);
    if (typeof declaration?.position !== 'number') {
      continue;
    }

    if (declaration.level !== check.level) {
      addFreeRead(check, check.level, declaration, read.text);
    } else if (readSpan.start < declaration.position) {
      const message = declaration.let
        ? `"${read.text}" is read before its @let: only an event handler or the content of a @defer can read a @let declared after it`
        : `"${read.text}" is read before the element it names is created: only an event handler or the content of a @defer can read an element ref declared after it`;
      report(check, message, readSpan);
    }
  }
}

/**
 * Resolves a name against the scopes enclosing the part being checked, the innermost first.
 *
 * @param name - The name.
 * @param check - The state of the check.
 * @returns The closest declaration of the name, `undefined` for a name the template doesn't declare (a member, a global).
 */
function resolve(name: string, check: OrderCheck): Declaration | undefined {
  for (let i = check.scopes.length - 1; i >= 0; i--) {
    const scope = check.scopes[i];
    if (scope.has(name)) {
      return scope.get(name);
    }
  }

  return undefined;
}

/**
 * Records an error of the template.
 *
 * @param check - The state of the check.
 * @param message - The description of the error.
 * @param span - The span of the template the error points to.
 */
function report(check: OrderCheck, message: string, span: Span): void {
  check.errors ??= new Array<Error>();
  check.errors.push(new Error(message, { cause: span }));
}
