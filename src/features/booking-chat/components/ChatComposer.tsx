import SendHorizontal from 'lucide-react-native/icons/send-horizontal';
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type TextInputKeyPressEventData,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Text, useInputTextStyle, useInteractionState } from '@/components/ui';
import { type ResolvedWebsiteTheme } from '@/features/website/websiteTheme';
import { focusRing, theme, useBreakpoint } from '@/lib/theme';

const MAX_LENGTH = 500;
const MAX_LINES = 4;
const isWeb = Platform.OS === 'web';

export type ChatComposerProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  waiting: boolean;
  site: ResolvedWebsiteTheme;
};

/** The text box under the conversation. Enter sends; Shift+Enter starts a new line. */
export function ChatComposer({ value, onChange, onSend, waiting, site }: ChatComposerProps) {
  const { t } = useTranslation();
  const { isMobile } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const { handlers, showHover, showFocusRing } = useInteractionState();
  const disabled = waiting || value.trim().length === 0;
  const textStyle = useInputTextStyle();
  const maxHeight = (textStyle.lineHeight ?? theme.spacing[20]) * MAX_LINES + theme.spacing[12] * 2;

  // A web textarea does not grow by itself (and native ones do).
  useEffect(() => {
    if (!isWeb) return;
    const node = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!node?.style) return;
    node.style.height = 'auto';
    const border = theme.borderWidth.hairline * 2;
    node.style.height = `${Math.min(node.scrollHeight + border, maxHeight)}px`;
  }, [value, maxHeight]);

  const onKeyPress = (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    if (!isWeb) return;
    const key = event.nativeEvent as TextInputKeyPressEventData & {
      shiftKey?: boolean;
      isComposing?: boolean;
    };
    // Enter that confirms an input-method candidate is not "send".
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
    event.preventDefault();
    if (!disabled) onSend();
  };

  return (
    <View
      style={[styles.bar, { paddingBottom: theme.spacing[8] + (isMobile ? insets.bottom : 0) }]}
    >
      <View style={styles.row}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChange}
          onKeyPress={onKeyPress}
          onSubmitEditing={isWeb || disabled ? undefined : onSend}
          submitBehavior={isWeb ? undefined : 'submit'}
          returnKeyType="send"
          editable={!waiting}
          multiline
          numberOfLines={isWeb ? 1 : undefined}
          maxLength={MAX_LENGTH}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={t('bookingChat.ai.placeholder')}
          placeholderTextColor={theme.colors.textMuted}
          accessibilityLabel={t('bookingChat.ai.label')}
          style={[
            styles.input,
            textStyle,
            { maxHeight },
            focused ? { borderColor: site.accentText } : null,
          ]}
        />
        <Pressable
          {...handlers}
          onPress={onSend}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={t('bookingChat.ai.send')}
          accessibilityState={{ disabled }}
          style={[
            styles.send,
            { backgroundColor: showHover && !disabled ? site.accentHover : site.accent },
            disabled ? styles.sendDisabled : null,
            showFocusRing ? focusRing() : null,
          ]}
        >
          <SendHorizontal
            size={theme.iconSize.md}
            strokeWidth={theme.iconStroke}
            color={site.onAccent}
          />
        </Pressable>
      </View>
      <Text variant="helper" color="textMuted">
        {t('bookingChat.ai.note')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    gap: theme.spacing[6],
    paddingHorizontal: theme.spacing[12],
    paddingTop: theme.spacing[8],
    backgroundColor: theme.colors.surface,
    borderTopWidth: theme.borderWidth.hairline,
    borderTopColor: theme.colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: theme.spacing[8] },
  input: {
    flex: 1,
    minHeight: theme.layout.minTouchTarget,
    paddingHorizontal: theme.spacing[12],
    paddingVertical: theme.spacing[10],
    color: theme.colors.textPrimary,
    backgroundColor: theme.colors.surface,
    borderWidth: theme.borderWidth.hairline,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    // Without a style Chrome draws its own blue outline, whatever the width.
    outlineStyle: 'solid',
    outlineWidth: 0,
  },
  send: {
    width: theme.layout.minTouchTarget,
    height: theme.layout.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.full,
  },
  sendDisabled: { opacity: 0.5 },
});
