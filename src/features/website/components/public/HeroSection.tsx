import Check from 'lucide-react-native/icons/check';
import { ImageBackground, Platform, StyleSheet, View, type ViewStyle } from 'react-native';

import { theme, useBreakpoint } from '@/lib/theme';

import { AccentButton } from './AccentButton';
import { WEBSITE_MAX_WIDTH } from './SectionShell';
import { WText } from './WText';
import { useWebsiteTheme } from './WebsiteThemeContext';

export type HeroSectionProps = {
  /** Falls back to the business name when the owner left the headline empty. */
  headline: string;
  subheadline: string | null;
  ctaLabel: string;
  heroImageUrl: string | null;
  /** Up to 4 short selling points, shown as chips in a strip right under the hero. */
  highlights?: string[];
};

/**
 * Wide-screen scrim: a left-to-right teal gradient (strong behind the text, light over the photo).
 * Web gets the CSS gradient; native uses RN's `experimental_backgroundImage`.
 */
const GRADIENT_SCRIM: ViewStyle = Platform.select<ViewStyle>({
  web: { backgroundImage: theme.colors.heroScrimGradient } as ViewStyle,
  default: { experimental_backgroundImage: theme.colors.heroScrimGradient },
});

/** Top banner: the brand colour, or a photo under a dark teal scrim, with a Book button. */
export function HeroSection({
  headline,
  subheadline,
  ctaLabel,
  heroImageUrl,
  highlights = [],
}: HeroSectionProps) {
  const { theme: site, bookable, onBook } = useWebsiteTheme();
  const { isMobile } = useBreakpoint();
  const gutter = isMobile ? theme.layout.pagePaddingMobile : theme.layout.pagePadding;
  const onPhoto = Boolean(heroImageUrl);
  // On a photo the text sits on the teal scrim, so it is always white.
  const textColor = onPhoto ? theme.colors.textOnPrimary : site.onAccent;

  const content = (
    <View
      style={[
        styles.inner,
        {
          paddingHorizontal: gutter,
          paddingVertical: isMobile ? theme.spacing[48] : theme.spacing[48] * 2,
        },
        onPhoto && !isMobile ? styles.photoInner : null,
      ]}
    >
      <View style={[styles.copy, onPhoto && !isMobile ? styles.copyNarrow : null]}>
        <WText
          variant={isMobile ? 'headlineMobile' : 'headline'}
          accessibilityRole="header"
          style={{ color: textColor }}
        >
          {headline}
        </WText>
        {subheadline ? (
          <WText variant="paragraph" style={{ color: textColor }}>
            {subheadline}
          </WText>
        ) : null}
        {bookable ? (
          <View style={styles.cta}>
            <AccentButton tone="surface" onPress={onBook}>
              {ctaLabel}
            </AccentButton>
          </View>
        ) : null}
      </View>
    </View>
  );

  // Highlights sit in their own strip between the hero and the next section.
  const strip =
    highlights.length > 0 ? (
      <View style={{ backgroundColor: theme.colors.surface }}>
        <View
          style={[
            styles.inner,
            styles.chips,
            { paddingHorizontal: gutter, paddingVertical: theme.spacing[24] },
          ]}
        >
          {highlights.map((h) => (
            <View
              key={h}
              style={[
                styles.chip,
                { backgroundColor: site.accentLight, borderRadius: site.cardRadius },
              ]}
            >
              <Check
                size={theme.iconSize.md}
                strokeWidth={theme.iconStroke}
                color={site.accentText}
              />
              <WText variant="paragraph" style={{ color: site.accentText }}>
                {h}
              </WText>
            </View>
          ))}
        </View>
      </View>
    ) : null;

  if (heroImageUrl) {
    return (
      <>
        <ImageBackground
          source={{ uri: heroImageUrl }}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        >
          <View style={[styles.scrim, isMobile ? styles.scrimEven : GRADIENT_SCRIM]} />
          {content}
        </ImageBackground>
        {strip}
      </>
    );
  }
  return (
    <>
      <View style={{ backgroundColor: site.accent }}>{content}</View>
      {strip}
    </>
  );
}

const styles = StyleSheet.create({
  inner: {
    width: '100%',
    maxWidth: WEBSITE_MAX_WIDTH,
    alignSelf: 'center',
    gap: theme.spacing[24],
  },
  photoInner: { minHeight: theme.spacing[48] * 10, justifyContent: 'center' },
  copy: { gap: theme.spacing[16] },
  copyNarrow: { maxWidth: theme.spacing[48] * 13 },
  cta: { alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing[12] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing[8],
    paddingHorizontal: theme.spacing[16],
    paddingVertical: theme.spacing[12],
  },
  scrim: { position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 },
  scrimEven: { backgroundColor: theme.colors.heroScrim },
});
