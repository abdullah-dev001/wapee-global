// https://docs.expo.dev/guides/customizing-metro/
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Web only: libraries pull in far more than the app uses, and Metro cannot drop unused code.
 * Each rule swaps ONE import made by ONE library for a small stand-in in src/lib/webShims/.
 */
const shim = (name) => path.resolve(__dirname, 'src/lib/webShims', name);
const WEB_SHIMS = [
  // zod ships every language's error messages; the app shows its own translated ones.
  { from: 'zod', request: /(^|\/)locales\/index\.(js|cjs)$/, file: shim('zodLocales.js') },
  // One `import { getDefaultOptions } from 'date-fns'` brings in the whole of date-fns.
  { from: 'date-fns-tz', request: /^date-fns$/, file: shim('dateFns.js') },
  // The app uses no Realtime anywhere (CLAUDE.md), but supabase-js always creates the client.
  { from: '@supabase/supabase-js', request: /^@supabase\/realtime-js$/, file: shim('realtime.js') },
];

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const origin = context.originModulePath.replace(/\\/g, '/');
  const rule =
    platform === 'web' &&
    WEB_SHIMS.find(
      (r) => r.request.test(moduleName) && origin.includes(`/node_modules/${r.from}/`),
    );
  if (rule) return { type: 'sourceFile', filePath: rule.file };
  return (upstream ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
