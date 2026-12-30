import type { ComponentMetadata } from '@xaendar/compiler';
import type MagicString from 'magic-string';
import { forEachChild, isCallExpression, isIdentifier, isObjectLiteralExpression, isStringLiteral, type Node, type ObjectLiteralExpression, type SourceFile } from 'typescript';

/**
 * Takes the `templateUrl` and the `styleUrl` of the components of a file out of its code: the modules of the template and
 * of the stylesheets are imported by then, and nothing reads the options while the page runs. A build would publish the
 * paths of the sources, some eighty bytes for each component.
 *
 * The calls are found by the name each `@WebComponent` is written with in the source (`WebComponent`, the one of an
 * `import … as`, `core.WebComponent`), which Babel keeps. The options removed are literals, as the compiler requires.
 *
 * @param magicString - The `MagicString` wrapping the code of the file, transpiled by Babel.
 * @param jsSourceFile - The code of the file, which `magicString` wraps.
 * @param metadatas - The metadata of the components of the file.
 */
export function removeTemplateOptions(magicString: MagicString, jsSourceFile: SourceFile, metadatas: Iterable<ComponentMetadata>): void {
  const names = new Set<string>();
  for (const { typescriptNodes: { decorator } } of metadatas) {
    names.add(decorator.expression.expression.getText());
  }

  const visit = (node: Node): void => {
    if (isCallExpression(node) && names.has(node.expression.getText(jsSourceFile))) {
      const options = node.arguments[0];
      if (options && isObjectLiteralExpression(options)) {
        removePaths(magicString, options);
      }

      return;
    }

    forEachChild(node, visit);
  };
  visit(jsSourceFile);
}

/**
 * Removes the `templateUrl` and the `styleUrl` of an object literal, each with the comma after it.
 *
 * @param magicString - The `MagicString` wrapping the code holding the object literal.
 * @param options - The object literal.
 */
function removePaths(magicString: MagicString, { properties }: ObjectLiteralExpression): void {
  for (let i = 0; i < properties.length; i++) {
    const { name, pos } = properties[i];
    if (name && (isIdentifier(name) || isStringLiteral(name)) && (name.text === 'templateUrl' || name.text === 'styleUrl')) {
      magicString.remove(pos, i + 1 < properties.length ? properties[i + 1].pos : properties.end);
    }
  }
}
