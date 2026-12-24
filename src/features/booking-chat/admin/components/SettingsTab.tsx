import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from '@/lib/keyboard';

import { FormField } from '@/components/shared';
import { PhoneInput } from '@/components/shared/PhoneInput';
import { Button, Card, ErrorState, Skeleton, Text, Toggle, useToast } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useBranchesBookable } from '@/features/booking-settings/api';
import { bookingLinkIsLive } from '@/features/booking-settings/bookingWarnings';
import { useRevealField } from '@/hooks/useRevealField';
import { useCurrentScope } from '@/lib/permissions';
import { theme } from '@/lib/theme';

import { useChatAiStatus } from '../api/useChatAiStatus';
import {
  SaveChatSettingsError,
  useChatSettings,
  useChatUsage,
  useSaveChatSettings,
} from '../api/useChatSettings';
import '../draftGuards';
import { draftKey, readDraft, sameSettings, useSettingsDraft } from '../draftStore';
import { fieldForCode, firstInvalidField, GREETING_MAX, monthlyChatLimit } from '../logic';
import { chatSettingsSchema, type ChatSettingsValues } from '../settingsForm.schema';
import { FaqEditor } from './FaqEditor';
import { WebsiteCard } from './WebsiteCard';

export function SettingsTab() {
  const { t } = useTranslation();
  const { businessId } = useCurrentScope();
  const settings = useChatSettings(businessId);

  if (settings.data) return <SettingsForm saved={settings.data} />;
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

function SettingsForm({ saved }: { saved: ChatSettingsValues }) {
  const { t } = useTranslation();
  const toast = useToast();
  const router = useRouter();
  const { businessId, business, branchId } = useCurrentScope();
  const save = useSaveChatSettings(businessId);
  const usage = useChatUsage(businessId);
  const ai = useChatAiStatus();
  const limit = monthlyChatLimit(business?.status);
  const field = useRevealField();
  const branches = business?.branches ?? [];
  const bookable = useBranchesBookable(
    businessId,
    branches.map((b) => b.id),
  );
  const checks = [...bookable.values()];
  const noneBookable =
    checks.length > 0 && checks.every((c) => c !== undefined && !bookingLinkIsLive(c));

  const { control, handleSubmit, reset, setError, getValues, formState } =
    useForm<ChatSettingsValues>({
      resolver: zodResolver(chatSettingsSchema),
      defaultValues: saved,
      // `useRevealField` does the focusing, in screen order.
      shouldFocusError: false,
    });
  const { isDirty } = formState;

  const userId = useSession().user?.id ?? '';
  const key = draftKey(userId, businessId ?? '');
  const [draft] = useState(() => readDraft(key));
  const [restored, setRestored] = useState(() => draft !== null && !sameSettings(draft, saved));
  const values = useWatch({ control });
  const wasDirty = useRef(false);
  const seen = useRef(saved);

  useEffect(() => {
    if (!draft) return;
    if (sameSettings(draft, saved)) {
      useSettingsDraft.getState().clear();
      return;
    }
    reset(draft, { keepDefaultValues: true });
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cleared only on dirty -> clean, so opening the form never drops the draft it is restoring.
  useEffect(() => {
    if (isDirty) useSettingsDraft.getState().set(key, getValues());
    else if (wasDirty.current) useSettingsDraft.getState().clear();
    wasDirty.current = isDirty;
  }, [values, isDirty, key, getValues]);

  // A newer server copy replaces the form only while nothing is being edited.
  useEffect(() => {
    if (seen.current === saved) return;
    seen.current = saved;
    if (!isDirty) reset(saved);
    // `isDirty` is left out: undoing an edit must not overwrite what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, reset]);

  const submit = handleSubmit(
    (values) =>
      save.mutate(values, {
        onSuccess: (stored) => {
          reset(stored);
          setRestored(false);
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
      {restored && isDirty ? (
        <Card>
          <View style={styles.group}>
            <Text variant="helper" color="textSecondary">
              {t('bookingChatAdmin.settings.restored')}
            </Text>
            <Button
              variant="ghost"
              style={styles.start}
              onPress={() => {
                reset(saved);
                setRestored(false);
              }}
            >
              {t('bookingChatAdmin.settings.restoredDiscard')}
            </Button>
          </View>
        </Card>
      ) : null}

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
          <Controller
            control={control}
            name="emailMessages"
            render={({ field: f }) => (
              <Toggle
                value={f.value}
                onValueChange={f.onChange}
                label={t('bookingChatAdmin.settings.emailMessages')}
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
          {!ai ? null : usage.data !== undefined ? (
            <>
              <Text variant="helper" color="textSecondary">
                {t('bookingChatAdmin.settings.usage', { used: usage.data, limit })}
              </Text>
              {usage.data >= limit ? (
                <Text variant="helper" color="warningText" accessibilityRole="alert">
                  {t('bookingChatAdmin.settings.monthlyLimit', { limit })}
                </Text>
              ) : null}
            </>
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
          placeholder={t(ai ? 'bookingChat.greeting' : 'bookingChat.greetingNoAi')}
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

      <FaqEditor control={control} field={field} assistant={ai} />

      <Button fullWidth disabled={!isDirty} loading={save.isPending} onPress={() => void submit()}>
        {t('actions.save')}
      </Button>

      {business?.slug ? <WebsiteCard slug={business.slug} enabled={saved.enabled} /> : null}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: theme.spacing[16], paddingBottom: theme.spacing[32], maxWidth: 720 },
  group: { gap: theme.spacing[10] },
  start: { alignSelf: 'flex-start' },
});
