import { ApiError, operatorToken, OperatorTokenRequired } from './client';

/**
 * Asks the user for the operator token. `rejected` is true when the previous token got a 401.
 * Resolves to null when the user cancels.
 */
export type AskForToken = (rejected: boolean) => Promise<string | null>;

/**
 * Runs an API call. On a 401, prompts for the token, stores it, and retries. A token the server
 * rejects is cleared and the prompt says so. Cancelling ends with `unauthorized`.
 */
export async function withOperatorToken<T>(call: () => Promise<T>, ask: AskForToken): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (!(e instanceof OperatorTokenRequired)) throw e;
  }
  let rejected = operatorToken.get() !== null;
  if (rejected) operatorToken.clear();
  for (;;) {
    const token = await ask(rejected);
    if (token === null) throw new ApiError('unauthorized', 401);
    operatorToken.set(token);
    try {
      return await call();
    } catch (e) {
      if (!(e instanceof OperatorTokenRequired)) throw e;
      operatorToken.clear();
      rejected = true;
    }
  }
}
