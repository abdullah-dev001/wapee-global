/**
 * The conversation as a log of items. PURE (no React, no i18n): texts that the customer "says"
 * are passed in already translated. New item kinds (AI text) are added to `ChatEntry` and
 * rendered in `ChatItemView`.
 *
 * Booking: the log holds only ANSWERED questions. The current step is derived from
 * `booking` and drawn under the log, so only it can be tapped. Each answer keeps a
 * snapshot, which "Back" restores.
 */

import { initialFlowState } from '@/features/booking-public/flowState';

import {
  mergeWanted,
  NOTHING_WANTED,
  rewindIndex,
  wantedFromChoices,
  type Wanted,
} from './aiPrefill';
import {
  type BookingChoices,
  type ChatAction,
  type ChatBooking,
  type ChatEntry,
  type ChatItem,
  type ChatState,
} from './chatTypes';

export type * from './chatTypes';

function append(state: ChatState, entries: ChatEntry[], typed?: boolean): ChatState {
  return {
    ...state,
    items: [
      ...state.items,
      ...entries.map((entry, i) => ({
        ...entry,
        id: state.nextId + i,
        ...(typed ? { typed } : {}),
      })),
    ],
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

/** The log up to `count`, plus any typed conversation after it. */
const cutLog = (items: ChatItem[], count: number): ChatItem[] => [
  ...items.slice(0, count),
  ...items.slice(count).filter((item) => item.typed),
];

/** Back to the choices before answer number `index`. */
function rewind(state: ChatState, booking: ChatBooking, index: number): ChatState {
  const step = booking.history[index];
  if (!step) return state;
  return {
    ...state,
    items: cutLog(state.items, step.itemCount),
    booking: {
      ...booking,
      ...step.choices,
      wanted: NOTHING_WANTED,
      history: booking.history.slice(0, index),
    },
  };
}

/** The card under a typed answer. `book` and `none` have none. */
function cardEntry(action: Extract<ChatAction, { type: 'aiReply' }>): ChatEntry | null {
  const { card, locationCount, hasFaqs } = action;
  switch (card) {
    case 'hours':
    case 'location':
      return locationCount > 0
        ? { from: 'bot', kind: card, locationIndex: locationCount > 1 ? null : 0 }
        : null;
    case 'faqs':
      return hasFaqs ? { from: 'bot', kind: 'faqs' } : null;
    case 'contact':
      return { from: 'bot', kind: 'contact' };
    case 'message':
      return { from: 'bot', kind: 'messageForm' };
    default:
      return null;
  }
}

/** New details for the booking under way: reopen what they overturn, then let the steps use them. */
function updateBooking(state: ChatState, booking: ChatBooking, next: Wanted): ChatState {
  const index = rewindIndex(
    booking,
    booking.history.map((h) => h.choices),
    next,
  );
  const base = mergeWanted(booking.wanted, wantedFromChoices(booking));
  const wanted = mergeWanted(index === null ? booking.wanted : base, next);
  const rewound = index === null ? state : rewind(state, booking, index);
  return { ...rewound, booking: { ...(rewound.booking as ChatBooking), wanted } };
}

function startBooking(state: ChatState, label?: string, wanted = NOTHING_WANTED): ChatState {
  if (state.booking) return state;
  const items = state.items.filter((item) => !isChoiceCard(item));
  const started: ChatState = {
    ...state,
    items,
    booking: {
      flow: initialFlowState,
      branchId: null,
      date: null,
      localMinute: null,
      wanted,
      week: 0,
      startIndex: items.length,
      history: [],
    },
  };
  return label ? append(started, [{ from: 'customer', kind: 'text', text: label }]) : started;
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
    case 'startBooking':
      return startBooking(state, action.label, action.wanted);
    case 'typed':
      return append(state, [{ from: 'customer', kind: 'text', text: action.text }], true);
    case 'aiReply': {
      const card = cardEntry(action);
      const base = card?.kind === 'messageForm' ? withoutForms(state) : state;
      const bubble: ChatEntry = { from: 'bot', kind: 'text', text: action.text };
      const replied = append(base, card ? [bubble, card] : [bubble], true);
      if (action.card !== 'book') return replied;
      if (!replied.booking) return startBooking(replied, undefined, action.wanted);
      return action.submitting ? replied : updateBooking(replied, replied.booking, action.wanted);
    }
    case 'aiProblem': {
      const told = append(state, [{ from: 'bot', kind: 'text', text: action.text }], true);
      return action.menu && !told.booking ? toMenu(told) : told;
    }
    case 'bookingAnswer': {
      if (!booking) return state;
      const bubbles: ChatEntry[] = [{ from: 'customer', kind: 'text', text: action.answer }];
      if (action.question) bubbles.unshift({ from: 'bot', kind: 'text', text: action.question });
      const { patch } = action;
      const wanted = {
        ...booking.wanted,
        ...(patch.date ? { date: null } : {}),
        ...(patch.localMinute === undefined ? {} : { part: null, minute: null }),
      };
      return append(
        {
          ...state,
          booking: {
            ...booking,
            ...patch,
            wanted,
            history: [
              ...booking.history,
              { itemCount: state.items.length, choices: choicesOf(booking) },
            ],
          },
        },
        bubbles,
      );
    }
    case 'bookingNoDay':
      if (!booking) return state;
      return append(
        { ...state, booking: { ...booking, wanted: { ...booking.wanted, date: null } } },
        [{ from: 'bot', kind: 'text', text: action.notice }],
      );
    case 'bookingAllTimes':
      return booking
        ? {
            ...state,
            booking: { ...booking, wanted: { ...booking.wanted, part: null, minute: null } },
          }
        : state;
    case 'bookingWeek':
      return booking ? { ...state, booking: { ...booking, week: action.week } } : state;
    case 'bookingBack': {
      if (!booking) return state;
      if (booking.history.length === 0) {
        return toMenu({ ...state, items: cutLog(state.items, booking.startIndex), booking: null });
      }
      return rewind(state, booking, booking.history.length - 1);
    }
    case 'bookingSlotGone': {
      if (!booking) return state;
      // The latest answer given while no day was chosen is the day itself.
      const index = booking.history.map((h) => h.choices.date).lastIndexOf(null);
      if (index < 0) return state;
      return append(rewind(state, booking, index), [
        { from: 'bot', kind: 'text', text: action.notice },
      ]);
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

const HISTORY_TURNS = 8;
const HISTORY_CHARS = 1000;

/** The last text turns, for the model. */
export function historyFor(state: ChatState): { role: 'customer' | 'bot'; text: string }[] {
  return state.items
    .flatMap((item) =>
      item.kind === 'text' && item.text.trim()
        ? [{ role: item.from, text: item.text.slice(0, HISTORY_CHARS) }]
        : [],
    )
    .slice(-HISTORY_TURNS);
}
