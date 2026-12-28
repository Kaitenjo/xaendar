import type { ExtensionTypescript } from '@xaendar/compiler/extension';
import type { ArrowFunction, BindingName, ConstructorDeclaration, FunctionDeclaration, FunctionExpression, GetAccessorDeclaration, MethodDeclaration, Node, SetAccessorDeclaration, Statement, VariableDeclarationList } from 'typescript';

/**
 * A node that has parameters and a body of its own.
 */
type FunctionWithBody = FunctionDeclaration | FunctionExpression | ArrowFunction | MethodDeclaration | ConstructorDeclaration | GetAccessorDeclaration | SetAccessorDeclaration;

/**
 * Finds the names a node declares for what it holds, so that a `msg` it declares is known not to be the import:
 * - a function: its parameters, its own name when it is an expression, and the `var` declarations of its body, wherever
 *   they are written in it, but the ones of the functions inside;
 * - a block, a module block or a `switch`: the `let`, `const`, `class`, `function` and `enum` declarations of its statements;
 * - a `for` statement: the `let` and `const` of its initializer; a `catch` clause: its variable; a class expression: its name.
 *
 * It is the cheap read of the scope of a name, not TypeScript's: a name used before the `let` declaring it in the same
 * block counts as declared there, and `eval` and `with` are not read.
 *
 * @param node - A node of the module.
 * @param typescript - TypeScript, given by the tool.
 * @returns The names it declares, `undefined` when it opens no scope.
 */
export function getDeclaredNames(node: Node, typescript: ExtensionTypescript): ReadonlySet<string> | undefined {
  const names = new Set<string>();
  if (isFunctionWithBody(node, typescript)) {
    for (let i = 0; i < node.parameters.length; i++) {
      addBindingNames(node.parameters[i].name, names, typescript);
    }

    if (typescript.isFunctionExpression(node) && node.name) {
      names.add(node.name.text);
    }

    if (node.body) {
      addVarNames(node.body, names, typescript);
    }
  } else if (typescript.isBlock(node) || typescript.isModuleBlock(node)) {
    addStatementNames(node.statements, names, typescript);
  } else if (typescript.isCaseBlock(node)) {
    for (let i = 0; i < node.clauses.length; i++) {
      addStatementNames(node.clauses[i].statements, names, typescript);
    }
  } else if (typescript.isForStatement(node) || typescript.isForInStatement(node) || typescript.isForOfStatement(node)) {
    const { initializer } = node;
    if (initializer && typescript.isVariableDeclarationList(initializer)) {
      addListNames(initializer, names, typescript, false);
    }
  } else if (typescript.isCatchClause(node)) {
    if (node.variableDeclaration) {
      addBindingNames(node.variableDeclaration.name, names, typescript);
    }
  } else if (typescript.isClassExpression(node)) {
    if (node.name) {
      names.add(node.name.text);
    }
  } else {
    return undefined;
  }

  return names;
}

/**
 * Adds the names the declarations of some statements bring to the block holding them.
 *
 * @param statements - The statements of a block.
 * @param names - The names found so far.
 * @param typescript - TypeScript.
 */
function addStatementNames(statements: readonly Statement[], names: Set<string>, typescript: ExtensionTypescript): void {
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    if (typescript.isVariableStatement(statement)) {
      addListNames(statement.declarationList, names, typescript, false);
    } else if ((typescript.isFunctionDeclaration(statement) || typescript.isClassDeclaration(statement) || typescript.isEnumDeclaration(statement)) && statement.name) {
      names.add(statement.name.text);
    }
  }
}

/**
 * Adds the names a list of variables declares.
 *
 * @param list - The list.
 * @param names - The names found so far.
 * @param typescript - TypeScript.
 * @param vars - Whether to add the names of a `var` list (`true`), or the ones of a `let` or `const` list (`false`).
 */
function addListNames(list: VariableDeclarationList, names: Set<string>, typescript: ExtensionTypescript, vars: boolean): void {
  const isVar = (list.flags & typescript.NodeFlags.BlockScoped) === 0;
  if (isVar === vars) {
    for (let i = 0; i < list.declarations.length; i++) {
      addBindingNames(list.declarations[i].name, names, typescript);
    }
  }
}

/**
 * Adds the names a binding (an identifier or a destructuring pattern) declares.
 *
 * @param binding - The binding.
 * @param names - The names found so far.
 * @param typescript - TypeScript.
 */
function addBindingNames(binding: BindingName, names: Set<string>, typescript: ExtensionTypescript): void {
  if (typescript.isIdentifier(binding)) {
    names.add(binding.text);
    return;
  }

  for (let i = 0; i < binding.elements.length; i++) {
    const element = binding.elements[i];
    if (typescript.isBindingElement(element)) {
      addBindingNames(element.name, names, typescript);
    }
  }
}

/**
 * Adds the names the `var` declarations of a function body declare, wherever they are written in it but in the functions
 * inside.
 *
 * @param node - The body, or a node in it.
 * @param names - The names found so far.
 * @param typescript - TypeScript.
 */
function addVarNames(node: Node, names: Set<string>, typescript: ExtensionTypescript): void {
  if (typescript.isVariableDeclarationList(node)) {
    addListNames(node, names, typescript, true);
  }

  if (!isFunctionWithBody(node, typescript) && !typescript.isClassLike(node)) {
    typescript.forEachChild(node, child => addVarNames(child, names, typescript));
  }
}

/**
 * Tells whether a node is a function with a scope of its own: a declaration, an expression, an arrow, a method, a
 * constructor or an accessor.
 *
 * @param node - The node.
 * @param typescript - TypeScript.
 * @returns `true` for such a function.
 */
function isFunctionWithBody(node: Node, typescript: ExtensionTypescript): node is FunctionWithBody {
  return typescript.isFunctionDeclaration(node) || typescript.isFunctionExpression(node) || typescript.isArrowFunction(node) || typescript.isMethodDeclaration(node)
    || typescript.isConstructorDeclaration(node) || typescript.isGetAccessorDeclaration(node) || typescript.isSetAccessorDeclaration(node);
}
