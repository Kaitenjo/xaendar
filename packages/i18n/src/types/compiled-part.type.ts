import type { CompiledMessage } from './compiled-message.type';

/**
 * A part of a {@link CompiledMessage}, told apart by its shape:
 *
 * - a string is a text;
 * - `["name"]`, a string alone in an array, is the interpolation the placeholder `{name}` stands for;
 * - `[1, message]`, a number first, is the element `<1>…</1>` with what it holds, `[1]` one that holds nothing;
 * - `["count", 0, branches]`, three items, is a plural on `count`, and `["gender", 1, branches]` a select on `gender`:
 *   the message of each branch by its label (`=0`, `one`, `other`, the key of a select).
 */
export type CompiledPart =
  | string
  | readonly [name: string]
  | readonly [element: number, content?: CompiledMessage]
  | readonly [selector: string, kind: 0 | 1, branches: Readonly<Record<string, CompiledMessage>>];
