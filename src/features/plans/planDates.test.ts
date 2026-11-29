import { describe, expect, it } from 'vitest';

import { polarPlanDateLine, type PolarPlanDates } from './planDates';

const PERIOD_END = '2026-12-11T23:06:38Z';
const GRACE_END = '2026-12-18T23:06:38Z';

const plan = (over: Partial<PolarPlanDates> = {}): PolarPlanDates => ({
  polarStatus: 'active',
  cancelAtPeriodEnd: false,
  currentPeriodEnd: PERIOD_END,
  pastDueUntil: null,
  ...over,
});

describe('polarPlanDateLine', () => {
  it('trialing: the real trial end (not the grace end)', () => {
    expect(polarPlanDateLine(plan({ polarStatus: 'trialing' }))).toEqual({
      key: 'trialingThenRenews',
      date: PERIOD_END,
      warning: false,
    });
  });

  it('active: the renewal date', () => {
    expect(polarPlanDateLine(plan())).toEqual({
      key: 'renewsOn',
      date: PERIOD_END,
      warning: false,
    });
  });

  it('cancel scheduled: ends at the period end', () => {
    expect(polarPlanDateLine(plan({ cancelAtPeriodEnd: true }))).toEqual({
      key: 'cancelsOn',
      date: PERIOD_END,
      warning: true,
    });
  });

  it('payment failed: only now the grace end, as "access until"', () => {
    expect(polarPlanDateLine(plan({ polarStatus: 'past_due', pastDueUntil: GRACE_END }))).toEqual({
      key: 'pastDue',
      date: GRACE_END,
      warning: true,
    });
  });

  it('no period end and not past due: nothing to show', () => {
    expect(polarPlanDateLine(plan({ currentPeriodEnd: null }))).toBeNull();
  });
});
