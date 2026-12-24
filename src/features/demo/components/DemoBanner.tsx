import MessageCircle from 'lucide-react-native/icons/message-circle';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/Text';
import { useInteractionState } from '@/components/ui/useInteractionState';
import { brand } from '@/config/brand';
import { focusRing, theme } from '@/lib/theme';

import { demoWhatsAppUrl } from '../demoLogic';
import { type PublicDemo } from '../types';

/**
 * The slim top bar on a sales demo's public website and booking page:
 * "This is a free demo page made for {name} by Wapee. Want it for your business? Message us on
 * WhatsApp". The whole bar opens wa.me with the prefilled text. It is the topmost thing on the
 * page, so it carries the top safe-area inset (the page below is told via `DemoFrame`).
 */
export function DemoBanner({ demo }: { demo: PublicDemo }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { handlers, showHover, showFocusRing } = useInteractionState(false);
  const message = t('demo.banner', { name: demo.businessName, brand: brand.name });
  const action = t('demo.bannerAction');

  const open = () => {
    void Linking.openURL(
      demoWhatsAppUrl(t('demo.whatsappText', { name: demo.businessName })),
    ).catch(() => undefined);
  };

  return (
    <Pressable
      {...handlers}
      onPress={open}
      accessibilityRole="link"
      accessibilityLabel={`${message} ${action}`}
      testID="demo-banner"
      style={[
        styles.bar,
        { paddingTop: insets.top + theme.spacing[8] },
        showHover ? styles.hover : null,
        showFocusRing ? focusRing() : null,
      ]}
    >
      <View style={styles.inner}>
        <Text variant="small" color="textOnPrimary" style={styles.message}>
          {`${message} `}
          <Text variant="small" color="secondary" style={styles.action}>
            {action}
          </Text>
        </Text>
        <MessageCircle
          size={theme.iconSize.sm}
          strokeWidth={theme.iconStroke}
          color={theme.colors.secondary}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: theme.colors.primary,
    paddingBottom: theme.spacing[8],
    paddingHorizontal: theme.layout.pagePaddingMobile,
    minHeight: theme.layout.minTouchTarget,
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[8],
    width: '100%',
    maxWidth: theme.layout.settingsMaxWidth,
    alignSelf: 'center',
  },
  hover: { backgroundColor: theme.colors.primaryHover },
  message: { flex: 1 },
  action: { textDecorationLine: 'underline' },
});
