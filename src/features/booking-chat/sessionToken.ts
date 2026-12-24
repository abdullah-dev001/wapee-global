/**
 * Names this visit's conversation for the server's per-session message limit. Kept for the tab
 * (web) so a reload does not start a new session; otherwise in memory.
 */
const memory = new Map<string, string>();

function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // Native and plain-http pages: not a secret, only has to be unlikely to repeat.
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );
}

export function sessionToken(slug: string): string {
  const key = `chat-session:${slug}`;
  try {
    const stored = globalThis.sessionStorage?.getItem(key);
    if (stored) return stored;
  } catch {
    // Storage is blocked: the in-memory copy below serves this visit.
  }
  const token = memory.get(key) ?? uuid() + uuid();
  memory.set(key, token);
  try {
    globalThis.sessionStorage?.setItem(key, token);
  } catch {
    // Same: nothing to do, the token is already in memory.
  }
  return token;
}
