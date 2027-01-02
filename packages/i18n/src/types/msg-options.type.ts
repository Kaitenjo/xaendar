/**
 * The options of a message of code, the object `msg` is called with, ``msg({ id: 'greeting', meaning: 'title' })`Hello` ``, and the
 * third argument of `msgPlural`.
 * The build reads them from the code, so each is a text written there, `'like this'`, never a variable or an expression.
 */
export type MsgOptions = {
  /**
   * The id of the message in the catalogs (letters, digits, `_`, `.`, `:` and `-`). Without it the id is a digest of the
   * text and the meaning, which changes with them.
   */
  id?: string;
  /**
   * What the text means where it is used, when the same text means different things: it enters the id, so that each meaning
   * is translated apart.
   */
  meaning?: string;
  /**
   * A note for the translators, such as where the message is shown. It does not enter the id.
   */
  description?: string;
};
