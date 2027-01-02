import type { MsgFunction } from '../../types/msg-function.type';

/**
 * Tells whether an export of `@xaendar/i18n` marks the messages of the code.
 *
 * @param name - The name of the export.
 * @returns `true` for `msg` and `msgPlural`.
 */
export function isMsgFunction(name: string | undefined): name is MsgFunction {
  return name === 'msg' || name === 'msgPlural';
}
