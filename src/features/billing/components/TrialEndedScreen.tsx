import { useRouter } from 'expo-router';
import CreditCard from 'lucide-react-native/icons/credit-card';
import Lock from 'lucide-react-native/icons/lock';
import Mail from 'lucide-react-native/icons/mail';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { PageContainer } from '@/components/layout/PageContainer';
import { Screen } from '@/components/layout/Screen';
import { Button, Card, Text } from '@/components/ui';
import { brand } from '@/config/brand';
import { launch } from '@/config/launch';
import { useSignOut } from '@/features/auth/api/useAuthMutations';
import { useCurrentScope, usePermission } from '@/lib/permissions';
import { theme } from '@/lib/theme';

/**
 * Shown when the business is inactive — the 14-day trial ended, or a super admin
 * suspended it (product doc §10, decision 12).
 *
 * The screen is a dead end on purpose: there is no plan self-service yet, so the
 * only ways forward are contacting us or signing out. Settings and billing stay
 * reachable through the sidebar/More, because an owner who cannot see their own
 * billing can never fix this.
 *
 * `business_is_active()` is the real boundary: every operational RLS policy goes
 * through `can()`, so the data is already locked whatever this screen shows.
 */
export function TrialEndedScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { business } = useCurrentScope();
  const signOut = useSignOut();
  const canBilling = usePermission('settings.billing').allowed;

  // Owners can self-serve a plan from here when checkout is on (web/PWA only). Suspended
  // businesses are a support matter, so they still only get "Contact us".
  const showChoosePlan =
    launch.billingCheckout &&
    Platform.OS === 'web' &&
    canBilling &&
    business?.status !== 'suspended';

  const email = `mailto:${brand.supportEmail}?subject=${encodeURIComponent(
    t('billing.locked.emailSubject', { business: business?.name ?? '' }),
  )}`;

  return (
    // `edges={['top']}`: this renders inside the bottom tabs, which already sit in
    // the bottom inset. Keeping the default would pad it twice — a ~48px dead gap
    // on Android with 3-button navigation (CLAUDE.md §4).
    <Screen edges={['top']}>
      <PageContainer maxWidth={theme.layout.dialogMaxWidth}>
        <Card style={styles.card}>
          <View style={styles.iconCircle}>
            <Lock
              size={theme.iconSize.xl}
              strokeWidth={theme.iconStroke}
              color={theme.colors.warning}
            />
          </View>

          <Text variant="dialogTitle" align="center">
            {business?.status === 'active'
              ? t('billing.locked.periodEndedTitle')
              : t('billing.locked.title')}
          </Text>

          <Text variant="paragraph" color="textSecondary" align="center">
            {business?.status === 'suspended'
              ? t('billing.locked.suspended')
              : business?.status === 'active'
                ? t('billing.locked.periodEnded')
                : t('billing.locked.trialEnded')}
          </Text>

          <Text variant="helper" color="textMuted" align="center">
            {t('billing.locked.dataSafe')}
          </Text>

          <View style={styles.actions}>
            {showChoosePlan ? (
              <Button
                fullWidth
                startIcon={CreditCard}
                onPress={() => router.push('/settings/billing')}
              >
                {t('billing.locked.choosePlan')}
              </Button>
            ) : null}

            <Button
              fullWidth
              variant={showChoosePlan ? 'secondary' : 'primary'}
              startIcon={Mail}
              onPress={() => {
                void Linking.openURL(email);
              }}
            >
              {t('billing.locked.contact')}
            </Button>

            <Button
              variant="ghost"
              fullWidth
              loading={signOut.isPending}
              onPress={() => signOut.mutate()}
            >
              {t('nav.logout')}
            </Button>
          </View>
        </Card>
      </PageContainer>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: theme.spacing[12],
    // Breathing room on a phone, where this card is the whole screen.
    marginTop: Platform.OS === 'web' ? theme.spacing[40] : theme.spacing[24],
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.warningLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    alignSelf: 'stretch',
    gap: theme.spacing[8],
    marginTop: theme.spacing[8],
  },
});
