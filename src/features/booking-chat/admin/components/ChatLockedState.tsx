import { useRouter } from 'expo-router';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useTranslation } from 'react-i18next';

import { PageContainer, Screen } from '@/components/layout';
import { EmptyState } from '@/components/ui';
import { NotIncludedState, useAddonInfo } from '@/features/plans/components';
import { usePublicPricing } from '@/features/plans/api/usePublicPricing';
import { usePermission } from '@/lib/permissions';

/** The Booking chat screen of a business without the add-on: what it is, its price, Billing. */
export function ChatLockedState() {
  const { t } = useTranslation();
  const router = useRouter();
  const billing = usePermission('settings.billing');
  const pricing = usePublicPricing();
  const { about, price } = useAddonInfo('booking_chat');
  // Not on sale: nothing to offer, the usual not-included state.
  if (pricing.data && !pricing.data.addons.some((a) => a.key === 'booking_chat')) {
    return <NotIncludedState />;
  }
  return (
    <Screen edges={['top']}>
      <PageContainer fill title={t('bookingChatAdmin.title')}>
        <EmptyState
          icon={MessageCircle}
          title={t('bookingChatAdmin.locked.title')}
          description={[about, price].filter(Boolean).join('\n')}
          action={
            billing.allowed
              ? {
                  children: t('bookingChatAdmin.locked.billing'),
                  onPress: () => router.push('/settings/billing'),
                }
              : undefined
          }
        />
      </PageContainer>
    </Screen>
  );
}
