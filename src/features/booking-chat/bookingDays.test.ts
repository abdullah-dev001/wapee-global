import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type PublicSlot } from '@/features/booking-public/types';

import { daysWithTimes, formatDayLabel, relativeDay, slotsOnDay, weekWindow } from './bookingDays';

const slot = (startsAt: string, available = true): PublicSlot => ({
  startsAt,
  localMinute: 0,
  available,
});

describe('week windows', () => {
  it('cuts the last page at the booking window', () => {
    expect(weekWindow('2027-01-04', 0, 10)).toEqual({
      from: '2027-01-04',
      to: '2027-01-10',
      hasMore: true,
    });
    expect(weekWindow('2027-01-04', 1, 10)).toEqual({
      from: '2027-01-11',
      to: '2027-01-14',
      hasMore: false,
    });
    expect(weekWindow('2027-01-04', 2, 10)).toBeNull();
  });

  it('counts calendar days across a clock change', () => {
    // Europe/London springs forward on 28 March 2027.
    expect(weekWindow('2027-03-25', 0, 60)).toMatchObject({ to: '2027-03-31' });
  });
});

describe('days at the branch', () => {
  it('groups by the branch date through a DST week', () => {
    const zone = 'Europe/London';
    const slots = [
      slot('2027-03-27T23:30:00Z'), // 23:30 GMT, Saturday
      slot('2027-03-28T23:30:00Z'), // 00:30 BST, Monday
    ];
    expect(daysWithTimes(slots, zone)).toEqual(['2027-03-27', '2027-03-29']);
    expect(slotsOnDay(slots, '2027-03-29', zone)).toEqual([slots[1]]);
  });

  it('skips days with nothing available', () => {
    expect(daysWithTimes([slot('2027-01-05T10:00:00Z', false)], 'UTC')).toEqual([]);
  });

  describe('a customer in another time zone', () => {
    const before = process.env.TZ;
    beforeAll(() => {
      process.env.TZ = 'Pacific/Auckland';
    });
    afterAll(() => {
      process.env.TZ = before;
    });

    it('still sees the branch dates', () => {
      // 20:00 on 4 Jan in New York is already 5 Jan in Auckland.
      const slots = [slot('2027-01-05T01:00:00Z')];
      expect(daysWithTimes(slots, 'America/New_York')).toEqual(['2027-01-04']);
      expect(relativeDay('2027-01-05', '2027-01-04')).toBe('tomorrow');
      expect(formatDayLabel('2027-01-04', 'en')).toBe('Mon 4 Jan');
    });
  });
});
