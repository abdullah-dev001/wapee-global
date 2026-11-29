import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Card, Spinner, Text } from '@/components/ui';
import { brand } from '@/config/brand';
import { theme } from '@/lib/theme';

import type { CheckoutWait } from '@/features/billing/checkoutReturn';

/**
 * Shown on the billing screen right after a Polar checkout, while the webhook switches the plan
 * on (`useCheckoutReturn`). "slow" = the bounded wait ran out; the plan still updates on its own.
 */
export function CheckoutReturnNotice({ wait }: { wait: Exclude<CheckoutWait, 'none'> }) {
  const { t } = useTranslation();
  return (
    <Card>
      <View style={styles.row} accessibilityLiveRegion="polite">
        {wait === 'waiting' ? <Spinner size={18} /> : null}
        <View style={styles.grow}>
          <Text variant="bodyStrong">
            {wait === 'waiting'
              ? t('plans.billing.checkout.returnWaiting')
              : t('plans.billing.checkout.returnSlowTitle')}
          </Text>
          {wait === 'slow' ? (
            <Text variant="helper" color="textSecondary">
              {t('plans.billing.checkout.returnSlowBody', { email: brand.supportEmail })}
            </Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing[12] },
  grow: { flex: 1, gap: theme.spacing[4] },
});
