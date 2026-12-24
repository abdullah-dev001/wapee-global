import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { FormField } from '@/components/shared';
import { PhoneInput } from '@/components/shared/PhoneInput';
import { Button, Card, ErrorState, Skeleton, Text, Toggle, useToast } from '@/components/ui';
import { useBranchesBookable } from '@/features/booking-settings/api';
import { bookingLinkIsLive } from '@/features/booking-settings/bookingWarnings';
import { useRevealField } from '@/hooks/useRevealField';
import { useCurrentScope } from '@/lib/permissions';
import { theme } from '@/lib/theme';

import {
  SaveChatSettingsError,
  useChatSettings,
  useChatUsage,
  useSaveChatSettings,
} from '../api/useChatSettings';
import { fieldForCode, firstInvalidField, GREETING_MAX, monthlyChatLimit } from '../logic';
import { chatSettingsSchema, type ChatSettingsValues } from '../settingsForm.schema';
import { FaqEditor } from './FaqEditor';

type Props = { onDirtyChange: (dirty: boolean) => void };

export function SettingsTab({ onDirtyChange }: Props) {
  const { t } = useTranslation();
  const { businessId } = useCurrentScope();
  const settings = useChatSettings(businessId);

  if (settings.data) return <SettingsForm saved={settings.data} onDirtyChange={onDirtyChange} />;
  if (settings.isError) {
    return (
      <ErrorState
        title={t('bookingChatAdmin.settings.loadError')}
        onRetry={() => void settings.refetch()}
        retryLabel={t('actions.retry')}
      />
    );
  }
  return (
    <View style={styles.content}>
      <Skeleton height={44} />
      <Skeleton height={88} />
      <Skeleton height={44} />
    </View>
  );
}

function SettingsForm({ saved, onDirtyChange }: Props & { saved: ChatSettingsValues }) {
  const { t } = useTranslation();
  const toast = useToast();
  const router = useRouter();
  const { businessId, business, branchId } = useCurrentScope();
  const save = useSaveChatSettings(businessId);
  const usage = useChatUsage(businessId);
  const field = useRevealField();
  const branches = business?.branches ?? [];
  const bookable = useBranchesBookable(
    businessId,
    branches.map((b) => b.id),
  );
  const checks = [...bookable.values()];
  const noneBookable =
    checks.length > 0 && checks.every((c) => c !== undefined && !bookingLinkIsLive(c));

  const { control, handleSubmit, reset, setError, formState } = useForm<ChatSettingsValues>({
    resolver: zodResolver(chatSettingsSchema),
    defaultValues: saved,
    // `useRevealField` does the focusing, in screen order.
    shouldFocusError: false,
  });
  const { isDirty } = formState;

  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);
  // A newer server copy replaces the form only while nothing is being edited.
  useEffect(() => {
    if (!isDirty) reset(saved);
    // `isDirty` is left out: undoing an edit must not overwrite what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, reset]);

  const submit = handleSubmit(
    (values) =>
      save.mutate(values, {
        onSuccess: (stored) => {
          reset(stored);
          toast.show({ message: t('bookingChatAdmin.settings.saved'), tone: 'success' });
        },
        onError: (error) => {
          const code = error instanceof SaveChatSettingsError ? error.code : 'unknown';
          const message = `bookingChatAdmin.saveError.${code}` as const;
          toast.show({ message: t(message), tone: 'error' });
          const name = fieldForCode(code);
          if (!name) return;
          setError(name, { type: 'server', message });
          field.reveal(name);
        },
      }),
    (errors) => {
      const first = firstInvalidField(errors);
      if (first) field.reveal(first);
    },
  );

  const country = branches.find((b) => b.id === branchId)?.country_code;

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      bottomOffset={theme.spacing[16]}
    >
      <Card>
        <View style={styles.group}>
          <Controller
            control={control}
            name="enabled"
            render={({ field: f }) => (
              <Toggle
                value={f.value}
                onValueChange={f.onChange}
                label={t('bookingChatAdmin.settings.enabled')}
              />
            )}
          />
          {business?.slug ? (
            <Button
              variant="ghost"
              style={styles.start}
              onPress={() => router.push(`/${business.slug}`)}
            >
              {t('bookingChatAdmin.settings.openPage')}
            </Button>
          ) : null}
          {noneBookable ? (
            <>
              <Text variant="helper" color="warningText">
                {t('bookingChatAdmin.settings.notBookable')}
              </Text>
              <Button
                variant="secondary"
                style={styles.start}
                onPress={() => router.push('/settings/booking')}
              >
                {t('bookingChatAdmin.settings.bookingSettings')}
              </Button>
            </>
          ) : null}
          {usage.data !== undefined ? (
            <Text variant="helper" color="textSecondary">
              {t('bookingChatAdmin.settings.usage', {
                used: usage.data,
                limit: monthlyChatLimit(business?.status),
              })}
            </Text>
          ) : usage.isError ? (
            <Button variant="ghost" style={styles.start} onPress={() => void usage.refetch()}>
              {t('bookingChatAdmin.settings.usageRetry')}
            </Button>
          ) : (
            <Skeleton height={14} width="50%" />
          )}
        </View>
      </Card>

      <View ref={field.box('greeting')}>
        <FormField
          control={control}
          name="greeting"
          inputRef={field.input('greeting')}
          label={t('bookingChatAdmin.settings.greeting')}
          placeholder={t('bookingChat.greeting')}
          multiline
          maxLength={GREETING_MAX}
        />
      </View>

      <View ref={field.box('phone')}>
        <Controller
          control={control}
          name="phone"
          render={({ field: f, fieldState }) => (
            <PhoneInput
              inputRef={field.input('phone')}
              label={t('bookingChatAdmin.settings.phone')}
              hint={t('bookingChatAdmin.settings.phoneHint')}
              value={f.value}
              onChange={f.onChange}
              defaultCountry={country ?? undefined}
              error={fieldState.error?.message ? t(fieldState.error.message as never) : undefined}
            />
          )}
        />
      </View>

      <FaqEditor control={control} field={field} />

      <Button fullWidth disabled={!isDirty} loading={save.isPending} onPress={() => void submit()}>
        {t('actions.save')}
      </Button>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: theme.spacing[16], paddingBottom: theme.spacing[32], maxWidth: 720 },
  group: { gap: theme.spacing[10] },
  start: { alignSelf: 'flex-start' },
});
