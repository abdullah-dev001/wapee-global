import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { Text } from '@/components/ui';
import { formatAmount } from '@/features/landing/pricingModel';

import { usePublicPricing } from '../api/usePublicPricing';

/**
 * The short description and price line of an add-on, or null for what it does not have. Prices
 * come from `get_public_pricing` (active add-ons only) and show on web only: the native apps never
 * show a purchase UI (store policy, as `launch.billingCheckout`).
 */
export function useAddonInfo(addonKey: string): { about: string | null; price: string | null } {
  const { t, i18n } = useTranslation();
  const pricing = usePublicPricing();
  const addon = pricing.data?.addons.find((a) => a.key === addonKey);
  return {
    about: addonKey === 'booking_chat' ? t('plans.billing.addonAbout.booking_chat') : null,
    price:
      addon && Platform.OS === 'web'
        ? t('plans.billing.addonPrice', {
            monthly: formatAmount(addon.monthlyMinor, addon.currency, i18n.language),
            annual: formatAmount(addon.annualMinor, addon.currency, i18n.language),
          })
        : null,
  };
}

/** Under an add-on's name on the billing screen. */
export function AddonInfo({ addonKey }: { addonKey: string }) {
  const { about, price } = useAddonInfo(addonKey);
  return (
    <>
      {about ? (
        <Text variant="helper" color="textSecondary">
          {about}
        </Text>
      ) : null}
      {price ? (
        <Text variant="helper" color="textSecondary">
          {price}
        </Text>
      ) : null}
    </>
  );
}
