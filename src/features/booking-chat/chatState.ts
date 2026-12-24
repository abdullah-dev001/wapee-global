/**
 * The conversation as a log of items. PURE (no React, no i18n): texts that the customer "says"
 * are passed in already translated. New item kinds (booking cards, AI text) are added to
 * `ChatEntry` and rendered in `ChatItemView`.
 */

/** Cards that need a location; `null` = ask which one first. */
export type LocationCardKind = 'hours' | 'location';

export type ChatEntry =
  | { from: 'bot' | 'customer'; kind: 'text'; text: string }
  | { from: 'bot'; kind: 'greeting' }
  | { from: 'bot'; kind: 'menu' }
  | { from: 'bot'; kind: LocationCardKind; locationIndex: number | null }
  | { from: 'bot'; kind: 'faqs' }
  | { from: 'bot'; kind: 'faqAnswer'; faqIndex: number }
  | { from: 'bot'; kind: 'contact' }
  | { from: 'bot'; kind: 'messageForm' }
  | { from: 'bot'; kind: 'messageSent' };

export type ChatItem = ChatEntry & { id: number };

export type ChatState = { items: ChatItem[]; nextId: number };

export type ChatAction =
  /** The customer picked something: their bubble, then the bot's answer. */
  { type: 'choose'; label: string; reply: ChatEntry } | { type: 'menu' } | { type: 'messageSent' };

function append(state: ChatState, entries: ChatEntry[]): ChatState {
  return {
    items: [...state.items, ...entries.map((entry, i) => ({ ...entry, id: state.nextId + i }))],
    nextId: state.nextId + entries.length,
  };
}

export const initialChatState: ChatState = append({ items: [], nextId: 1 }, [
  { from: 'bot', kind: 'greeting' },
  { from: 'bot', kind: 'menu' },
]);

/** An unsent form is dropped when another takes over, so only one is ever live. */
function withoutForms(state: ChatState): ChatState {
  return { ...state, items: state.items.filter((item) => item.kind !== 'messageForm') };
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'choose':
      return append(action.reply.kind === 'messageForm' ? withoutForms(state) : state, [
        { from: 'customer', kind: 'text', text: action.label },
        action.reply,
      ]);
    case 'menu':
      return state.items.at(-1)?.kind === 'menu'
        ? state
        : append(state, [{ from: 'bot', kind: 'menu' }]);
    case 'messageSent':
      return append(withoutForms(state), [{ from: 'bot', kind: 'messageSent' }]);
  }
}

/** "Back to menu" follows every answer, but not the menu or the opening greeting. */
export function showBackToMenu(state: ChatState): boolean {
  const last = state.items.at(-1);
  return Boolean(last && last.kind !== 'menu' && last.kind !== 'greeting');
}
