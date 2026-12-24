/** The shapes of the conversation log and its actions (see `chatState.ts`). */
import { type BookingFlowState } from '@/features/booking-public/flowState';
import { type CreateBookingResult } from '@/features/booking-public/types';

import { type Wanted } from './aiPrefill';
import { type AiCard } from './types';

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

/** `typed`: part of the typed conversation, which "Back" never removes. */
export type ChatItem = ChatEntry & { id: number; typed?: boolean };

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
  /** Details named in typed messages, not yet used by a step. */
  wanted: Wanted;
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
  | { type: 'startBooking'; label?: string; wanted?: Wanted }
  /** No `question`: the chat answered the step itself, from what was typed. */
  | { type: 'bookingAnswer'; question?: string; answer: string; patch: Partial<BookingChoices> }
  /** The wanted day has nothing free: say so and show the day cards. */
  | { type: 'bookingNoDay'; notice: string }
  | { type: 'bookingAllTimes' }
  /** A typed message. */
  | { type: 'typed'; text: string }
  | {
      type: 'aiReply';
      text: string;
      card: AiCard;
      wanted: Wanted;
      locationCount: number;
      hasFaqs: boolean;
      /** The details form holds typed text: the booking is left alone. */
      formTyped: boolean;
    }
  | { type: 'aiProblem'; text: string; menu: boolean }
  | { type: 'bookingWeek'; week: number }
  | { type: 'bookingBack' }
  /** The chosen time is no longer free: back to the day step. */
  | { type: 'bookingSlotGone'; notice: string }
  | { type: 'bookingDone'; entry: Extract<ChatEntry, { kind: 'bookingDone' }> }
  | { type: 'bookingExit' }
  /** Leaves the booking straight to the contact card (nothing to book online). */
  | { type: 'bookingContact'; label: string };
