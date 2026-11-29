/**
 * Which date line the billing plan card shows for a Polar plan (pure, tested).
 *
 * Polar's `current_period_end` is the real renewal / trial-end date. The access end
 * (`business_subscriptions.current_period_end`) adds the 7-day payment grace, so it is shown
 * only when a payment has actually failed ("access until"), never as the period end
 * (2026-11-29: a trialing Solo plan showed "period ends Dec 18" next to "free until Dec 11").
 */
export type PolarPlanDates = {
  polarStatus: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  pastDueUntil: string | null;
};

export type PlanDateLine = {
  key: 'pastDue' | 'cancelsOn' | 'trialingThenRenews' | 'renewsOn';
  date: string;
  warning: boolean;
};

export function polarPlanDateLine(plan: PolarPlanDates): PlanDateLine | null {
  if (plan.polarStatus === 'past_due' && plan.pastDueUntil) {
    return { key: 'pastDue', date: plan.pastDueUntil, warning: true };
  }
  if (!plan.currentPeriodEnd) return null;
  if (plan.cancelAtPeriodEnd) {
    return { key: 'cancelsOn', date: plan.currentPeriodEnd, warning: true };
  }
  return {
    key: plan.polarStatus === 'trialing' ? 'trialingThenRenews' : 'renewsOn',
    date: plan.currentPeriodEnd,
    warning: false,
  };
}
