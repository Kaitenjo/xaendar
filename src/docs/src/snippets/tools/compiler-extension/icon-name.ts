import type { ExtensionDirectiveCheckFunction, ExtensionDirectiveCompleteFunction, ExtensionDirectiveHoverFunction } from '@xaendar/compiler/extension';

/**
 * The icons of the package, each one with the icon to write instead once it is deprecated.
 */
const ICONS = new Map<string, string | undefined>([['cart', undefined], ['search', undefined], ['trash', undefined], ['bin', 'trash']]);

/**
 * The icons to write.
 */
const CURRENT = [...ICONS].filter(([, replacement]) => !replacement).map(([name]) => name);

/**
 * Checks the `name` of `@@icon`. TypeScript already refuses a name that is no `IconName`: the extension writes that error as a
 * sentence, and warns about a deprecated name, which no type can say.
 */
export const checkIconName: ExtensionDirectiveCheckFunction = ({ name }, { getValueNode, project, report }) => {
  // The value where the program holds it, so an expression is read as a static value: by its type
  const value = name === 'name' ? getValueNode() : undefined;
  if (!value) {
    return;
  }

  const type = project.checker.getTypeAtLocation(value);
  for (const member of type.isUnion() ? type.types : [type]) {
    if (!member.isStringLiteral()) {
      continue;
    }

    const replacement = ICONS.get(member.value);
    if (!ICONS.has(member.value)) {
      report({ message: `No icon is named "${member.value}": the icons are ${CURRENT.join(', ')}`, severity: 'error', replacesTypeErrors: true });
    } else if (replacement) {
      report({ message: `The icon "${member.value}" is deprecated: write "${replacement}"`, severity: 'warning' });
    }
  }
};

/**
 * Proposes the icons while the name is written, between the quotes of a static value or of a string of an expression.
 */
export const completeIconName: ExtensionDirectiveCompleteFunction = ({ argument }) => argument === 'name' ? CURRENT.map(name => ({ name, detail: 'Icon of @acme/icons' })) : undefined;

/**
 * Shows the drawing of an icon on its name.
 */
export const hoverIconName: ExtensionDirectiveHoverFunction = ({ name, text, valueSpan }) => name === 'name' && valueSpan && text && ICONS.has(text)
  ? { contents: `![${text}](https://icons.acme.dev/${text}.svg)`, span: valueSpan }
  : undefined;
