// Sends scripts/chat-eval.json to booking_chat_ai on DEV, one session per question, and prints the
// answers. Spends model credit. Refuses any project other than DEV.
//
//   node --env-file=.env.remote-backup scripts/chat-eval.mjs [slug]
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const DEV_REF = 'rfuovquhultjydtswtqf';
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url?.includes(DEV_REF) || !key) {
  process.stderr.write(`Set EXPO_PUBLIC_SUPABASE_URL (DEV) and EXPO_PUBLIC_SUPABASE_ANON_KEY.\n`);
  process.exit(1);
}
const slug = process.argv[2] ?? 'e2e-team';
const headers = { 'content-type': 'application/json', apikey: key, authorization: `Bearer ${key}` };

async function call(fn, body) {
  const res = await fetch(`${url}/functions/v1/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return res.json();
}

// Names for the ids in the answers (empty when the business has several locations).
const page = await call('get_booking_page', { slug });
const names = new Map([
  ...(page.data?.services ?? []).map((s) => [s.id, s.name]),
  ...(page.data?.staff ?? []).map((s) => [s.id, s.display_name]),
]);
const name = (id) => (id ? (names.get(id) ?? id) : '-');
const cell = (v) =>
  String(v ?? '-')
    .replace(/\s+/g, ' ')
    .replaceAll('|', '\\|');

const questions = JSON.parse(readFileSync(new URL('./chat-eval.json', import.meta.url), 'utf8'));
const out = (line) => process.stdout.write(`${line}\n`);
out('| # | question | reply | card | service | staff | date | time | secs |');
out('|---|---|---|---|---|---|---|---|---|');
for (const [i, question] of questions.entries()) {
  if (i > 0) await new Promise((resolve) => setTimeout(resolve, 5000));
  const started = Date.now();
  const res = await call('booking_chat_ai', {
    slug,
    session_token: randomUUID() + randomUUID(),
    message: question,
  });
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const d = res.data ?? {};
  const reply = res.ok ? d.reply : `ERROR ${res.code}`;
  const time = [d.time, d.part].filter(Boolean).join(' ') || '-';
  out(
    `| ${[i + 1, question, reply, d.card, name(d.service_id), name(d.staff_id), d.date, time, secs]
      .map(cell)
      .join(' | ')} |`,
  );
}
