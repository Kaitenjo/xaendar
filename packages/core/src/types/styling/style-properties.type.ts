import type { StylingOpinions } from './styling-opinions.type';

/**
 * What writes the properties of the `style` of an element, whose values have a priority and whose shorthands write other
 * properties, which no class nor part does.
 */
export type StyleProperties = {
  /**
   * Writes a property, or removes it when the value is no string.
   */
  readonly write: (element: Element, key: string, value: string | boolean | undefined) => void,
  /**
   * Writes again the properties sharing a longhand with the ones changed, given the opinions of the sources from the
   * weakest and what gives the value of a property by all of them, so that the style is the one of a new element.
   */
  readonly settle: (element: Element, changed: readonly string[], lists: ReadonlyArray<StylingOpinions | null>, resolve: (key: string) => string | boolean | undefined) => void,
  /**
   * Tells whether a property shares a longhand with another one of a list of opinions.
   */
  readonly overlaps: (key: string, opinions: StylingOpinions | null) => boolean
};
