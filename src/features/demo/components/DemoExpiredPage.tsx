import Head from 'expo-router/head';
import Clock from 'lucide-react-native/icons/clock';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useTranslation } from 'react-i18next';
import { Linking, Platform } from 'react-native';

import { PageContainer } from '@/components/layout/PageContainer';
import { Screen } from '@/components/layout/Screen';
import { EmptyState } from '@/components/ui';
import { brand } from '@/config/brand';

import { demoWhatsAppUrl } from '../demoLogic';

/** "This demo page has expired" with the same WhatsApp link as the banner. Never indexed. */
export function DemoExpiredPage({ businessName }: { businessName: string }) {
  const { t } = useTranslation();
  const open = () => {
    void Linking.openURL(demoWhatsAppUrl(t('demo.whatsappText', { name: businessName }))).catch(
      () => undefined,
    );
  };
  return (
    <Screen>
      {Platform.OS === 'web' ? (
        <Head>
          <title>{t('demo.expiredTitle')}</title>
          <meta name="robots" content="noindex, nofollow" />
        </Head>
      ) : null}
      <PageContainer fill>
        <EmptyState
          icon={Clock}
          title={t('demo.expiredTitle')}
          description={t('demo.expiredBody', { name: businessName, brand: brand.name })}
          action={{ children: t('demo.bannerAction'), onPress: open, startIcon: MessageCircle }}
        />
      </PageContainer>
    </Screen>
  );
}
