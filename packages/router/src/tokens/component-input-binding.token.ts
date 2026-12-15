import { DIToken } from '@xaendar/di';

/**
 * Whether the outlets write the values of the URL, the data and the preloads into the inputs of the elements they
 * show, given by `withComponentInputBinding`.
 */
export const COMPONENT_INPUT_BINDING = new DIToken<boolean>('COMPONENT_INPUT_BINDING');
