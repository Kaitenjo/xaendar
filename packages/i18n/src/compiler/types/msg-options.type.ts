/**
 * The options a module gives `msg` as an object literal, read from its code (see `readMsgOptions`).
 */
export type MsgOptionsRead = {
  /**
   * The id of the message in the catalogs.
   */
  readonly id?: string;
  /**
   * The meaning of the message, which enters its id.
   */
  readonly meaning?: string;
  /**
   * The description of the message for the translators.
   */
  readonly description?: string;
};
