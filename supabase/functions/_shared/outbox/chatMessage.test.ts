import { describe, expect, it } from 'vitest';

import { renderEmail, renderPush, type Links } from './templates';
import type { Job } from './types';

const links: Links = {
  manageUrl: null,
  reviewUrl: null,
  unsubscribeUrl: null,
  chatUrl: 'https://app.example.com/settings/booking-chat?tab=messages',
};

const job = (event: Job['event'], payload: Record<string, unknown>) =>
  ({ event, payload, language: 'en', business_name: 'Glow', timezone: 'UTC' }) as unknown as Job;

const payload = {
  name: 'Sam <b>\nLee',
  phone: '+201555000111',
  message: 'Hi <script>alert(1)</script> & "you"\nsee https://evil.example {name}',
};

describe('chat_message email', () => {
  const mail = renderEmail(job('chat_message', payload), links)!;

  it('puts the name in a one-line subject', () => {
    expect(mail.subject).toBe('New message from Sam <b> Lee');
  });

  it('escapes customer text and links none of it', () => {
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<b>');
    expect(mail.html).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;you&quot;<br>see',
    );
    expect(mail.html).not.toContain('href="https://evil');
    expect(mail.html).toContain('{name}');
  });

  it('has the WhatsApp link and the button to the Messages tab', () => {
    expect(mail.html).toContain('href="https://wa.me/201555000111"');
    expect(mail.html).toContain(`href="${links.chatUrl}"`);
    expect(mail.text).toContain('Phone: +201555000111');
    expect(mail.text).toContain(links.chatUrl!);
  });

  it('is not built from a purged payload', () => {
    expect(renderEmail(job('chat_message', {}), links)).toBeNull();
  });
});

describe('staff_chat_message push', () => {
  it('shows the name and the first 80 characters, and opens the Messages tab', () => {
    const push = renderPush(
      job('staff_chat_message', { ...payload, name: 'Sam', message: '😀'.repeat(100) }),
    )!;
    expect(push.title).toBe('New chat message');
    expect(push.body).toBe(`Sam: ${'😀'.repeat(80)}`);
    expect(push.url).toBe('/settings/booking-chat?tab=messages');
  });

  it('is not built from a purged payload', () => {
    expect(renderPush(job('staff_chat_message', {}))).toBeNull();
  });
});
