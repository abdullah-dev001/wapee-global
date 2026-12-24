import { describe, expect, it } from 'vitest';

import { chatReducer, initialChatState, showBackToMenu, type ChatState } from './chatState';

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
