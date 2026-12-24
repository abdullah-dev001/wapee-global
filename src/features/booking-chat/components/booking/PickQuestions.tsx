import { useTranslation } from 'react-i18next';

import { ServiceStep } from '@/features/booking-public/components/steps/ServiceStep';
import { StaffStep } from '@/features/booking-public/components/steps/StaffStep';
import { type BookingFlowState } from '@/features/booking-public/flowState';
import { type BookingPageReady } from '@/features/booking-public/types';
import { formatMoney, money } from '@/lib/money';
import { formatDuration } from '@/lib/time';

import { type BookingChoices } from '../../chatState';
import { ChatBubble } from '../ChatBubble';

type QuestionProps = {
  data: BookingPageReady;
  flow: BookingFlowState;
  answer: (question: string, text: string, patch: Partial<BookingChoices>) => void;
};

export function ServiceQuestion({ data, flow, answer }: QuestionProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const question = t('bookingChat.booking.qService');

  return (
    <>
      <ChatBubble text={question} />
      <ServiceStep
        services={data.services}
        selectedId={null}
        showPrices={data.settings.showPrices}
        locale={locale}
        onSelect={(id) => {
          const picked = data.services.find((s) => s.id === id);
          if (!picked) return;
          const parts = [picked.name, formatDuration(picked.durationMinutes, locale)];
          if (data.settings.showPrices && picked.priceMinor !== null) {
            parts.push(formatMoney(money(picked.priceMinor, picked.currency), locale));
          }
          answer(question, parts.join(', '), { flow: { ...flow, serviceId: id } });
        }}
      />
    </>
  );
}

export function StaffQuestion({ data, flow, answer }: QuestionProps) {
  const { t } = useTranslation();
  const question = t('bookingChat.booking.qStaff');

  return (
    <>
      <ChatBubble text={question} />
      <StaffStep
        serviceId={flow.serviceId as string}
        staff={data.staff}
        serviceStaff={data.serviceStaff}
        selectedId={flow.staffChosen ? flow.staffId : undefined}
        mode={data.settings.staffChoice}
        onSelect={(id) =>
          answer(
            question,
            data.staff.find((s) => s.id === id)?.displayName ?? t('bookingPublic.anyStaff'),
            { flow: { ...flow, staffId: id, staffChosen: true } },
          )
        }
      />
    </>
  );
}
