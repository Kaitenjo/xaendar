/**
 * The errors `send` of `FormStateDirective` answers with, as the server found them: a message by the `name` of its
 * field; one under any other name is an error of the whole form. No key, or keys holding `undefined`, the submission is
 * accepted.
 */
export type FormSendErrors = {
  readonly [name: string]: string | undefined;
};
