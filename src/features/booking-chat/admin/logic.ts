/** Pure rules for the owner's Booking chat screens: limits, mapping and error codes. */

export const GREETING_MAX = 300;
export const QUESTION_MAX = 200;
export const ANSWER_MAX = 1000;
export const MAX_FAQS = 30;
export const PAGE_SIZE = 20;

/** What a business pastes into its own website, and the link for its Book button. */
export function websiteLines(siteUrl: string, slug: string): { snippet: string; link: string } {
  return {
    snippet: `<script src="${siteUrl}/chat.js" data-business="${slug}" async></script>`,
    link: `${siteUrl}/${slug}/book`,
  };
}

export const ADMIN_TABS = ['settings', 'messages', 'chats'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];
export const parseTab = (value: unknown): AdminTab =>
  ADMIN_TABS.find((tab) => tab === value) ?? 'settings';

export type Faq = { q: string; a: string };

/** Two questions are the same when only case or spacing differs. */
export const questionKey = (q: string): string => q.trim().replace(/\s+/g, ' ').toLowerCase();

export const hasQuestion = (faqs: readonly Faq[], question: string): boolean =>
  faqs.some((faq) => questionKey(faq.q) === questionKey(question));

/** Indexes of questions that repeat an earlier one. Empty questions are not counted. */
export function duplicateQuestions(faqs: readonly Faq[]): number[] {
  const seen = new Set<string>();
  return faqs.flatMap((faq, index) => {
    const key = questionKey(faq.q);
    if (!key) return [];
    if (seen.has(key)) return [index];
    seen.add(key);
    return [];
  });
}

/** The jsonb column is checked by the database; this only narrows its type. */
export function parseFaqs(value: unknown): Faq[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const { q, a } = (item ?? {}) as { q?: unknown; a?: unknown };
    return typeof q === 'string' && typeof a === 'string' ? [{ q, a }] : [];
  });
}

/** Same numbers as `booking_chat_ai_begin`. */
export const monthlyChatLimit = (businessStatus: string | null | undefined): number =>
  businessStatus === 'trialing' || !businessStatus ? 50 : 300;

/** First instant of the current UTC month, the server's counting window. */
export const utcMonthStart = (now: Date): string =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

export type SaveErrorCode =
  | 'forbidden'
  | 'feature_unavailable'
  | 'invalid_input'
  | 'invalid_greeting'
  | 'invalid_phone'
  | 'invalid_faqs'
  | 'unknown';

const SAVE_CODES: readonly string[] = [
  'forbidden',
  'feature_unavailable',
  'invalid_input',
  'invalid_greeting',
  'invalid_phone',
  'invalid_faqs',
];

export const saveErrorCode = (code: unknown): SaveErrorCode =>
  typeof code === 'string' && SAVE_CODES.includes(code) ? (code as SaveErrorCode) : 'unknown';

/** The field a server refusal belongs to. */
export const fieldForCode = (code: SaveErrorCode): 'greeting' | 'phone' | 'faqs.0.q' | null =>
  code === 'invalid_greeting'
    ? 'greeting'
    : code === 'invalid_phone'
      ? 'phone'
      : code === 'invalid_faqs'
        ? 'faqs.0.q'
        : null;

type FieldErrors = {
  greeting?: unknown;
  phone?: unknown;
  faqs?: unknown;
};

/** The first invalid field in screen order. */
export function firstInvalidField(errors: FieldErrors): string | null {
  if (errors.greeting) return 'greeting';
  if (errors.phone) return 'phone';
  const faqs = errors.faqs as ({ q?: unknown; a?: unknown } | undefined)[] | undefined;
  if (!faqs) return null;
  for (let index = 0; index < MAX_FAQS; index += 1) {
    if (faqs[index]?.q) return `faqs.${index}.q`;
    if (faqs[index]?.a) return `faqs.${index}.a`;
  }
  return null;
}

/** wa.me takes the digits only. */
export const whatsappUrl = (phone: string): string => `https://wa.me/${phone.replace(/\D/g, '')}`;

export type MessageStatus = 'new' | 'done';
export type MessageFilter = MessageStatus | 'all';

export type ChatMessage = {
  id: string;
  name: string;
  phone: string;
  message: string;
  status: MessageStatus;
  createdAt: string;
};

export type ChatSession = {
  id: string;
  startedAt: string;
  firstMessage: string | null;
  messageCount: number;
};

export type Cursor = { at: string; id: string };
export type Page<T> = { items: T[]; nextCursor: Cursor | null };

export type MessageRow = {
  id: string;
  name: string;
  phone: string;
  message: string;
  status: string;
  created_at: string;
};

export const mapMessage = (row: MessageRow): ChatMessage => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  message: row.message,
  status: row.status === 'done' ? 'done' : 'new',
  createdAt: row.created_at,
});

export type SessionRow = {
  id: string;
  started_at: string;
  first: { body: string }[] | null;
  turns: { count: number }[] | null;
};

export const mapSession = (row: SessionRow): ChatSession => ({
  id: row.id,
  startedAt: row.started_at,
  firstMessage: row.first?.[0]?.body.replace(/\s+/g, ' ').trim() || null,
  messageCount: row.turns?.[0]?.count ?? 0,
});

/** A full page may have more after it; a short one cannot. */
export function toPage<R extends { id: string }, T>(
  rows: R[],
  map: (row: R) => T,
  timeOf: (row: R) => string,
): Page<T> {
  const last = rows[rows.length - 1];
  return {
    items: rows.map(map),
    nextCursor: rows.length === PAGE_SIZE && last ? { at: timeOf(last), id: last.id } : null,
  };
}

/** Keyset "older than the cursor" for a newest-first list ordered by time, then id. */
export const olderThan = (column: string, cursor: Cursor): string =>
  `${column}.lt."${cursor.at}",and(${column}.eq."${cursor.at}",id.lt.${cursor.id})`;

/** Optimistic status change in one filtered list: the row leaves a list it no longer matches. */
export function applyStatus(
  pages: Page<ChatMessage>[],
  id: string,
  status: MessageStatus,
  filter: MessageFilter,
): Page<ChatMessage>[] {
  return pages.map((page) => ({
    ...page,
    items: page.items
      .map((item) => (item.id === id ? { ...item, status } : item))
      .filter((item) => filter === 'all' || item.status === filter),
  }));
}
