/**
 * Saves an account, as a request to a server would: `ada@example.com` is registered already, and the server does not
 * answer for `down@example.com`.
 *
 * @param data - The values of the account.
 * @returns Whether the email is taken.
 */
export async function createAccount(data: FormData): Promise<{ taken: boolean }> {
  await new Promise(resolve => setTimeout(resolve, 600));
  const email = data.get('email');
  if (email === 'down@example.com') {
    throw new Error('The server does not answer');
  }

  return { taken: email === 'ada@example.com' };
}
