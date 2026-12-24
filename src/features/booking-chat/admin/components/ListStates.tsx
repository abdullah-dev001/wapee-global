import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Skeleton } from '@/components/ui';
import { theme } from '@/lib/theme';

export function ListSkeleton() {
  return (
    <View style={listStyles.list}>
      {[0, 1, 2].map((n) => (
        <Card key={n}>
          <Skeleton width="40%" height={16} />
          <Skeleton height={14} style={listStyles.line} />
        </Card>
      ))}
    </View>
  );
}

export function LoadMore({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={listStyles.more}>
      <Button variant="secondary" loading={loading} onPress={onPress}>
        {t('bookingChatAdmin.loadMore')}
      </Button>
    </View>
  );
}

export const listStyles = StyleSheet.create({
  list: { gap: theme.spacing[12], paddingBottom: theme.spacing[32] },
  line: { marginTop: theme.spacing[8] },
  more: { alignItems: 'center', paddingVertical: theme.spacing[16] },
});
