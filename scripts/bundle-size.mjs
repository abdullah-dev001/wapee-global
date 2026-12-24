/**
 * Compressed JavaScript needed to show each public route, from the built `dist/`. Fails the
 * build when a public route grows past the limit. Runs at the end of `build:web`.
 *
 *   node scripts/bundle-size.mjs [--dir dist]
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dirArg = process.argv.indexOf('--dir');
const dist = resolve(root, dirArg > -1 ? process.argv[dirArg + 1] : 'dist');

/**
 * KB (1024 bytes), gzip -9. A guard against growth, set just above today's size. The wish is 450: the
 * router, react-native-web and React alone are about 280, see context/web-performance.md.
 */
const LIMIT_KB = 620;
/** Route -> the exported page whose script tags are that route's own files. */
const ROUTES = {
  '/<slug>': '[slug].html',
  '/<slug>/book': '[slug]/book.html',
  '/<slug>/embed': '[slug]/embed.html',
};

const sizes = new Map();
const sizeOf = (src) => {
  if (!sizes.has(src)) sizes.set(src, gzipSync(readFileSync(join(dist, src)), { level: 9 }).length);
  return sizes.get(src);
};
const scripts = (page) =>
  [...readFileSync(join(dist, page), 'utf8').matchAll(/<script src="\/([^"]+\.js)"/g)].map(
    (m) => m[1],
  );

// A visitor gets the shell (vercel.json rewrite), which then fetches the route's own files.
const shell = scripts('_app/shell.html');
let failed = false;
for (const [route, page] of Object.entries(ROUTES)) {
  const own = scripts(page);
  if (own.length === 0) throw new Error(`[bundle-size] no scripts found in ${page}`);
  const all = new Set([...shell, ...own]);
  const kb = [...all].reduce((sum, src) => sum + sizeOf(src), 0) / 1024;
  const over = kb > LIMIT_KB;
  failed ||= over;
  console.log(`[bundle-size] ${route.padEnd(16)} ${kb.toFixed(0)} KB${over ? '  OVER' : ''}`);
}
if (failed) {
  console.error(`[bundle-size] a public route is over ${LIMIT_KB} KB of compressed JavaScript.`);
  process.exit(1);
}
