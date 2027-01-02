import type { FormSendErrors } from './form-send-errors.type';

/**
 * What sends a form (see `FormStateDirective.send`): receives the values of its fields, the one of the button pressed
 * included, and the `submit` event, and answers with the errors the server found, or with nothing once it accepted.
 */
export type FormSend = (data: FormData, event: SubmitEvent) => FormSendErrors | Promise<FormSendErrors | undefined | void> | undefined | void;
