import { ASTNodeType, collectReads, getTemplateSpan, walkTemplate, type ASTNode, type ExtensionDiagnostic, type ExtensionRegistry } from '@xaendar/compiler/extension';
import type { PropertyAccessExpression } from 'typescript';
import { I18N_PACKAGE_NAME } from '../../constants/i18n-package-name.constant';
import type { MsgBindings } from '../../types/msg-bindings.type';
import type { MsgFunction } from '../../types/msg-function.type';
import { isMsgFunction } from '../msg-function/msg-function.utils';

/**
 * What is wrong with each function in a template, and what to write.
 */
const MESSAGES: Readonly<Record<MsgFunction, string>> = {
  msg: 'msg marks a message of the code, and the ones a template writes are neither extracted nor translated. Write it in a getter or a method of the component and read that in the template, or mark the text with i18n',
  msgPlural: 'msgPlural marks a plural of the code, and the ones a template writes are neither extracted nor translated. Write a @plural block, or write it in a getter or a method of the component and read that in the template'
};

/**
 * Finds the `msg` and the `msgPlural` of `@xaendar/i18n` the expressions of a template read, imported by name, under another one or with the
 * whole package. The formatters of the package are for the templates, these are for the code: the extraction and the build
 * read the ones of the modules, so one written in a template would stay in the source language, and nothing would tell.
 *
 * @param ast - The top-level nodes of the template, as the parser gives them.
 * @param registry - The extensions the template was parsed with.
 * @returns An error for each one, on what reads it.
 */
export function findTemplateMsg(ast: readonly ASTNode[], registry?: ExtensionRegistry): ExtensionDiagnostic[] {
  const { functions, namespaces } = findImportedMsg(ast);
  const problems = new Array<ExtensionDiagnostic>();
  // Nearly every template
  if (!functions.size && !namespaces.size) {
    return problems;
  }

  walkTemplate(ast, [], {
    expression: (expression, variables) => {
      const reads = collectReads(expression);
      for (let i = 0; i < reads.length; i++) {
        const read = reads[i];
        const parent = read.parent as Partial<PropertyAccessExpression>;
        const member = namespaces.has(read.text) && parent.expression === read ? parent.name?.text : undefined;
        const name = isMsgFunction(member) ? member : functions.get(read.text);
        if (name && !variables.has(read.text)) {
          problems.push({
            span: getTemplateSpan(name === member ? read.parent : read)!,
            severity: 'error',
            message: MESSAGES[name]
          });
        }
      }
    }
  }, false, registry);
  return problems;
}

/**
 * Ensures the expressions of a template read no `msg` and no `msgPlural` (see {@link findTemplateMsg}), for who reads its messages.
 *
 * @param ast - The top-level nodes of the template, as the parser gives them.
 * @param registry - The extensions the template was parsed with.
 * @throws On the first one, with its span as `cause`.
 */
export function assertNoTemplateMsg(ast: readonly ASTNode[], registry?: ExtensionRegistry): void {
  const [problem] = findTemplateMsg(ast, registry);
  if (problem) {
    throw new Error(problem.message, { cause: problem.span });
  }
}

/**
 * Finds the names a template imports `msg` and `msgPlural` of `@xaendar/i18n` under, as `findMsgBindings` does for a module.
 *
 * @param ast - The top-level nodes of the template, the only ones an `@import` is among.
 * @returns The names.
 */
function findImportedMsg(ast: readonly ASTNode[]): MsgBindings {
  const functions = new Map<string, MsgFunction>();
  const namespaces = new Set<string>();
  for (let i = 0; i < ast.length; i++) {
    const node = ast[i];
    if (node.type !== ASTNodeType.Import || node.path !== I18N_PACKAGE_NAME) {
      continue;
    }

    for (let j = 0; j < node.specifiers.length; j++) {
      const { imported, local } = node.specifiers[j];
      if (isMsgFunction(imported)) {
        functions.set(local, imported);
      } else if (imported === '*') {
        namespaces.add(local);
      }
    }
  }

  return { functions, namespaces };
}
