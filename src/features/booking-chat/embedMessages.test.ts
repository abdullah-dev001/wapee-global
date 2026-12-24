import { describe, expect, it } from 'vitest';

import { embedMessage, hostOrigin, readHostMessage } from './embedMessages';

const HOST = 'https://salon.example';
const parent = {};
const event = (data: unknown, origin = HOST, source: unknown = parent) => ({
  data,
  origin,
  source,
});

describe('embed messages', () => {
  it('takes the host from ?host=, else the referrer', () => {
    expect(hostOrigin(`${HOST}/page`, '')).toBe(HOST);
    expect(hostOrigin(undefined, `${HOST}/book`)).toBe(HOST);
    expect(hostOrigin('nonsense', '')).toBeNull();
    expect(hostOrigin('null', '')).toBeNull();
  });

  it('accepts open and startBooking from the framing site only', () => {
    expect(readHostMessage(event(embedMessage('ready')), parent, HOST)).toBeNull();
    expect(readHostMessage(event({ wapee: 'open' }), parent, HOST)).toBe('open');
    expect(readHostMessage(event({ wapee: 'startBooking' }), parent, HOST)).toBe('startBooking');
  });

  it('refuses another origin, another window, no host and junk', () => {
    const open = { wapee: 'open' };
    expect(readHostMessage(event(open, 'https://other.example'), parent, HOST)).toBeNull();
    expect(readHostMessage(event(open, HOST, {}), parent, HOST)).toBeNull();
    expect(readHostMessage(event(open), parent, null)).toBeNull();
    for (const data of [null, 'open', { type: 'open' }, { wapee: 'evil' }]) {
      expect(readHostMessage(event(data), parent, HOST)).toBeNull();
    }
  });
});
