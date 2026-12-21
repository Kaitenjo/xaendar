import type { MessageChoice } from './message-choice.type';

/**
 * A part of a message in the format of the catalogs, as `parseMessage` reads it.
 */
export type MessageNode =
  | {
    /**
     * Discriminant identifying the part as text.
     */
    readonly kind: 'text';
    /**
     * The text, its escapes (`\\`, `\{`, `\}`, `\<`) read.
     */
    readonly value: string;
    /**
     * The column the text starts at in the message, from 1.
     */
    readonly column: number;
  }
  | {
    /**
     * Discriminant identifying the part as the placeholder of an interpolation, `{name}`.
     */
    readonly kind: 'argument';
    /**
     * The name between the braces.
     */
    readonly name: string;
    /**
     * The column of its `{` in the message, from 1.
     */
    readonly column: number;
  }
  | {
    /**
     * Discriminant identifying the part as the placeholder of an element, `<N>…</N>` or `<N/>`.
     */
    readonly kind: 'element';
    /**
     * The name in the tag, the number of the element in the message.
     */
    readonly name: string;
    /**
     * Whether it is written `<N/>`, which holds nothing.
     */
    readonly empty: boolean;
    /**
     * What `<N>…</N>` holds, none for `<N/>`.
     */
    readonly children: readonly MessageNode[];
    /**
     * The column of its `<` in the message, from 1.
     */
    readonly column: number;
  }
  | MessageChoice;
