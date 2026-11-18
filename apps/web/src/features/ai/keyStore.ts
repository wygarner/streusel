// The user's Anthropic key. Lives only in this origin's localStorage; read only at the moment of a
// provider call; sent only to api.anthropic.com. Never to the Streusel API, the player, logs or React
// state. eslint restricts imports of this module to features/ai.
import { readStored, removeStored, STORAGE_KEYS, writeStored } from '../../lib/storage';

export const keyStore = {
  get: (): string | null => readStored(STORAGE_KEYS.anthropicKey),
  has: (): boolean => readStored(STORAGE_KEYS.anthropicKey) !== null,
  set: (key: string) => writeStored(STORAGE_KEYS.anthropicKey, key.trim()),
  clear: () => removeStored(STORAGE_KEYS.anthropicKey),
};
