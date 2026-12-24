import { describe, expect, it } from 'vitest';

import {
  chatReducer,
  initialChatState,
  showBackToMenu,
  type BookingChoices,
  type ChatState,
  historyFor,
} from './chatState';
import { NOTHING_WANTED } from './aiPrefill';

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

const reply = (state: ChatState, patch: Partial<typeof NOTHING_WANTED> = {}, submitting = false) =>
  chatReducer(chatReducer(state, { type: 'typed', text: 'hi' }), {
    type: 'aiReply',
    text: 'Sure',
    card: 'book',
    wanted: { ...NOTHING_WANTED, ...patch },
    locationCount: 1,
    hasFaqs: false,
    submitting,
  });

describe('typed messages', () => {
  it('starts a filled booking, and Back keeps the conversation', () => {
    const next = reply(initialChatState, { serviceId: 's' });
    expect(next.booking?.wanted.serviceId).toBe('s');
    expect(kinds(next)).toEqual(['greeting', 'text', 'text']);
    expect(kinds(chatReducer(next, { type: 'bookingBack' }))).toEqual([
      'greeting',
      'text',
      'text',
      'menu',
    ]);
  });

  it('changes the day of a booking under way, but not while it is being sent', () => {
    const changed = reply(toForm(), { date: '2027-01-05' });
    expect(changed.booking).toMatchObject({ date: null, wanted: { date: '2027-01-05' } });
    expect(changed.items.at(-1)).toMatchObject({ kind: 'text', text: 'Sure' });
    const kept = reply(toForm(), { date: '2027-01-05' }, true);
    expect(kept.booking?.date).toBe('2027-01-04');
  });

  it('leaves the form step alone when the named time is the chosen one', () => {
    const same = reply(toForm(), { minute: 600, part: 'morning' });
    expect(same.booking).toMatchObject({ date: '2027-01-04', localMinute: 600 });
  });

  it('sends at most 8 turns', () => {
    let state = initialChatState;
    for (let i = 0; i < 6; i++) state = reply(chatReducer(state, { type: 'bookingExit' }));
    expect(historyFor(state)).toHaveLength(8);
  });
});
