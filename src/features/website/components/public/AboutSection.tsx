import { StyleSheet, View } from 'react-native';

import { theme } from '@/lib/theme';

import { SectionShell } from './SectionShell';
import { WText } from './WText';

export function AboutSection({ title, body }: { title: string; body: string }) {
  return (
    <SectionShell title={title}>
      <View style={styles.body}>
        {body
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p, i) => (
            <WText key={i} variant="paragraph" color="textSecondary">
              {p}
            </WText>
          ))}
      </View>
    </SectionShell>
  );
}

const styles = StyleSheet.create({ body: { gap: theme.spacing[16] } });
