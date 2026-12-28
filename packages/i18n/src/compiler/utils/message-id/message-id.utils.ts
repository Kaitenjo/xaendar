import { MEANING_SEPARATOR } from '../../constants/meaning-separator.constant';
import { digest } from '../digest/digest.utils';

/**
 * Gives the id of a message in the catalogs: the one its marker names (`@@id`, the `id` of `msg`), else the digest of its
 * text, preceded by its meaning and a separator when it has one. The description does not enter it.
 *
 * @param text - The text of the message, in the format of the catalogs.
 * @param meaning - The meaning the message is given, if any.
 * @param explicitId - The id the message is given, if any.
 * @returns The id.
 */
export function getMessageId(text: string, meaning: string | undefined, explicitId: string | undefined): string {
  return explicitId ?? digest(meaning === undefined ? text : meaning + MEANING_SEPARATOR + text);
}
