import { describe, expect, it } from 'vitest';

import { initialFlowState, type BookingFlowState } from '@/features/booking-public/flowState';
import { type BookingPageReady, type PublicSlot } from '@/features/booking-public/types';
import { todayInZone } from '@/lib/time';

import {
  bookingContext,
  mergeWanted,
  nextAutoAnswer,
  NOTHING_WANTED,
  rewindIndex,
  timesView,
  wantedFromAnswer,
  weekOf,
  type Wanted,
} from './aiPrefill';
import { daysWithTimes } from './bookingDays';

const page = (staffChoice: 'hidden' | 'optional' | 'required' = 'optional') =>
  ({
    settings: { staffChoice, bookingWindowDays: 30 },
    services: [{ id: 'cut' }, { id: 'color' }],
    staff: [{ id: 'sam' }, { id: 'ann' }],
    serviceStaff: [
      { serviceId: 'cut', staffId: 'sam' },
      { serviceId: 'color', staffId: 'ann' },
    ],
  }) as unknown as BookingPageReady;

const want = (w: Partial<Wanted>): Wanted => ({ ...NOTHING_WANTED, ...w });
const flow = (f: Partial<BookingFlowState>): BookingFlowState => ({ ...initialFlowState, ...f });
const TODAY = '2026-12-24';
const next = (
  w: Partial<Wanted>,
  f: Partial<BookingFlowState> = {},
  choice: 'hidden' | 'optional' | 'required' = 'optional',
  date: string | null = null,
) => nextAutoAnswer(page(choice), flow(f), date, want(w), TODAY);

describe('nextAutoAnswer', () => {
  it('skips a known service, and drops an unknown id', () => {
    expect(next({ serviceId: 'cut' })).toEqual({ step: 'service', serviceId: 'cut' });
    expect(next({ serviceId: 'nope', date: TODAY })).toBeNull();
  });

  it('uses a named person only when they do the service', () => {
    expect(next({ staffId: 'sam' })).toBeNull();
    expect(next({ staffId: 'sam' }, { serviceId: 'cut' })).toEqual({
      step: 'staff',
      staffId: 'sam',
    });
    expect(next({ staffId: 'sam', date: TODAY }, { serviceId: 'color' })).toBeNull();
    expect(next({ staffId: 'ghost' }, { serviceId: 'cut' })).toBeNull();
  });

  it('takes any person for a named day, unless the choice is required', () => {
    const f = { serviceId: 'cut' };
    expect(next({ date: TODAY }, f)).toEqual({ step: 'staff', staffId: null });
    expect(next({}, f)).toBeNull();
    expect(next({ date: TODAY }, f, 'required')).toBeNull();
  });

  it('goes to the day, only inside the booking window', () => {
    const f = { serviceId: 'cut' };
    expect(next({ date: '2026-12-29' }, f, 'hidden')).toEqual({
      step: 'day',
      date: '2026-12-29',
    });
    expect(next({ date: '2026-12-23' }, f, 'hidden')).toBeNull();
    expect(next({ date: '2027-03-01' }, f, 'hidden')).toBeNull();
    expect(next({ date: '2026-12-29' }, f, 'hidden', '2026-12-29')).toBeNull();
    expect(weekOf('2026-12-29', TODAY)).toBe(0);
    expect(weekOf('2027-01-01', TODAY)).toBe(1);
  });

  it("reads the day in the branch's time zone", () => {
    const now = new Date('2026-12-24T21:00:00Z');
    const today = todayInZone('Pacific/Auckland', now);
    expect(today).toBe('2026-12-25');
    const w = want({ serviceId: 'cut', date: '2026-12-24' });
    const f = flow({ serviceId: 'cut' });
    expect(nextAutoAnswer(page('hidden'), f, null, w, today)).toBeNull();
    const slots = [{ startsAt: '2026-12-28T20:00:00Z', localMinute: 540, available: true }];
    expect(daysWithTimes(slots, 'Pacific/Auckland')).toEqual(['2026-12-29']);
  });
});

const slot = (minute: number, available = true): PublicSlot => ({
  startsAt: `2026-12-29T${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00Z`,
  localMinute: minute,
  available,
});
const day = [540, 600, 719, 720, 840, 900, 960, 1019, 1020].map((m) => slot(m));
const minutes = (view: ReturnType<typeof timesView>) =>
  'slots' in view ? view.slots.map((s) => s.localMinute) : [];

describe('timesView', () => {
  it('splits the day at noon and 17:00', () => {
    expect(minutes(timesView(day, want({ part: 'morning' })))).toEqual([540, 600, 719]);
    expect(minutes(timesView(day, want({ part: 'afternoon' })))).toEqual([
      720, 840, 900, 960, 1019,
    ]);
    expect(minutes(timesView(day, want({ part: 'evening' })))).toEqual([1020]);
    expect(timesView([slot(600), slot(1100, false)], want({ part: 'evening' })).kind).toBe(
      'partEmpty',
    );
  });

  it('confirms a free time, else offers the 6 closest in order', () => {
    expect(timesView(day, want({ minute: 900 }))).toMatchObject({ kind: 'timeFree' });
    const taken = timesView([...day, slot(930, false)], want({ minute: 930, part: 'morning' }));
    expect(taken.kind).toBe('timeTaken');
    expect(minutes(taken)).toEqual([720, 840, 900, 960, 1019, 1020]);
    expect(timesView(day, NOTHING_WANTED).kind).toBe('all');
  });
});

describe('new details during a booking', () => {
  it('reads the answer and keeps what was not repeated', () => {
    const answer = { service_id: null, staff_id: null, date: null, part: null, time: '15:30' };
    expect(wantedFromAnswer(answer).minute).toBe(930);
    expect(mergeWanted(want({ date: TODAY, part: 'evening' }), wantedFromAnswer(answer))).toEqual(
      want({ date: TODAY, minute: 930 }),
    );
  });

  it('goes back only as far as the change needs', () => {
    const empty = { flow: flow({}), date: null, localMinute: null };
    const service = { ...empty, flow: flow({ serviceId: 'cut' }) };
    const staff = { ...empty, flow: flow({ serviceId: 'cut', staffId: 'sam', staffChosen: true }) };
    const dated = { ...staff, date: '2026-12-29' };
    const before = [empty, service, staff];
    expect(rewindIndex(dated, before, want({ date: '2026-12-30' }))).toBe(2);
    expect(rewindIndex(dated, before, want({ serviceId: 'color' }))).toBe(0);
    expect(rewindIndex(dated, before, want({ staffId: 'ann', date: '2026-12-30' }))).toBe(1);
    expect(rewindIndex(dated, before, want({ serviceId: 'cut', date: '2026-12-29' }))).toBeNull();
  });
});

describe('bookingContext', () => {
  it('sends what is chosen, or else what was named, as HH:MM', () => {
    expect(
      bookingContext({
        flow: flow({ serviceId: 'cut' }),
        date: null,
        localMinute: null,
        wanted: want({ staffId: 'sam', date: '2026-12-25', minute: 545 }),
      }),
    ).toEqual({ service_id: 'cut', staff_id: 'sam', date: '2026-12-25', time: '09:05' });
  });
});
