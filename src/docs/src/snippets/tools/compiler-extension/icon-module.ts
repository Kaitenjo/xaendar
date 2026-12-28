import type { ExtensionModuleCheckFunction } from '@xaendar/compiler/extension';

type Node = Parameters<Parameters<ExtensionModuleCheckFunction>[1]['typescript']['forEachChild']>[0];

/**
 * Warns about an icon a module adds twice with `addIcon(name, svg)`: the second one replaces the first. Only what the syntax
 * tells is checked, a computed name never: a check without types must not report a mistake that may not be one.
 */
export const checkIconsModule: ExtensionModuleCheckFunction = (_module, { sourceFile, typescript, report }) => {
  const added = new Set<string>();
  const visit = (node: Node): void => {
    if (typescript.isCallExpression(node) && node.expression.getText(sourceFile) === 'addIcon') {
      const [name] = node.arguments;
      if (name && typescript.isStringLiteral(name)) {
        if (added.has(name.text)) {
          report({ message: `The icon "${name.text}" is added twice: this one replaces the first`, severity: 'warning', span: { start: name.getStart(sourceFile), end: name.end } });
        }

        added.add(name.text);
      }
    }

    typescript.forEachChild(node, visit);
  };

  visit(sourceFile);
};
