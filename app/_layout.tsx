import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { OfflineGate } from '@/components/layout/OfflineGate';
import { ServiceWorkerUpdater } from '@/components/layout/ServiceWorkerUpdater';
import { ToastProvider } from '@/components/ui';
import { AdminAccessGate } from '@/features/admin/components/AdminAccessGate';
import { AuthGate } from '@/features/auth/components/AuthGate';
import { SessionProvider } from '@/features/auth/SessionProvider';
import { captureCheckoutReturn } from '@/features/billing/checkoutReturnStore';
import { captureIntentFromUrl } from '@/features/billing/planIntentStore';
import { useTabletOrientation } from '@/lib/device/useTabletOrientation';
import { GestureRoot } from '@/lib/gesture/GestureRoot';
import { applyDirection, i18n } from '@/lib/i18n';
import { KeyboardProvider } from '@/lib/keyboard';
import { queryClient, useAppFocusManager, useOnlineManager } from '@/lib/query';
import { useSupabaseAutoRefresh } from '@/lib/supabase';
import { theme, useAppFonts } from '@/lib/theme';

// A landing plan button's `?plan=…&interval=…`, saved before the router or an auth
// redirect can touch the address. No-op on native.
captureIntentFromUrl();
// Back from a Polar checkout: strip checkout_id and Polar's customer_session_token from the
// address at once (history, screenshots, logs) and remember the return. No-op on native.
captureCheckoutReturn();

// Keep the native splash visible until fonts are ready. No-op on web.
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: theme.duration.base, fade: true });

export default function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts();
  const ready = fontsLoaded || fontError !== null;

  useAppFocusManager();
  useOnlineManager();
  useTabletOrientation();
  useSupabaseAutoRefresh();

  useEffect(() => {
    applyDirection(i18n.language);
  }, []);

  useEffect(() => {
    if (fontError) console.error('[fonts] DM Sans failed to load', fontError);
  }, [fontError]);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureRoot style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <I18nextProvider i18n={i18n}>
            <QueryClientProvider client={queryClient}>
              <ToastProvider>
                <ServiceWorkerUpdater />
                <StatusBar style="dark" />
                <OfflineGate>
                  <SessionProvider>
                    <AdminAccessGate>
                      <AuthGate>
                        <Stack
                          screenOptions={{
                            headerShown: false,
                            contentStyle: { backgroundColor: theme.colors.background },
                          }}
                        />
                      </AuthGate>
                    </AdminAccessGate>
                  </SessionProvider>
                </OfflineGate>
              </ToastProvider>
            </QueryClientProvider>
          </I18nextProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureRoot>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
});
