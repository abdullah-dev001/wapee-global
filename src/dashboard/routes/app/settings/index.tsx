import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import Bell from 'lucide-react-native/icons/bell';
import BellRing from 'lucide-react-native/icons/bell-ring';
import Building2 from 'lucide-react-native/icons/building-complex';
import CalendarCheck from 'lucide-react-native/icons/calendar-check';
import ChartNoAxesCombined from 'lucide-react-native/icons/chart-no-axes-combined';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ClipboardSignature from 'lucide-react-native/icons/clipboard-pen-line';
import Coins from 'lucide-react-native/icons/coins';
import CreditCard from 'lucide-react-native/icons/credit-card';
import Inbox from 'lucide-react-native/icons/inbox';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Trash2 from 'lucide-react-native/icons/trash';
import MessageSquareText from 'lucide-react-native/icons/message-square-text';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import UserRound from 'lucide-react-native/icons/user-round';

import { PageContainer, Screen } from '@/components/layout';
import { LegalLinks } from '@/components/shared/LegalLinks';
import { Badge, Card, Text } from '@/components/ui';
import { launch } from '@/config/launch';
import { RouteGuard } from '@/features/auth';
import { useNewMessageCount } from '@/features/booking-chat/admin/api/useChatMessages';
import { usePublicPricing } from '@/features/plans/api/usePublicPricing';
import { useCurrentScope, useFeatureFlag, usePermission } from '@/lib/permissions';
import { theme } from '@/lib/theme';

import type { LucideIcon } from 'lucide-react-native';

/**
 * Settings hub.
 *
 * Only Booking exists so far; business, tax, branches and billing arrive in later
 * phases. It is a list rather than tabs because the sections are unrelated and
 * each is a screen in its own right.
 */
type HubItem = {
  route:
    | '/settings/booking'
    | '/settings/booking-chat'
    | '/settings/notifications'
    | '/settings/sms-credits'
    | '/settings/messages'
    | '/settings/my-notifications'
    | '/settings/billing'
    | '/settings/roles'
    | '/settings/branches'
    | '/settings/location'
    | '/settings/advanced-reports'
    | '/settings/forms'
    | '/settings/data-requests'
    | '/settings/delete-business'
    | '/settings/account';
  icon: LucideIcon;
  title: string;
  subtitle: string;
  badge?: string;
};

function HubCard({ item, onPress }: { item: HubItem; onPress: () => void }) {
  const Icon = item.icon;
  return (
    <Card onPress={onPress}>
      <View style={styles.row}>
        <Icon
          size={theme.iconSize.lg}
          strokeWidth={theme.iconStroke}
          color={theme.colors.primary}
        />
        <View style={styles.rowText}>
          <Text variant="cardTitle" color="textPrimary">
            {item.title}
          </Text>
          <Text variant="helper" color="textSecondary">
            {item.subtitle}
          </Text>
        </View>
        {item.badge ? <Badge tone="primary">{item.badge}</Badge> : null}
        <ChevronRight
          size={theme.iconSize.md}
          strokeWidth={theme.iconStroke}
          color={theme.colors.textMuted}
        />
      </View>
    </Card>
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const canEditBooking = usePermission('settings.booking');
  const canSeeCredits = usePermission('sms.send');
  const canSeeBilling = usePermission('settings.billing');
  const canRoles = usePermission('roles.manage');
  const canBranches = usePermission('settings.business');
  const canAdvanced = usePermission('reports.view_advanced');
  const canForms = usePermission('forms.manage');
  const canRequests = usePermission('clients.export');
  const canEraseBusiness = usePermission('clients.erase');
  const formsOn = useFeatureFlag('forms_consent');
  const customRoles = useFeatureFlag('custom_roles');
  const multiBranch = useFeatureFlag('multi_branch');
  const advancedReports = useFeatureFlag('advanced_reports');

  const chatOn = useFeatureFlag('booking_chat');
  // Without the add-on the card still shows while it is on sale; the screen then offers it.
  const chatForSale = usePublicPricing().data?.addons.some((a) => a.key === 'booking_chat');
  const showChat = canEditBooking.allowed && (chatOn.enabled || Boolean(chatForSale));
  const { businessId } = useCurrentScope();
  const newMessages =
    useNewMessageCount(canEditBooking.allowed && chatOn.enabled ? businessId : null).data ?? 0;

  // Each card appears only for a member who may open it (RLS is the real boundary).
  const items: HubItem[] = [
    {
      route: '/settings/booking',
      icon: CalendarCheck,
      title: t('bookingSettings.title'),
      subtitle: canEditBooking.allowed
        ? t('bookingSettings.subtitle')
        : t('bookingSettings.readOnly'),
    },
    ...(showChat
      ? [
          {
            route: '/settings/booking-chat' as const,
            icon: MessageCircle,
            title: t('bookingChatAdmin.title'),
            subtitle: t('bookingChatAdmin.hubSubtitle'),
            badge: newMessages ? t('bookingChatAdmin.newBadge', { count: newMessages }) : undefined,
          },
        ]
      : []),
    ...(canEditBooking.allowed
      ? [
          {
            route: '/settings/notifications' as const,
            icon: Bell,
            title: t('notifications.hub.settingsTitle'),
            subtitle: t('notifications.hub.settingsSubtitle'),
          },
          {
            route: '/settings/messages' as const,
            icon: MessageSquareText,
            title: t('notifications.hub.logTitle'),
            subtitle: t('notifications.hub.logSubtitle'),
          },
        ]
      : []),
    ...(launch.sms && canSeeCredits.allowed
      ? [
          {
            route: '/settings/sms-credits' as const,
            icon: Coins,
            title: t('notifications.hub.creditsTitle'),
            subtitle: t('notifications.hub.creditsSubtitle'),
          },
        ]
      : []),
    ...(canSeeBilling.allowed
      ? [
          {
            route: '/settings/billing' as const,
            icon: CreditCard,
            title: t('plans.hub.billingTitle'),
            subtitle: t('plans.hub.billingSubtitle'),
          },
        ]
      : []),
    // Plan features appear only when the plan has them AND the person may use them.
    ...(canRoles.allowed && customRoles.enabled
      ? [
          {
            route: '/settings/roles' as const,
            icon: ShieldCheck,
            title: t('roles.hubTitle'),
            subtitle: t('roles.hubSubtitle'),
          },
        ]
      : []),
    ...(canBranches.allowed && multiBranch.enabled
      ? [
          {
            route: '/settings/branches' as const,
            icon: Building2,
            title: t('branches.hubTitle'),
            subtitle: t('branches.hubSubtitle'),
          },
        ]
      : []),
    // One location (Solo / Team): edit it here; the multi-location tools above need multi_branch.
    ...(canBranches.allowed && !multiBranch.enabled
      ? [
          {
            route: '/settings/location' as const,
            icon: Building2,
            title: t('branches.location.hubTitle'),
            subtitle: t('branches.location.hubSubtitle'),
          },
        ]
      : []),
    ...(canForms.allowed && formsOn.enabled
      ? [
          {
            route: '/settings/forms' as const,
            icon: ClipboardSignature,
            title: t('forms.hubTitle'),
            subtitle: t('forms.hubSubtitle'),
          },
        ]
      : []),
    ...(canAdvanced.allowed && advancedReports.enabled
      ? [
          {
            route: '/settings/advanced-reports' as const,
            icon: ChartNoAxesCombined,
            title: t('advReports.hubTitle'),
            subtitle: t('advReports.hubSubtitle'),
          },
        ]
      : []),
    ...(canRequests.allowed
      ? [
          {
            route: '/settings/data-requests' as const,
            icon: Inbox,
            title: t('dataRights.hub.requestsTitle'),
            subtitle: t('dataRights.hub.requestsSubtitle'),
          },
        ]
      : []),
    ...(canEraseBusiness.allowed
      ? [
          {
            route: '/settings/delete-business' as const,
            icon: Trash2,
            title: t('dataRights.hub.deleteTitle'),
            subtitle: t('dataRights.hub.deleteSubtitle'),
          },
        ]
      : []),
    {
      route: '/settings/my-notifications',
      icon: BellRing,
      title: t('notifications.hub.myTitle'),
      subtitle: t('notifications.hub.mySubtitle'),
    },
    {
      route: '/settings/account',
      icon: UserRound,
      title: t('account.title'),
      subtitle: t('account.hubSubtitle'),
    },
  ];

  return (
    <RouteGuard>
      <Screen edges={['top']}>
        <PageContainer title={t('nav.settings')}>
          <View style={styles.list}>
            {items.map((item) => (
              <HubCard key={item.route} item={item} onPress={() => router.push(item.route)} />
            ))}
          </View>
          <LegalLinks />
        </PageContainer>
      </Screen>
    </RouteGuard>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: theme.spacing[12],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[14],
    minHeight: theme.layout.minTouchTarget,
  },
  rowText: {
    flex: 1,
    gap: theme.spacing[2],
  },
});
