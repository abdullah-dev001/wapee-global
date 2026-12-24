/**
 * The conversation as a log of items. PURE (no React, no i18n): texts that the customer "says"
 * are passed in already translated. New item kinds (AI text) are added to `ChatEntry` and
 * rendered in `ChatItemView`.
 *
 * Booking: the log holds only ANSWERED questions. The current step is derived from
 * `booking` and drawn under the log, so only it can be tapped. Each answer keeps a
 * snapshot, which "Back" restores.
 */

import { initialFlowState, type BookingFlowState } from '@/features/booking-public/flowState';
import { type CreateBookingResult } from '@/features/booking-public/types';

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
  | { from: 'bot'; kind: 'messageSent' }
  | {
      from: 'bot';
      kind: 'bookingDone';
      result: CreateBookingResult;
      manageUrl: string;
      branchAddress: string | null;
    };

export type ChatItem = ChatEntry & { id: number };

export type BookingChoices = {
  flow: BookingFlowState;
  /** null = not chosen (or the business has only one). */
  branchId: string | null;
  /** The chosen day, "YYYY-MM-DD" at the branch. */
  date: string | null;
  /** The chosen time, minutes from midnight at the branch. */
  localMinute: number | null;
};

export type ChatBooking = BookingChoices & {
  /** Which 7-day page of the day step is shown. */
  week: number;
  /** Log length before "Book an appointment". */
  startIndex: number;
  history: { itemCount: number; choices: BookingChoices }[];
};

export type ChatState = { items: ChatItem[]; nextId: number; booking: ChatBooking | null };

export type ChatAction =
  /** The customer picked something: their bubble, then the bot's answer. */
  | { type: 'choose'; label: string; reply: ChatEntry }
  | { type: 'menu' }
  | { type: 'messageSent' }
  | { type: 'startBooking'; label: string }
  | { type: 'bookingAnswer'; question: string; answer: string; patch: Partial<BookingChoices> }
  | { type: 'bookingWeek'; week: number }
  | { type: 'bookingBack' }
  /** The chosen time is no longer free: back to the day step. */
  | { type: 'bookingSlotGone'; notice: string }
  | { type: 'bookingDone'; entry: Extract<ChatEntry, { kind: 'bookingDone' }> }
  | { type: 'bookingExit' }
  /** Leaves the booking straight to the contact card (nothing to book online). */
  | { type: 'bookingContact'; label: string };

function append(state: ChatState, entries: ChatEntry[]): ChatState {
  return {
    ...state,
    items: [...state.items, ...entries.map((entry, i) => ({ ...entry, id: state.nextId + i }))],
    nextId: state.nextId + entries.length,
  };
}

export const initialChatState: ChatState = append({ items: [], nextId: 1, booking: null }, [
  { from: 'bot', kind: 'greeting' },
  { from: 'bot', kind: 'menu' },
]);

/** An unsent form is dropped when another takes over, so only one is ever live. */
function withoutForms(state: ChatState): ChatState {
  return { ...state, items: state.items.filter((item) => item.kind !== 'messageForm') };
}

/** Cards that can still be tapped; dropped from the log when a booking starts. */
function isChoiceCard(item: ChatItem): boolean {
  switch (item.kind) {
    case 'menu':
    case 'faqs':
    case 'contact':
    case 'messageForm':
      return true;
    case 'hours':
    case 'location':
      return item.locationIndex === null;
    default:
      return false;
  }
}

const choicesOf = ({ flow, branchId, date, localMinute }: ChatBooking): BookingChoices => ({
  flow,
  branchId,
  date,
  localMinute,
});

function toMenu(state: ChatState): ChatState {
  return state.items.at(-1)?.kind === 'menu'
    ? state
    : append(state, [{ from: 'bot', kind: 'menu' }]);
}

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  const { booking } = state;
  switch (action.type) {
    case 'choose':
      return append(action.reply.kind === 'messageForm' ? withoutForms(state) : state, [
        { from: 'customer', kind: 'text', text: action.label },
        action.reply,
      ]);
    case 'menu':
      return toMenu(state);
    case 'messageSent':
      return append(withoutForms(state), [{ from: 'bot', kind: 'messageSent' }]);
    case 'startBooking': {
      if (booking) return state;
      const items = state.items.filter((item) => !isChoiceCard(item));
      return append(
        {
          ...state,
          items,
          booking: {
            flow: initialFlowState,
            branchId: null,
            date: null,
            localMinute: null,
            week: 0,
            startIndex: items.length,
            history: [],
          },
        },
        [{ from: 'customer', kind: 'text', text: action.label }],
      );
    }
    case 'bookingAnswer':
      if (!booking) return state;
      return append(
        {
          ...state,
          booking: {
            ...booking,
            ...action.patch,
            history: [
              ...booking.history,
              { itemCount: state.items.length, choices: choicesOf(booking) },
            ],
          },
        },
        [
          { from: 'bot', kind: 'text', text: action.question },
          { from: 'customer', kind: 'text', text: action.answer },
        ],
      );
    case 'bookingWeek':
      return booking ? { ...state, booking: { ...booking, week: action.week } } : state;
    case 'bookingBack': {
      if (!booking) return state;
      const last = booking.history.at(-1);
      if (!last) {
        return toMenu({
          ...state,
          items: state.items.slice(0, booking.startIndex),
          booking: null,
        });
      }
      return {
        ...state,
        items: state.items.slice(0, last.itemCount),
        booking: { ...booking, ...last.choices, history: booking.history.slice(0, -1) },
      };
    }
    case 'bookingSlotGone': {
      if (!booking) return state;
      // The latest answer given while no day was chosen is the day itself.
      const index = booking.history.map((h) => h.choices.date).lastIndexOf(null);
      const day = booking.history[index];
      if (!day) return state;
      return append(
        {
          ...state,
          items: state.items.slice(0, day.itemCount),
          booking: { ...booking, ...day.choices, history: booking.history.slice(0, index) },
        },
        [{ from: 'bot', kind: 'text', text: action.notice }],
      );
    }
    case 'bookingDone':
      return append({ ...state, booking: null }, [action.entry]);
    case 'bookingExit':
      return toMenu({ ...state, booking: null });
    case 'bookingContact':
      return append({ ...state, booking: null }, [
        { from: 'customer', kind: 'text', text: action.label },
        { from: 'bot', kind: 'contact' },
      ]);
  }
}

/** "Back to menu" follows every answer, but not the menu or the opening greeting. */
export function showBackToMenu(state: ChatState): boolean {
  const last = state.items.at(-1);
  return Boolean(last && last.kind !== 'menu' && last.kind !== 'greeting');
}
