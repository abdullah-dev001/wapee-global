import { describe, expect, it } from 'vitest';

import {
  chatReducer,
  initialChatState,
  showBackToMenu,
  type BookingChoices,
  type ChatState,
} from './chatState';

const kinds = (state: ChatState) => state.items.map((i) => i.kind);

const openForm = (state: ChatState) =>
  chatReducer(state, {
    type: 'choose',
    label: 'Leave a message',
    reply: { from: 'bot', kind: 'messageForm' },
  });

describe('chatReducer', () => {
  it('opens with the greeting and the menu, without a back chip', () => {
    expect(kinds(initialChatState)).toEqual(['greeting', 'menu']);
    expect(showBackToMenu(initialChatState)).toBe(false);
  });

  it('adds the choice as a customer bubble, then the answer', () => {
    const next = chatReducer(initialChatState, {
      type: 'choose',
      label: 'Opening hours',
      reply: { from: 'bot', kind: 'hours', locationIndex: null },
    });
    expect(next.items.slice(2)).toEqual([
      { id: 3, from: 'customer', kind: 'text', text: 'Opening hours' },
      { id: 4, from: 'bot', kind: 'hours', locationIndex: null },
    ]);
    expect(showBackToMenu(next)).toBe(true);
  });

  it('brings the menu back once', () => {
    const answered = chatReducer(initialChatState, {
      type: 'choose',
      label: 'Contact us',
      reply: { from: 'bot', kind: 'contact' },
    });
    const menu = chatReducer(answered, { type: 'menu' });
    expect(menu.items.at(-1)?.kind).toBe('menu');
    expect(chatReducer(menu, { type: 'menu' })).toBe(menu);
  });

  it('keeps only one unsent message form', () => {
    const twice = openForm(chatReducer(openForm(initialChatState), { type: 'menu' }));
    expect(kinds(twice).filter((k) => k === 'messageForm')).toHaveLength(1);
    expect(twice.items.at(-1)?.kind).toBe('messageForm');
  });

  it('replaces the form with the thank-you bubble, with unique ids', () => {
    const sent = chatReducer(openForm(initialChatState), { type: 'messageSent' });
    expect(kinds(sent)).not.toContain('messageForm');
    expect(sent.items.at(-1)?.kind).toBe('messageSent');
    expect(new Set(sent.items.map((i) => i.id)).size).toBe(sent.items.length);
  });
});

const start = () => chatReducer(initialChatState, { type: 'startBooking', label: 'Book' });

const answer = (state: ChatState, text: string, patch: Partial<BookingChoices>) =>
  chatReducer(state, { type: 'bookingAnswer', question: `${text}?`, answer: text, patch });

/** Service, day and time chosen: the form step. */
function toForm() {
  const service = answer(start(), 'Cut', {
    flow: { serviceId: 's', staffId: null, staffChosen: true, startsAt: null },
  });
  const day = answer(service, 'Today', { date: '2027-01-04' });
  return answer(day, '10:00', {
    flow: { serviceId: 's', staffId: null, staffChosen: true, startsAt: '2027-01-04T10:00:00Z' },
    localMinute: 600,
  });
}

describe('booking in the chat', () => {
  it('removes the menu cards and shows the choice', () => {
    expect(kinds(start())).toEqual(['greeting', 'text']);
    expect(start().booking?.flow.serviceId).toBeNull();
  });

  it('Back removes the last question and answer', () => {
    const form = toForm();
    const back = chatReducer(form, { type: 'bookingBack' });
    expect(back.items).toEqual(form.items.slice(0, -2));
    expect(back.booking?.flow.startsAt).toBeNull();
    expect(back.booking?.date).toBe('2027-01-04');
  });

  it('Back on the first step returns to the menu', () => {
    const back = chatReducer(start(), { type: 'bookingBack' });
    expect(back.booking).toBeNull();
    expect(kinds(back)).toEqual(['greeting', 'menu']);
  });

  it('goes back to the day step when the time was taken', () => {
    const gone = chatReducer(toForm(), { type: 'bookingSlotGone', notice: 'Just taken' });
    expect(gone.booking?.date).toBeNull();
    expect(gone.booking?.flow).toMatchObject({ serviceId: 's', startsAt: null });
    expect(gone.items.map((i) => (i.kind === 'text' ? i.text : i.kind))).toEqual([
      'greeting',
      'Book',
      'Cut?',
      'Cut',
      'Just taken',
    ]);
    expect(chatReducer(gone, { type: 'bookingBack' }).booking?.flow.serviceId).toBeNull();
  });

  it('starts fresh after leaving', () => {
    const left = chatReducer(toForm(), { type: 'bookingExit' });
    expect(left.items.at(-1)?.kind).toBe('menu');
    const again = chatReducer(left, { type: 'startBooking', label: 'Book' });
    expect(again.booking).toMatchObject({ date: null, history: [] });
    expect(again.booking?.flow.serviceId).toBeNull();
  });
});
