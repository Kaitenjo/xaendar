import { toPascalCase } from '@xaendar/common';

/**
 * Derives the name of the class of a component from its name, which is its selector: the name in PascalCase,
 * without the characters a custom element name accepts but a TypeScript identifier does not (such as a trailing `-`
 * or an emoji), followed by `Component`. A name giving `WebComponent` (`web-`), the decorator the module of the
 * component imports, which the class would hide, is followed by `Component` once more.
 *
 * @example
 * toComponentClassName('user-card') // → 'UserCardComponent'
 * toComponentClassName('my.el-x')   // → 'MyElXComponent'
 * toComponentClassName('web-')      // → 'WebComponentComponent'
 *
 * @param name - The name of the component, a valid custom element name.
 * @returns The name of the class.
 */
export function toComponentClassName(name: string): string {
  const className = `${toPascalCase(name).replace(/[^\p{ID_Continue}$‌‍]/gu, '')}Component`;
  return className === 'WebComponent' ? `${className}Component` : className;
}
