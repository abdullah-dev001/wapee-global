import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { PageContainer, Screen } from '@/components/layout';
import { usePagePadding } from '@/components/layout/usePagePadding';
import { Dialog, Tabs } from '@/components/ui';
import { useCurrentScope } from '@/lib/permissions';
import { theme } from '@/lib/theme';

import { useChatAiStatus } from '../api/useChatAiStatus';
import { useNewMessageCount } from '../api/useChatMessages';
import { useSettingsDraft } from '../draftStore';
import { ADMIN_TABS, parseTab, type AdminTab } from '../logic';
import { ChatsTab } from './ChatsTab';
import { MessagesTab } from './MessagesTab';
import { SettingsTab } from './SettingsTab';

/** The owner's Booking chat: settings, messages left and conversations. */
export function BookingChatAdminScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  // A hidden copy of this screen keeps no form, so only one can ever be dirty.
  const focused = useIsFocused();
  const pagePadding = usePagePadding();
  const { businessId, business } = useCurrentScope();
  const ai = useChatAiStatus();
  const asked = parseTab(useLocalSearchParams<{ tab?: string }>().tab);
  // Chats are the assistant's conversations: no tab while it is off.
  const tab = asked === 'chats' && !ai ? 'settings' : asked;
  const newCount = useNewMessageCount(businessId).data ?? 0;
  const zone =
    (business?.branches.find((b) => b.is_primary) ?? business?.branches[0])?.timezone ?? 'UTC';

  const dirty = useSettingsDraft((s) => s.draft !== null);
  /** The tab waiting for "Discard changes". */
  const [leave, setLeave] = useState<AdminTab | null>(null);
  // Remounting the settings form is how "Discard" throws the edits away.
  const [formVersion, setFormVersion] = useState(0);

  const goTo = (next: AdminTab) => router.setParams({ tab: next });
  const onTab = (next: AdminTab) => {
    if (tab === 'settings' && next !== tab && dirty) setLeave(next);
    else goTo(next);
  };

  const discard = () => {
    const next = leave;
    setLeave(null);
    useSettingsDraft.getState().clear();
    setFormVersion((v) => v + 1);
    if (next) goTo(next);
  };

  return (
    <Screen edges={['top']} scroll={false}>
      <PageContainer title={t('bookingChatAdmin.title')} subtitle={t('bookingChatAdmin.subtitle')}>
        <Tabs<AdminTab>
          items={ADMIN_TABS.filter((value) => ai || value !== 'chats').map((value) => ({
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
        {/* Stays mounted on other tabs, so a tab changed by a link keeps the form. */}
        <View style={tab === 'settings' ? styles.fill : styles.hidden}>
          {focused ? <SettingsTab key={`${businessId}-${formVersion}`} /> : null}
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
