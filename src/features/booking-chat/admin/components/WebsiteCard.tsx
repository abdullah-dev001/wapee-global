import * as Clipboard from 'expo-clipboard';
import Copy from 'lucide-react-native/icons/copy';
import Mail from 'lucide-react-native/icons/mail';
import { Linking, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Text, useToast } from '@/components/ui';
import { brand } from '@/config/brand';
import { theme } from '@/lib/theme';

import { websiteLines } from '../logic';

const PLATFORMS = ['wordpress', 'wix', 'squarespace', 'shopify', 'other'] as const;

/** How to put the chat button on the business's own website. `enabled` = the SAVED switch. */
export function WebsiteCard({ slug, enabled }: { slug: string; enabled: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { snippet, link } = websiteLines(brand.urls.site, slug);

  const copy = (value: string) =>
    void Clipboard.setStringAsync(value).then(
      () => toast.show({ message: t('bookingChatAdmin.website.copied'), tone: 'success' }),
      () => toast.show({ message: t('bookingChatAdmin.website.copyFailed'), tone: 'error' }),
    );

  const send = () => {
    const subject = encodeURIComponent(t('bookingChatAdmin.website.mailSubject'));
    const body = encodeURIComponent(t('bookingChatAdmin.website.mailBody', { snippet, link }));
    void Linking.openURL(`mailto:?subject=${subject}&body=${body}`).catch(() =>
      toast.show({ message: t('bookingChatAdmin.website.mailFailed'), tone: 'error' }),
    );
  };

  const copyRow = (value: string) => (
    <>
      <View style={styles.code}>
        <Text variant="helper" selectable>
          {value}
        </Text>
      </View>
      <Button variant="secondary" startIcon={Copy} style={styles.start} onPress={() => copy(value)}>
        {t('bookingChatAdmin.website.copy')}
      </Button>
    </>
  );

  return (
    <Card>
      <View style={styles.group}>
        <Text variant="cardTitle">{t('bookingChatAdmin.website.title')}</Text>
        {enabled ? null : (
          <Text variant="helper" color="warningText">
            {t('bookingChatAdmin.website.mustBeOn')}
          </Text>
        )}
        <Text variant="body">{t('bookingChatAdmin.website.intro')}</Text>
        {copyRow(snippet)}
        {PLATFORMS.map((platform) => (
          <Text key={platform} variant="helper" color="textSecondary">
            {t(`bookingChatAdmin.website.steps.${platform}`)}
          </Text>
        ))}
        <Text variant="label">{t('bookingChatAdmin.website.bookTitle')}</Text>
        {copyRow(link)}
        <Button variant="ghost" startIcon={Mail} style={styles.start} onPress={send}>
          {t('bookingChatAdmin.website.send')}
        </Button>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  group: { gap: theme.spacing[10] },
  start: { alignSelf: 'flex-start' },
  code: {
    padding: theme.spacing[12],
    borderRadius: theme.radius.md,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
});
