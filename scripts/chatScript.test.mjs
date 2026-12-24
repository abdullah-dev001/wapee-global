import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { buildChatScript } from './chatScript.mjs';

const source = readFileSync(new URL('../public/chat.js', import.meta.url), 'utf8');
const URL_DEV = 'https://example-ref.supabase.co';

describe('buildChatScript', () => {
  const built = buildChatScript(source, `${URL_DEV}/`);

  it('writes the Supabase URL in and stays valid JavaScript', () => {
    expect(built).toContain(`const BUILT_API = "${URL_DEV}";`);
    expect(built).not.toContain('__SUPABASE_URL__');
    expect(() => new Script(built)).not.toThrow();
  });

  it('ships under 10 KB', () => {
    expect(Buffer.byteLength(built)).toBeLessThan(10 * 1024);
  });

  it('can run twice', () => {
    expect(buildChatScript(built, URL_DEV)).toBe(built);
  });

  it('fails without the URL or the placeholder', () => {
    expect(() => buildChatScript(source, '')).toThrow(/EXPO_PUBLIC_SUPABASE_URL/);
    expect(() => buildChatScript(source, undefined)).toThrow(/EXPO_PUBLIC_SUPABASE_URL/);
    expect(() => buildChatScript('var a = 1;', URL_DEV)).toThrow(/placeholder/);
  });
});
