import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { PageContainer, Screen } from '@/components/layout';
import { usePagePadding } from '@/components/layout/usePagePadding';
import { Dialog, Tabs } from '@/components/ui';
import { useCurrentScope } from '@/lib/permissions';
import { theme } from '@/lib/theme';

import { useNewMessageCount } from '../api/useChatMessages';
import { ADMIN_TABS, parseTab, type AdminTab } from '../logic';
import { ChatsTab } from './ChatsTab';
import { MessagesTab } from './MessagesTab';
import { SettingsTab } from './SettingsTab';

type Leave = { run: () => void };

/** The owner's Booking chat: settings, messages left and conversations. */
export function BookingChatAdminScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const pagePadding = usePagePadding();
  const { businessId, business } = useCurrentScope();
  const tab = parseTab(useLocalSearchParams<{ tab?: string }>().tab);
  const newCount = useNewMessageCount(businessId).data ?? 0;
  const zone =
    (business?.branches.find((b) => b.is_primary) ?? business?.branches[0])?.timezone ?? 'UTC';

  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState<Leave | null>(null);
  // Remounting the settings form is how "Discard" throws the edits away.
  const [formVersion, setFormVersion] = useState(0);

  usePreventRemove(dirty, ({ data }) => {
    setLeave({ run: () => navigation.dispatch(data.action) });
  });

  // Reload and closing the browser tab are outside the navigator.
  useEffect(() => {
    if (Platform.OS !== 'web' || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const goTo = (next: AdminTab) => router.setParams({ tab: next });
  const onTab = (next: AdminTab) => {
    if (tab === 'settings' && next !== tab && dirty) setLeave({ run: () => goTo(next) });
    else goTo(next);
  };

  const discard = () => {
    const next = leave;
    setLeave(null);
    setDirty(false);
    setFormVersion((v) => v + 1);
    // After the re-render, so the leave guard is already off.
    if (next) setTimeout(next.run, 0);
  };

  return (
    <Screen edges={['top']} scroll={false}>
      <PageContainer title={t('bookingChatAdmin.title')} subtitle={t('bookingChatAdmin.subtitle')}>
        <Tabs<AdminTab>
          items={ADMIN_TABS.map((value) => ({
            value,
            label:
              value === 'messages' && newCount > 0
                ? t('bookingChatAdmin.tabs.messagesNew', { count: newCount })
                : t(`bookingChatAdmin.tabs.${value}`),
          }))}
          value={tab}
          onChange={onTab}
        />
      </PageContainer>

      <View style={[styles.body, { paddingHorizontal: pagePadding }]}>
        {/* Stays mounted, so a tab changed by a link never drops unsaved edits. */}
        <View style={tab === 'settings' ? styles.fill : styles.hidden}>
          <SettingsTab key={`${businessId}-${formVersion}`} onDirtyChange={setDirty} />
        </View>
        {tab === 'messages' ? (
          <MessagesTab key={businessId} businessId={businessId} zone={zone} />
        ) : null}
        {tab === 'chats' ? <ChatsTab key={businessId} businessId={businessId} zone={zone} /> : null}
      </View>

      <Dialog
        open={Boolean(leave)}
        onClose={() => setLeave(null)}
        title={t('bookingChatAdmin.unsaved.title')}
        message={t('bookingChatAdmin.unsaved.message')}
        cancelLabel={t('bookingChatAdmin.unsaved.keep')}
        confirm={{
          label: t('bookingChatAdmin.unsaved.discard'),
          variant: 'danger',
          onPress: discard,
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, marginTop: theme.spacing[12] },
  fill: { flex: 1 },
  hidden: { display: 'none' },
});
