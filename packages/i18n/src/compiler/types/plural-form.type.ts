import type { StringLiteral, TemplateLiteral } from 'typescript';

/**
 * A form of a `msgPlural`, as its code writes it.
 */
export type PluralForm = {
  /**
   * What selects it in the message: a category, or `=0` for an exact number.
   */
  readonly label: string;
  /**
   * Its text.
   */
  readonly text: StringLiteral | TemplateLiteral;
};
