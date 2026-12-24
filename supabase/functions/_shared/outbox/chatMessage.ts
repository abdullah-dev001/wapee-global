/**
 * The "a customer left a message" alerts (events `chat_message` by email, `staff_chat_message` by
 * push). Pure: no Deno, no I/O. The payload is built by `enqueue_chat_alerts` in the database
 * (migration 20261224130000): `{ message_id, name, phone, message }`, all of it written by a
 * visitor. It is personal data: every value is escaped, nothing is turned into a link, and it is
 * never logged.
 */

import type { Job } from './types.ts';

export const CHAT_MESSAGES_PATH = '/settings/booking-chat?tab=messages';
const PUSH_PREVIEW = 80;

export type ChatPayload = { name: string; phone: string; message: string };

type Catalogue = {
  subject: string;
  intro: string;
  name: string;
  phone: string;
  message: string;
  whatsapp: string;
  open: string;
  pushTitle: string;
  pushBody: string;
};

const en: Catalogue = {
  subject: 'New message from {name}',
  intro: 'Someone left a message in the chat on your {business} page.',
  name: 'Name: {name}',
  phone: 'Phone: {phone}',
  message: 'Message:',
  whatsapp: 'Reply on WhatsApp',
  open: 'Open messages',
  pushTitle: 'New chat message',
  pushBody: '{name}: {preview}',
};

const CATALOGUES: Record<string, Catalogue> = { en };

const catalogueFor = (language: string | null): Catalogue =>
  CATALOGUES[(language ?? 'en').toLowerCase().split(/[-_]/)[0] ?? 'en'] ?? en;

// One pass over the template only: a value containing {braces} is left as typed.
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? '');
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function isChatPayload(p: unknown): p is ChatPayload {
  if (!p || typeof p !== 'object') return false;
  const r = p as Record<string, unknown>;
  return [r.name, r.phone, r.message].every((v) => typeof v === 'string' && v !== '');
}

export function renderChatEmail(
  job: Job,
  chatUrl: string | null,
): { subject: string; text: string; html: string } | null {
  if (!chatUrl || !isChatPayload(job.payload)) return null;
  const p = job.payload;
  const cat = catalogueFor(job.language);
  const v = { business: job.business_name, name: oneLine(p.name), phone: oneLine(p.phone) };
  const lines = [fill(cat.intro, v), fill(cat.name, v), fill(cat.phone, v)];
  const whatsapp = `https://wa.me/${p.phone.replace(/\D/g, '')}`;
  return {
    subject: fill(cat.subject, v),
    text: [
      ...lines,
      `${cat.message}\n${p.message}`,
      `${cat.whatsapp}: ${whatsapp}`,
      `${cat.open}: ${chatUrl}`,
    ].join('\n\n'),
    html: [
      ...lines.map((l) => `<p>${escapeText(l)}</p>`),
      `<p>${escapeText(cat.message)}<br>${escapeText(p.message).replace(/\r?\n/g, '<br>')}</p>`,
      `<p><a href="${escapeText(whatsapp)}">${escapeText(cat.whatsapp)}</a></p>`,
      `<p><a href="${escapeText(chatUrl)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#111827;color:#ffffff;text-decoration:none">${escapeText(cat.open)}</a></p>`,
    ].join('\n'),
  };
}

export function renderChatPush(job: Job): { title: string; body: string; url: string } | null {
  if (!isChatPayload(job.payload)) return null;
  const cat = catalogueFor(job.language);
  // By code points, so an emoji is never cut in half.
  const preview = Array.from(oneLine(job.payload.message)).slice(0, PUSH_PREVIEW).join('');
  return {
    title: cat.pushTitle,
    body: fill(cat.pushBody, { name: oneLine(job.payload.name), preview }),
    url: CHAT_MESSAGES_PATH,
  };
}
