import type { MsgFunction } from './msg-function.type';

/**
 * The names a module gives the functions of `@xaendar/i18n` marking its messages (see `findMsgBindings`).
 */
export type MsgBindings = {
  /**
   * The function each name imports: `msg`, or `t` for `import { msg as t }`.
   */
  readonly functions: ReadonlyMap<string, MsgFunction>;
  /**
   * The names the whole package is imported under, `i18n` for `import * as i18n`, whose `msg` is `i18n.msg`.
   */
  readonly namespaces: ReadonlySet<string>;
};
