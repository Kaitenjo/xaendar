import type { types as BabelTypes, NodePath, PluginAPI, PluginObject } from '@babel/core';
import type { DecoratorForm } from '../../types/decorator-form.type';

/**
 * The package declaring the decorators and the exports of their forms.
 */
const CORE_MODULE = '@xaendar/core';

/**
 * The forms of `Query`, each one exported by itself: `Query.required` is `_QueryRequired`, and `Query(…)` is `_Query`.
 */
const QUERY_FORMS = ['required', 'all', 'ref', 'refRequired', 'refAll', 'content', 'contentRequired', 'contentAll', 'contentTemplate', 'contentTemplateRequired', 'contentTemplateAll'];

/**
 * The names of the attributes holding URLs, on some element at least, which `@HostAttribute` checks: the ones
 * `holdsUrls` and `isResourceUrlAttribute` of `@xaendar/internals` tell, as a spec verifies, which this module does not
 * import, being loaded by a configuration of Vitest that resolves no package (see `createBabelPlugin`).
 */
const URL_ATTRIBUTE = /^(?:action|background|cite|code|codebase|data|dynsrc|formaction|href|icon|imagesrcset|itemtype|longdesc|lowsrc|manifest|ping|poster|src|srcset|xlink:href)$/i;

/**
 * The names given to `@HostAttribute` binding the string or a key of `class`, `style` or `part`.
 */
const STYLING_NAME = /^(?:class|part|style)(?:\.|$)/;

/**
 * The names given to `@HostListener` of an event of the host element, without a target nor a key.
 */
const PLAIN_EVENT = /^[^.:]+$/;

/**
 * The decorators `@xaendar/core` exports by parts too, with what tells the part a use of them needs: `undefined` for a
 * use only the whole decorator stands for, as passing it to a function.
 */
const DECORATORS: ReadonlyMap<string, (reference: NodePath) => DecoratorForm | undefined> = new Map([
  ['Query', findQueryForm],
  ['HostAttribute', findHostAttributeForm],
  ['HostListener', findHostListenerForm]
]);

/**
 * The Babel plugin writing, in place of a decorator of `@xaendar/core`, the export holding only what the use of it needs
 * (`_QueryRef('field')` for `Query.ref('field')`, `_HostAttribute('role')` for `HostAttribute('role')`): a decorator with
 * several forms is one function holding them all, from which a bundler drops none, so an application using one of them
 * would bundle the others.
 *
 * It follows the imports of the module, whatever name they give the decorator. A decorator reached any other way, or used
 * in a way it does not know, stays the whole one: only the bundle is bigger.
 *
 * @param api - The API of Babel.
 * @returns The plugin.
 */
export function linkDecoratorForms({ types }: PluginAPI): PluginObject {
  return {
    name: 'xaendar-decorator-forms',
    visitor: {
      // The whole module at once, before the plugin of the decorators moves them out of their class
      Program(program) {
        for (const statement of program.get('body')) {
          if (statement.isImportDeclaration() && statement.node.source.value === CORE_MODULE) {
            linkImported(statement, types);
          }
        }
      }
    }
  };
}

/**
 * Writes the exports of the forms in place of the decorators an import of `@xaendar/core` gives, adding them to it.
 *
 * @param declaration - The import.
 * @param types - The builders of the nodes of Babel.
 */
function linkImported(declaration: NodePath<BabelTypes.ImportDeclaration>, types: PluginAPI['types']): void {
  const { scope } = declaration;
  const locals = new Map<string, string>();
  // The list as it is written: the exports added to it are no decorators
  for (const specifier of declaration.node.specifiers.slice()) {
    const findForm = specifier.type === 'ImportSpecifier' && specifier.imported.type === 'Identifier' ? DECORATORS.get(specifier.imported.name) : undefined;
    if (!findForm) {
      continue;
    }

    for (const reference of scope.getBinding(specifier.local.name)!.referencePaths) {
      const form = findForm(reference);
      if (!form) {
        continue;
      }

      let local = locals.get(form.name);
      if (local === undefined) {
        local = scope.generateUid(form.name);
        locals.set(form.name, local);
        const [added] = declaration.pushContainer('specifiers', types.importSpecifier(types.identifier(local), types.identifier(form.name)));
        scope.registerBinding('module', added);
      }

      form.path.replaceWith(types.identifier(local));
    }
  }
}

/**
 * Tells the form of `Query` a reference to it uses: the one it is called with, or the one read from it.
 *
 * @param reference - The reference.
 * @returns The form, `undefined` when it uses `Query` in any other way.
 */
function findQueryForm(reference: NodePath): DecoratorForm | undefined {
  const { node, parent, parentPath } = reference;
  if (parent.type === 'CallExpression' && parent.callee === node) {
    return { name: '_Query', path: reference };
  }

  if (parent.type !== 'MemberExpression' || parent.object !== node || parent.computed || parent.property.type !== 'Identifier') {
    return undefined;
  }

  const { name } = parent.property;
  return QUERY_FORMS.includes(name) ? { name: `_Query${name[0].toUpperCase()}${name.slice(1)}`, path: parentPath! } : undefined;
}

/**
 * Tells the form of `HostAttribute` a reference to it uses, by the name it is given.
 *
 * @param reference - The reference.
 * @returns The form, `undefined` when it uses `HostAttribute` in any other way, or with a name that is no literal.
 */
function findHostAttributeForm(reference: NodePath): DecoratorForm | undefined {
  const { node, parent } = reference;
  const argument = parent.type === 'CallExpression' && parent.callee === node ? parent.arguments[0] : undefined;
  if (argument?.type !== 'StringLiteral') {
    return undefined;
  }

  const { value } = argument;
  if (STYLING_NAME.test(value)) {
    // The string of `style` needs the parser of its declarations
    return { name: value === 'style' ? '_HostStyle' : '_HostStyling', path: reference };
  }

  return { name: URL_ATTRIBUTE.test(value) ? '_HostUrlAttribute' : '_HostAttribute', path: reference };
}

/**
 * Tells the form of `HostListener` a reference to it uses, by the name it is given: an event of the host element with
 * neither a target (`window:resize`) nor a key (`keydown.enter`) needs only the listener.
 *
 * @param reference - The reference.
 * @returns The form, `undefined` when it uses `HostListener` in any other way, or with any other name.
 */
function findHostListenerForm(reference: NodePath): DecoratorForm | undefined {
  const { node, parent } = reference;
  const argument = parent.type === 'CallExpression' && parent.callee === node ? parent.arguments[0] : undefined;
  return argument?.type === 'StringLiteral' && PLAIN_EVENT.test(argument.value) ? { name: '_HostListener', path: reference } : undefined;
}
