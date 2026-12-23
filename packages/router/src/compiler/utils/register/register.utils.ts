import { ROUTER_MODULE } from '../../constants/router-module.constant';
import type { Node, SourceFile, Typescript } from '../../types/typescript.type';

/**
 * Where a module registers its table: the name of the interface completed, and the type of its `routes`.
 */
type Registration = {
  /**
   * The name of the interface (`Register`), whose symbol holds every declaration completing it.
   */
  readonly name: Node;
  /**
   * The name of the constant the module registers (`typeof routes`), `undefined` for another type.
   */
  readonly constant: string | undefined;
};

/**
 * What each file registers, kept until its text changes: the program of an editor changes at each key typed, its files do not.
 */
const REGISTRATIONS = new WeakMap<SourceFile, Registration | undefined>();

/**
 * Finds the table of routes a file registers for the types of the router:
 * `declare module '@xaendar/router' { interface Register { readonly routes: typeof routes } }`.
 *
 * @param file - The file.
 * @param typescript - TypeScript.
 * @returns Where it does, `undefined` when it registers none.
 */
export function findRegistration(file: SourceFile, typescript: Typescript): Registration | undefined {
  if (!REGISTRATIONS.has(file)) {
    REGISTRATIONS.set(file, readRegistration(file, typescript));
  }

  return REGISTRATIONS.get(file);
}

/**
 * Reads the statements of a file (see {@link findRegistration}).
 *
 * @param file - The file.
 * @param typescript - TypeScript.
 * @returns Where it registers a table, `undefined` when it does not.
 */
function readRegistration(file: SourceFile, typescript: Typescript): Registration | undefined {
  for (const statement of file.statements) {
    if (!typescript.isModuleDeclaration(statement) || !typescript.isStringLiteral(statement.name) || statement.name.text !== ROUTER_MODULE || !statement.body || !typescript.isModuleBlock(statement.body)) {
      continue;
    }

    for (const declaration of statement.body.statements) {
      if (!typescript.isInterfaceDeclaration(declaration) || declaration.name.text !== 'Register') {
        continue;
      }

      const routes = declaration.members.find(member => typescript.isPropertySignature(member) && typescript.isIdentifier(member.name) && member.name.text === 'routes');
      if (routes && typescript.isPropertySignature(routes)) {
        const { type } = routes;
        return { name: declaration.name, constant: type && typescript.isTypeQueryNode(type) && typescript.isIdentifier(type.exprName) ? type.exprName.text : undefined };
      }
    }
  }

  return undefined;
}
