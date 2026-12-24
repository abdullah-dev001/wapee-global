import { usePathname } from 'expo-router';
import Lock from 'lucide-react-native/icons/lock';
import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { PageContainer } from '@/components/layout/PageContainer';
import { Screen } from '@/components/layout/Screen';
import { EmptyState, Skeleton } from '@/components/ui';
import { NotIncludedState } from '@/features/plans/components/NotIncludedState';
import { ActiveBusinessGate } from '@/features/billing/components/ActiveBusinessGate';
import { useVisibleNav } from '@/lib/permissions';
import { theme } from '@/lib/theme';

/**
 * Guards one `(app)` screen, in two steps:
 *
 * 1. **Business active?** An ended trial locks everything except settings and
 *    billing (`ActiveBusinessGate`).
 * 2. **Permission held?** Blocks a route the member may not open, including one
 *    typed straight into the address bar or restored from history. Hiding the
 *    menu item is not enough (CLAUDE.md §4, §7).
 *
 * Both render a screen rather than redirecting, so the URL stays put and the
 * back button still works. The data behind the screen is protected by RLS either
 * way; this only avoids a wall of failed queries.
 */
export function RouteGuard({ children }: { children: ReactNode }) {
  return (
    <ActiveBusinessGate>
      <PermissionGuard>{children}</PermissionGuard>
    </ActiveBusinessGate>
  );
}

function PermissionGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isRouteAllowed, isRouteBlockedByPlan, isPending } = useVisibleNav();

  // Wait for the permission set: denying first and allowing a frame later would
  // flash "no access" on every cold start.
  if (isPending) return <RouteGuardSkeleton />;

  if (!isRouteAllowed(pathname)) {
    return isRouteBlockedByPlan(pathname) ? <NotIncludedState /> : <NoAccessScreen />;
  }

  return <>{children}</>;
}

function RouteGuardSkeleton() {
  return (
    <Screen edges={['top']}>
      <PageContainer>
        <View style={styles.skeleton}>
          <Skeleton width="55%" height={28} />
          <Skeleton height={72} />
          <Skeleton height={72} />
          <Skeleton height={72} />
        </View>
      </PageContainer>
    </Screen>
  );
}

function NoAccessScreen() {
  const { t } = useTranslation();
  return (
    <Screen edges={['top']}>
      <PageContainer>
        <EmptyState
          icon={Lock}
          title={t('permissions.noAccess.title')}
          description={t('permissions.noAccess.description')}
        />
      </PageContainer>
    </Screen>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    gap: theme.spacing[12],
  },
});
