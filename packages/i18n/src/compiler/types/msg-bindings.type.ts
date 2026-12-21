/**
 * The names a module gives `msg` of `@xaendar/i18n` (see `findMsgBindings`).
 */
export type MsgBindings = {
  /**
   * The names `msg` is imported under: `msg`, or `t` for `import { msg as t }`.
   */
  readonly tags: ReadonlySet<string>;
  /**
   * The names the whole package is imported under, `i18n` for `import * as i18n`, whose `msg` is `i18n.msg`.
   */
  readonly namespaces: ReadonlySet<string>;
};
