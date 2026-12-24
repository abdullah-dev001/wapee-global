import { zodResolver } from '@hookform/resolvers/zod';
import * as Localization from 'expo-localization';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { PhoneInput } from '@/components/shared/PhoneInput';
import { Button, Input, Text } from '@/components/ui';
import { DEFAULT_DIAL_CODE } from '@/config/dialCodes';
import { fromE164 } from '@/config/e164';
import { HoneypotField } from '@/features/booking-public/components/HoneypotField';
import { PublicApiError } from '@/features/booking-public/types';
import { useRevealField } from '@/hooks/useRevealField';

import { useLeaveChatMessage } from '../api/useBookingChat';
import { messageSchema, type MessageValues } from '../schemas/message.schema';
import { ChatPanelCard } from './ChatBubble';

export type MessageFormProps = {
  slug: string;
  /** The business's own number, used only to preselect the dial code. */
  businessPhone: string | null;
  onSent: () => void;
};

function errorKey(error: Error) {
  const code = error instanceof PublicApiError ? error.code : null;
  if (code === 'rate_limited') return 'bookingChat.errors.rateLimited' as const;
  if (code === 'demo_not_live' || code === 'demo_expired')
    return 'bookingChat.errors.demo' as const;
  if (code === 'invalid_phone') return 'bookingChat.errors.phone' as const;
  if (code === 'invalid_name') return 'bookingChat.errors.name' as const;
  return 'bookingChat.errors.generic' as const;
}

export function MessageForm({ slug, businessPhone, onSent }: MessageFormProps) {
  const { t } = useTranslation();
  const leave = useLeaveChatMessage(slug);
  const [honeypot, setHoneypot] = useState('');
  const { box, input, reveal } = useRevealField();
  const { control, handleSubmit, setError } = useForm<MessageValues>({
    resolver: zodResolver(messageSchema),
    defaultValues: { name: '', phone: '', message: '' },
  });

  const country = businessPhone?.startsWith('+')
    ? fromE164(businessPhone, DEFAULT_DIAL_CODE).country.code
    : (Localization.getLocales()[0]?.regionCode ?? undefined);

  const submit = handleSubmit(
    (values) => {
      if (leave.isPending) return;
      leave.mutate(
        { ...values, companyWebsite: honeypot },
        {
          onSuccess: onSent,
          onError: (error) => {
            const code = error instanceof PublicApiError ? error.code : null;
            const field =
              code === 'invalid_name' ? 'name' : code === 'invalid_phone' ? 'phone' : null;
            if (!field) return;
            setError(field, { type: 'server', message: errorKey(error) });
            reveal(field);
          },
        },
      );
    },
    (errors) => {
      const first = (['name', 'phone', 'message'] as const).find((name) => errors[name]);
      if (first) reveal(first);
    },
  );
  // Shown under its field instead of above the button.
  const onField =
    leave.error instanceof PublicApiError &&
    (leave.error.code === 'invalid_name' || leave.error.code === 'invalid_phone');

  const fieldError = (key: string | undefined) =>
    key ? t(key as 'bookingChat.errors.name') : undefined;

  return (
    <ChatPanelCard>
      <View ref={box('name')}>
        <Controller
          control={control}
          name="name"
          render={({ field, fieldState }) => (
            <Input
              inputRef={input('name')}
              label={t('bookingChat.name')}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              autoComplete="name"
              maxLength={160}
              error={fieldError(fieldState.error?.message)}
            />
          )}
        />
      </View>
      <View ref={box('phone')}>
        <Controller
          control={control}
          name="phone"
          render={({ field, fieldState }) => (
            <PhoneInput
              inputRef={input('phone')}
              label={t('bookingChat.phone')}
              value={field.value}
              onChange={field.onChange}
              defaultCountry={country}
              error={fieldError(fieldState.error?.message)}
            />
          )}
        />
      </View>
      <View ref={box('message')}>
        <Controller
          control={control}
          name="message"
          render={({ field, fieldState }) => (
            <Input
              inputRef={input('message')}
              label={t('bookingChat.message')}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              multiline
              maxLength={2000}
              error={fieldError(fieldState.error?.message)}
            />
          )}
        />
      </View>
      <HoneypotField value={honeypot} onChange={setHoneypot} />
      {leave.error && !onField ? (
        <Text variant="helper" color="errorText" role="alert">
          {t(errorKey(leave.error))}
        </Text>
      ) : null}
      <Button fullWidth loading={leave.isPending} onPress={() => void submit()}>
        {t('bookingChat.send')}
      </Button>
    </ChatPanelCard>
  );
}
