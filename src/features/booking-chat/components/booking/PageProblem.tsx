import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
import { PublicApiError } from '@/features/booking-public/types';

import { ChatBubble } from '../ChatBubble';

/** The booking page could not be loaded: say why, kindly. */
export function PageProblem({
  error,
  onRetry,
  contactButton,
}: {
  error: Error | null;
  onRetry: () => void;
  contactButton: ReactNode;
}) {
  const { t } = useTranslation();
  const code = error instanceof PublicApiError ? error.code : null;
  const key =
    code === 'demo_expired' || code === 'demo_not_live'
      ? 'demo'
      : code === 'not_bookable'
        ? 'notBookable'
        : code === 'rate_limited'
          ? 'rateLimited'
          : 'failed';

  return (
    <>
      <ChatBubble text={t(`bookingChat.booking.${key}`)} />
      {key === 'failed' || key === 'rateLimited' ? (
        <Button variant="ghost" fullWidth onPress={onRetry}>
          {t('actions.retry')}
        </Button>
      ) : null}
      {contactButton}
    </>
  );
}
