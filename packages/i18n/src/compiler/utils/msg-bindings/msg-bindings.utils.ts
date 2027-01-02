import type { ExtensionTypescript } from '@xaendar/compiler/extension';
import type { SourceFile } from 'typescript';
import { I18N_PACKAGE_NAME } from '../../constants/i18n-package-name.constant';
import type { MsgBindings } from '../../types/msg-bindings.type';
import type { MsgFunction } from '../../types/msg-function.type';
import { isMsgFunction } from '../msg-function/msg-function.utils';

/**
 * Finds the names a module gives `msg` and `msgPlural` of `@xaendar/i18n`: the ones it imports it under (`import { msg }`,
 * `import { msg as t }`) and the ones it imports the whole package under (`import * as i18n`, written `i18n.msg`). Only the
 * imports of the module at its top level are read: a type-only import gives no value, and `msg` re-exported from the
 * package by another module is not found.
 *
 * @param source - The module.
 * @param typescript - TypeScript, given by the tool.
 * @returns The names.
 */
export function findMsgBindings(source: SourceFile, typescript: ExtensionTypescript): MsgBindings {
  const functions = new Map<string, MsgFunction>();
  const namespaces = new Set<string>();
  for (let i = 0; i < source.statements.length; i++) {
    const statement = source.statements[i];
    if (!typescript.isImportDeclaration(statement) || !typescript.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== I18N_PACKAGE_NAME || statement.importClause?.isTypeOnly) {
      continue;
    }

    const bindings = statement.importClause?.namedBindings;
    if (bindings && typescript.isNamespaceImport(bindings)) {
      namespaces.add(bindings.name.text);
    } else if (bindings) {
      for (let j = 0; j < bindings.elements.length; j++) {
        const { name, propertyName, isTypeOnly } = bindings.elements[j];
        const imported = (propertyName ?? name).text;
        if (!isTypeOnly && isMsgFunction(imported)) {
          functions.set(name.text, imported);
        }
      }
    }
  }

  return { functions, namespaces };
}
