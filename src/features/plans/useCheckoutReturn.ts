import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useToast } from '@/components/ui';
import {
  CHECKOUT_POLL_MS,
  CHECKOUT_WAIT_MS,
  checkoutWait,
  purchaseApplied,
  type CheckoutWait,
} from '@/features/billing/checkoutReturn';
import {
  clearCheckoutReturn,
  readCheckoutPurchase,
  readCheckoutReturn,
} from '@/features/billing/checkoutReturnStore';

import { billingKeys } from './api/useBilling';
import { invalidateMyFeatures, planUsageKeys } from './api/useMyFeatures';
import { useMyBilling } from './api/useMyBilling';

/**
 * The billing state for the Owner billing screen, plus the wait after a Polar checkout
 * (`checkoutReturn.ts`): while `wait === 'waiting'` it refetches every CHECKOUT_POLL_MS until
 * the bought plan / add-on shows up, then refreshes the plan card and toasts. After
 * CHECKOUT_WAIT_MS it stops polling and reports `slow`. Bounded on purpose: no Realtime, and no
 * open-ended polling (refetch-on-focus still applies afterwards).
 */
export function useCheckoutReturn(businessId: string | null): {
  billing: ReturnType<typeof useMyBilling>;
  wait: CheckoutWait;
} {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const params = useLocalSearchParams<{
    checkout?: string;
    checkout_id?: string;
    customer_session_token?: string;
  }>();
  const [returnedAt] = useState(() => readCheckoutReturn());
  const [purchase] = useState(() => readCheckoutPurchase());
  const [now, setNow] = useState(() => Date.now());

  const billing = useMyBilling(businessId, {
    refetchInterval: (data) =>
      checkoutWait(returnedAt, data ? purchaseApplied(purchase, data) : false, Date.now()) ===
      'waiting'
        ? CHECKOUT_POLL_MS
        : false,
  });
  const applied = billing.data ? purchaseApplied(purchase, billing.data) : false;
  const wait = checkoutWait(returnedAt, applied, now);

  // Expo Router keeps the address it started with, so the module-load replaceState alone does
  // not stick: drop Polar's checkout id and customer session token through the router too.
  const hasReturnParams = Boolean(
    params.checkout || params.checkout_id || params.customer_session_token,
  );
  useEffect(() => {
    if (hasReturnParams) {
      router.setParams({
        checkout: undefined,
        checkout_id: undefined,
        customer_session_token: undefined,
      });
    }
  }, [hasReturnParams, router]);

  // Flip "waiting" to "slow" when the wait runs out (nothing else re-renders then).
  useEffect(() => {
    if (returnedAt === null || applied) return;
    const left = returnedAt + CHECKOUT_WAIT_MS - Date.now();
    if (left <= 0) return;
    const id = setTimeout(() => setNow(Date.now()), left + 50);
    return () => clearTimeout(id);
  }, [returnedAt, applied]);

  // Done: forget the return, refresh everything the plan drives, tell the owner once.
  const announced = useRef(false);
  useEffect(() => {
    if (returnedAt === null || !applied || announced.current || !businessId) return;
    announced.current = true;
    clearCheckoutReturn();
    void invalidateMyFeatures(queryClient, businessId);
    void queryClient.invalidateQueries({ queryKey: planUsageKeys.business(businessId) });
    void queryClient.invalidateQueries({ queryKey: billingKeys.business(businessId) });
    toast.show({ message: t('plans.billing.checkout.returnDone'), tone: 'success' });
  }, [returnedAt, applied, businessId, queryClient, toast, t]);

  return { billing, wait };
}
