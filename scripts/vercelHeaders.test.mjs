import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

/** Vercel `source` -> RegExp, for the two forms this file uses: `:name` and regex groups. */
const toRegExp = (source) => new RegExp(`^${source.replace(/(?<!\?):[a-z]+/g, '[^/]+')}$`);

/** Every header Vercel sends for a path; a later rule wins. */
function headersFor(path) {
  const result = {};
  for (const rule of config.headers) {
    if (!toRegExp(rule.source).test(path)) continue;
    for (const { key, value } of rule.headers) result[key] = value;
  }
  return result;
}

const framing = (path) => {
  const h = headersFor(path);
  return [h['X-Frame-Options'], h['Content-Security-Policy']];
};
const DENY = ['DENY', "frame-ancestors 'none'"];

describe('vercel.json headers', () => {
  it.each(['/', '/glow', '/settings', '/login', '/glow/manage'])('%s cannot be framed', (path) => {
    expect(framing(path)).toEqual(DENY);
  });

  it('/glow/book can be framed by this site only', () => {
    expect(framing('/glow/book')).toEqual(['SAMEORIGIN', "frame-ancestors 'self'"]);
  });

  it('/glow/embed can be framed by any site, unindexed', () => {
    const path = '/glow/embed';
    expect(framing(path)).toEqual([undefined, 'frame-ancestors *']);
    expect(headersFor(path)['X-Robots-Tag']).toBe('noindex, nofollow');
  });

  it.each(['/embed', '/glow/embedded', '/glow/embed/x', '/a/b/embed'])(
    '%s is not the embed page',
    (path) => {
      expect(framing(path)).toEqual(DENY);
    },
  );

  it('indexing is unchanged elsewhere', () => {
    expect(headersFor('/')['X-Robots-Tag']).toBeUndefined();
    expect(headersFor('/glow')['X-Robots-Tag']).toBeUndefined();
    for (const path of ['/settings', '/login', '/glow/book', '/glow/manage']) {
      expect(headersFor(path)['X-Robots-Tag']).toBe('noindex, nofollow');
    }
  });

  it('caches chat.js for an hour and keeps the other cache rules', () => {
    expect(headersFor('/chat.js')['Cache-Control']).toBe('public, max-age=3600');
    for (const path of ['/', '/glow/embed', '/sw.js', '/widget.js']) {
      expect(headersFor(path)['Cache-Control']).toBe('no-cache');
    }
  });
});

describe('vercel.json rewrites', () => {
  const rewritten = (path) => config.rewrites.some((r) => toRegExp(r.source).test(path));

  it('a missing build file is a 404, not the app shell', () => {
    expect(rewritten('/_expo/static/js/web/gone-123.js')).toBe(false);
    for (const path of ['/glow', '/glow/book', '/login']) expect(rewritten(path)).toBe(true);
  });
});
