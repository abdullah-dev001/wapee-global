/**
 * Prepares public/chat.js for the web export: writes the Supabase URL in and drops full-line
 * comments and indentation (safe: the script has no multi-line strings).
 */
const PLACEHOLDER = "'__SUPABASE_URL__'";

export function buildChatScript(source, supabaseUrl) {
  const url = supabaseUrl?.trim().replace(/\/+$/, '');
  if (!url) throw new Error('chat.js: EXPO_PUBLIC_SUPABASE_URL is missing.');
  const value = JSON.stringify(url);
  // A second run over an already built file changes nothing.
  if (source.includes(`const BUILT_API = ${value};`)) return source;
  if (!source.includes(PLACEHOLDER)) throw new Error('chat.js: URL placeholder not found.');
  const lines = source
    .replace(PLACEHOLDER, () => value)
    .replace(/^\/\*[\s\S]*?\*\/\n/, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//') && !/^\/\*.*\*\/$/.test(line));
  return `${lines.join('\n')}\n`;
}
