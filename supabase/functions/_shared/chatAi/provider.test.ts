import { afterEach, describe, expect, it, vi } from 'vitest';

import { aiProvider } from './provider';

const env = (vars: Record<string, string>) => (key: string) => vars[key];
const gemini = () => aiProvider(env({ BOOKING_CHAT_AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'gk' }))!;
const claude = () =>
  aiProvider(env({ BOOKING_CHAT_AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'ak' }))!;

const input = {
  system: 'SYS',
  messages: [
    { role: 'user' as const, content: 'hi' },
    { role: 'assistant' as const, content: 'hello' },
    { role: 'user' as const, content: 'price?' },
  ],
  schema: { type: 'object' },
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const geminiOk = () =>
  ok({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"reply":"a"}' }] } }] });
const claudeOk = () =>
  ok({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"reply":"b"}' }] });

function mockFetch(...responses: Response[]) {
  const fn = vi.fn<typeof fetch>();
  for (const r of responses) fn.mockResolvedValueOnce(r);
  vi.stubGlobal('fetch', fn);
  return fn;
}
const sent = (fn: ReturnType<typeof mockFetch>) => {
  const [url, init] = fn.mock.calls[0]!;
  return {
    url: String(url),
    headers: init!.headers as Record<string, string>,
    body: JSON.parse(init!.body as string),
  };
};

afterEach(() => vi.unstubAllGlobals());

describe('aiProvider', () => {
  it('is off when unset, unknown or without its key', () => {
    expect(aiProvider(env({ GEMINI_API_KEY: 'x' }))).toBeNull();
    expect(aiProvider(env({ BOOKING_CHAT_AI_PROVIDER: 'other', GEMINI_API_KEY: 'x' }))).toBeNull();
    expect(aiProvider(env({ BOOKING_CHAT_AI_PROVIDER: 'gemini' }))).toBeNull();
    expect(
      aiProvider(env({ BOOKING_CHAT_AI_PROVIDER: 'anthropic', GEMINI_API_KEY: 'x' })),
    ).toBeNull();
  });
});

describe('gemini adapter', () => {
  it('sends the schema and parses the JSON', async () => {
    const fn = mockFetch(geminiOk());
    await expect(gemini().complete(input)).resolves.toEqual({ reply: 'a' });
    const { url, headers, body } = sent(fn);
    expect(url).toContain('models/gemini-3.5-flash-lite:generateContent');
    expect(url).not.toContain('gk');
    expect(headers['x-goog-api-key']).toBe('gk');
    expect(body.systemInstruction.parts[0].text).toBe('SYS');
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(['user', 'model', 'user']);
    expect(body.generationConfig).toMatchObject({
      temperature: 0.2,
      maxOutputTokens: 400,
      responseMimeType: 'application/json',
      responseJsonSchema: input.schema,
    });
  });

  it('rejects a cut-off answer', async () => {
    mockFetch(ok({ candidates: [{ finishReason: 'MAX_TOKENS' }] }));
    await expect(gemini().complete(input)).rejects.toThrow('finish_MAX_TOKENS');
  });
});

describe('anthropic adapter', () => {
  it('sends the schema, no temperature, and parses the JSON', async () => {
    const fn = mockFetch(claudeOk());
    await expect(claude().complete(input)).resolves.toEqual({ reply: 'b' });
    const { url, headers, body } = sent(fn);
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers['x-api-key']).toBe('ak');
    expect(body).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 400,
      system: 'SYS',
      thinking: { type: 'disabled' },
      output_config: { effort: 'low', format: { type: 'json_schema', schema: input.schema } },
    });
    expect(body).not.toHaveProperty('temperature');
  });

  it('rejects a refusal', async () => {
    mockFetch(ok({ stop_reason: 'refusal', content: [] }));
    await expect(claude().complete(input)).rejects.toThrow('stop_refusal');
  });
});

describe('retry', () => {
  it.each([429, 500, 503])('retries once on %i', async (status) => {
    const fn = mockFetch(new Response('x', { status }), claudeOk());
    await expect(claude().complete(input)).resolves.toEqual({ reply: 'b' });
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('gives up after the second failure, without the body in the error', async () => {
    const fn = mockFetch(
      new Response('secret', { status: 500 }),
      new Response('secret', { status: 500 }),
    );
    await expect(gemini().complete(input)).rejects.toThrow(/^http_500$/);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 404])('does not retry %i', async (status) => {
    const fn = mockFetch(new Response('x', { status }));
    await expect(gemini().complete(input)).rejects.toThrow(`http_${status}`);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
