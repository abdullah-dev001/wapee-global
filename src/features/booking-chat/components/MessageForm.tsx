import { zodResolver } from '@hookform/resolvers/zod';
import * as Localization from 'expo-localization';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { PhoneInput } from '@/components/shared/PhoneInput';
import { Button, Input, Text } from '@/components/ui';
import { DEFAULT_DIAL_CODE } from '@/config/dialCodes';
import { fromE164 } from '@/config/e164';
import { HoneypotField } from '@/features/booking-public/components/HoneypotField';
import { PublicApiError } from '@/features/booking-public/types';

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
  const { control, handleSubmit } = useForm<MessageValues>({
    resolver: zodResolver(messageSchema),
    defaultValues: { name: '', phone: '', message: '' },
  });

  const country = businessPhone?.startsWith('+')
    ? fromE164(businessPhone, DEFAULT_DIAL_CODE).country.code
    : (Localization.getLocales()[0]?.regionCode ?? undefined);

  const submit = handleSubmit((values) => {
    if (leave.isPending) return;
    leave.mutate({ ...values, companyWebsite: honeypot }, { onSuccess: onSent });
  });

  const fieldError = (key: string | undefined) =>
    key ? t(key as 'bookingChat.errors.name') : undefined;

  return (
    <ChatPanelCard>
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <Input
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
      <Controller
        control={control}
        name="phone"
        render={({ field, fieldState }) => (
          <PhoneInput
            label={t('bookingChat.phone')}
            value={field.value}
            onChange={field.onChange}
            defaultCountry={country}
            error={fieldError(fieldState.error?.message)}
          />
        )}
      />
      <Controller
        control={control}
        name="message"
        render={({ field, fieldState }) => (
          <Input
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
      <HoneypotField value={honeypot} onChange={setHoneypot} />
      {leave.error ? (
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
