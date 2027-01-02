/**
 * The nicknames already taken.
 */
const TAKEN: ReadonlySet<string> = new Set(['ada', 'alan', 'grace']);

/**
 * Asks whether a nickname is taken, as a request to a server would.
 *
 * @param nickname - The nickname.
 * @param signal - Aborted when the answer is no longer needed, as the one of `fetch`.
 * @returns Whether it is taken.
 */
export async function isNicknameTaken(nickname: string, signal: AbortSignal): Promise<boolean> {
  await new Promise(resolve => setTimeout(resolve, 600));
  signal.throwIfAborted();
  return TAKEN.has(nickname.toLowerCase());
}
