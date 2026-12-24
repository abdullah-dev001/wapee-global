import * as Clipboard from 'expo-clipboard';
import Copy from 'lucide-react-native/icons/copy';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button, Text, useToast } from '@/components/ui';
import { findDialCode } from '@/config/dialCodes';
import { useClient } from '@/features/clients/api/useClients';
import { useCurrentScope, usePermission } from '@/lib/permissions';
import { theme } from '@/lib/theme';
import { type IanaTimeZone } from '@/lib/time';

import { useResendManageLink } from '../api/useResendManageLink';
import { type AppointmentRow } from '../types';
import {
  buildWhatsappMessage,
  normaliseWhatsappNumber,
  whatsappKindsFor,
  whatsappSendUrl,
  type WhatsappKind,
  type WhatsappTranslate,
} from '../whatsapp';

type Props = { appointment: AppointmentRow; timeZone: IanaTimeZone };

/**
 * "WhatsApp" in the appointment drawer: confirmation / reminder / manage link, each opened as a
 * wa.me link in the business's own WhatsApp, or copied. Hidden without `clients.view_contact`
 * (the DB blanks the phone anyway) and for cancelled / finished bookings.
 *
 * The manage link is made ONCE, when the options open (a click that later opens wa.me or
 * copies must stay synchronous, or browsers block the new tab / clipboard). Making it revokes
 * the previous link, so it is not made just by viewing the drawer. Mount with
 * `key={appointment.id}` so another appointment starts fresh.
 */
export function AppointmentWhatsappAction({ appointment, timeZone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const { businessId, business } = useCurrentScope();
  const canContact = usePermission('clients.view_contact', appointment.branchId);
  const canEdit = usePermission('appointments.edit', appointment.branchId);
  const client = useClient(businessId, appointment.clientId, { enabled: canContact.allowed });
  const manageLink = useResendManageLink();
  const [expanded, setExpanded] = useState(false);

  const kinds = whatsappKindsFor(appointment.status);
  if (!canContact.allowed || kinds.length === 0 || client.isError || !client.data) return null;

  const branch = business?.branches.find((entry) => entry.id === appointment.branchId);
  const dialCode = findDialCode(branch?.country_code)?.dialCode ?? null;
  const rawPhone = client.data.phoneE164;
  const digits = normaliseWhatsappNumber(rawPhone, dialCode);
  // Making a link needs appointments.edit (checked again on the server).
  const link = manageLink.data?.manageUrl ?? null;
  const shownKinds = kinds.filter((kind) => kind !== 'manageLink' || canEdit.allowed);

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (!next || !digits || !canEdit.allowed || manageLink.data || manageLink.isPending) return;
    // The server refuses a link once the booking has ended; do not even ask.
    if (new Date(appointment.endsAt).getTime() <= Date.now()) return;
    manageLink.mutate(appointment.id, {
      onSuccess: (result) => {
        if (!result.manageUrl)
          toast.show({ message: t('appointments.whatsapp.linkFailed'), tone: 'error' });
      },
      onError: () => toast.show({ message: t('appointments.whatsapp.linkFailed'), tone: 'error' }),
    });
  };

  const messageFor = (kind: WhatsappKind) =>
    buildWhatsappMessage(
      kind,
      {
        clientName: appointment.clientName,
        businessName: business?.name ?? '',
        serviceNames: [appointment.serviceName],
        staffName: appointment.staffName,
        startsAt: appointment.startsAt,
        timeZone,
        manageLink: link,
      },
      // Typed `t` rejects a union key + dynamic values; same cast as InvoicePrintScreen.
      t as unknown as WhatsappTranslate,
    );

  const send = (kind: WhatsappKind) => {
    if (!digits) return;
    void Linking.openURL(whatsappSendUrl(digits, messageFor(kind))).catch(() =>
      toast.show({ message: t('appointments.detail.openFailed'), tone: 'error' }),
    );
  };
  const copy = (kind: WhatsappKind) => {
    void Clipboard.setStringAsync(messageFor(kind)).then(() =>
      toast.show({ message: t('appointments.whatsapp.copied'), tone: 'success' }),
    );
  };

  const hint = !rawPhone
    ? t('appointments.whatsapp.noPhone')
    : !digits
      ? t('appointments.whatsapp.invalidPhone')
      : null;

  return (
    <View style={styles.block}>
      <Button variant="secondary" startIcon={MessageCircle} onPress={toggle}>
        {t('appointments.whatsapp.open')}
      </Button>
      {expanded ? (
        <View style={styles.options}>
          {hint ? (
            <Text variant="helper" color="textSecondary">
              {hint}
            </Text>
          ) : null}
          {shownKinds.map((kind) => {
            // The manage-link message is pointless without the link.
            const needsLink = kind === 'manageLink';
            const disabled = !digits || (needsLink && !link && !manageLink.isPending);
            const loading = Boolean(digits) && manageLink.isPending;
            return (
              <View key={kind} style={styles.optionRow}>
                <Button
                  variant="ghost"
                  onPress={() => send(kind)}
                  disabled={disabled}
                  loading={loading}
                  style={styles.optionButton}
                >
                  {t(`appointments.whatsapp.${kind}`)}
                </Button>
                <Pressable
                  onPress={() => copy(kind)}
                  disabled={disabled || loading}
                  accessibilityRole="button"
                  accessibilityLabel={t('appointments.whatsapp.copyMessageFor', {
                    option: t(`appointments.whatsapp.${kind}`),
                  })}
                  accessibilityState={{ disabled: disabled || loading }}
                  style={[styles.iconButton, (disabled || loading) && styles.disabled]}
                >
                  <Copy
                    size={theme.iconSize.md}
                    strokeWidth={theme.iconStroke}
                    color={theme.colors.primary}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: theme.spacing[8] },
  options: { gap: theme.spacing[4] },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing[4] },
  optionButton: { flex: 1, minWidth: 0, justifyContent: 'flex-start' },
  iconButton: {
    width: theme.layout.minTouchTarget,
    height: theme.layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
  },
  disabled: { opacity: theme.opacity.disabled },
});
