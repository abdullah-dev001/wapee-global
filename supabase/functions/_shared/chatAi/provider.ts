/**
 * One model call returning JSON. Two adapters (Gemini, Claude) behind the secret
 * BOOKING_CHAT_AI_PROVIDER; unset, unknown or missing key = AI off.
 *
 * Never logs message text or keys. Errors carry only a status or a short reason, never a
 * response body (it can echo the customer's text).
 */

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type CompleteInput = {
  system: string;
  messages: ChatTurn[];
  schema: Record<string, unknown>;
};

export type AiProvider = {
  name: 'gemini' | 'anthropic';
  model: string;
  complete(input: CompleteInput): Promise<unknown>;
};

export type Env = (key: string) => string | undefined;

export class AiError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'AiError';
  }
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const ANTHROPIC_MODEL = 'claude-haiku-5-5';
const MAX_OUTPUT_TOKENS = 400;
const TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 500;

/** One retry, only on 429 / 5xx. A timeout or network error is not retried. */
async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return await res.json();
    await res.body?.cancel();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt > 0) throw new AiError(`http_${res.status}`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError('invalid_json');
  }
}

function gemini(key: string): AiProvider {
  return {
    name: 'gemini',
    model: GEMINI_MODEL,
    async complete({ system, messages, schema }) {
      // generateContent, not the Interactions API: that one stores requests by default.
      const data = (await postJson(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        { 'x-goog-api-key': key },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            responseMimeType: 'application/json',
            responseJsonSchema: schema,
            thinkingConfig: { thinkingLevel: 'minimal' },
          },
        },
      )) as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const candidate = data.candidates?.[0];
      if (candidate?.finishReason !== 'STOP') {
        throw new AiError(`finish_${candidate?.finishReason ?? 'none'}`);
      }
      return parseJson(
        (candidate.content?.parts ?? [])
          .filter((p) => !p.thought)
          .map((p) => p.text ?? '')
          .join(''),
      );
    },
  };
}

function anthropic(key: string): AiProvider {
  return {
    name: 'anthropic',
    model: ANTHROPIC_MODEL,
    async complete({ system, messages, schema }) {
      // No temperature: this model rejects non-default sampling. Thinking is off so the output
      // budget goes to the answer.
      const data = (await postJson(
        'https://api.anthropic.com/v1/messages',
        { 'x-api-key': key, 'anthropic-version': '2026-10-21' },
        {
          model: ANTHROPIC_MODEL,
          max_tokens: MAX_OUTPUT_TOKENS,
          system,
          messages,
          thinking: { type: 'disabled' },
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        },
      )) as { stop_reason?: string; content?: Array<{ type: string; text?: string }> };
      // refusal, max_tokens and schema failures carry no usable JSON.
      if (data.stop_reason !== 'end_turn') {
        throw new AiError(`stop_${data.stop_reason ?? 'none'}`);
      }
      return parseJson(
        (data.content ?? [])
          .filter((b) => b.type === 'text')
          .map((b) => b.text ?? '')
          .join(''),
      );
    },
  };
}

/** The configured provider, or null when AI is off. */
export function aiProvider(env: Env = (key) => Deno.env.get(key)): AiProvider | null {
  const choice = env('BOOKING_CHAT_AI_PROVIDER')?.trim();
  if (choice === 'gemini') {
    const key = env('GEMINI_API_KEY')?.trim();
    return key ? gemini(key) : null;
  }
  if (choice === 'anthropic') {
    const key = env('ANTHROPIC_API_KEY')?.trim();
    return key ? anthropic(key) : null;
  }
  return null;
}
