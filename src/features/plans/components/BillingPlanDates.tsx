import { useTranslation } from 'react-i18next';

import { Text } from '@/components/ui';
import { trialCountdown } from '@/features/billing/trialCountdown';
import { formatDate, type UtcIso } from '@/lib/time';

import type { MyBillingPlan } from '../api/useMyBilling';
import type { SubscriptionStatus } from '../featureLogic';
import { polarPlanDateLine } from '../planDates';

/** The date line under the current plan: Polar renewal / trial end / grace, or the manual period. */
export function BillingPlanDates({
  polarPlan,
  status,
  trialEndsAt,
  periodEnd,
  zone,
  locale,
}: {
  polarPlan: MyBillingPlan | null;
  status: SubscriptionStatus;
  trialEndsAt: string | null;
  periodEnd: string | null;
  zone: string;
  locale: string;
}) {
  const { t } = useTranslation();
  // A Polar plan: its real renewal date; the grace-period access end only after a failed payment.
  const line = polarPlan && status !== 'suspended' ? polarPlanDateLine(polarPlan) : null;
  if (line) {
    return (
      <Text variant="paragraph" color={line.warning ? 'warning' : 'textSecondary'}>
        {t(`plans.billing.checkout.${line.key}`, {
          date: formatDate(line.date as UtcIso, zone, locale, 'medium'),
        })}
      </Text>
    );
  }
  if (status === 'trialing' && trialEndsAt) {
    const { daysLeft } = trialCountdown(trialEndsAt, status);
    const over = new Date(trialEndsAt) <= new Date();
    return (
      <Text variant="paragraph" color="textSecondary">
        {over
          ? t('plans.billing.trialEnded', {
              date: formatDate(trialEndsAt as UtcIso, zone, locale, 'medium'),
            })
          : t('plans.billing.trialEnds', {
              date: formatDate(trialEndsAt as UtcIso, zone, locale, 'medium'),
              count: daysLeft,
            })}
      </Text>
    );
  }
  if (status === 'active' && periodEnd) {
    const over = new Date(periodEnd) <= new Date();
    return (
      <Text variant="paragraph" color={over ? 'warning' : 'textSecondary'}>
        {t(over ? 'plans.billing.periodEndedPast' : 'plans.billing.periodEnds', {
          date: formatDate(periodEnd as UtcIso, zone, locale, 'medium'),
        })}
      </Text>
    );
  }
  return null;
}
