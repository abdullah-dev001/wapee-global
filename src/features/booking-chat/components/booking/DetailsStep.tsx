import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { FormStep, type FormStepValues } from '@/features/booking-public/components/steps/FormStep';
import { type BookingPageReady, type PublicService } from '@/features/booking-public/types';
import { formatMoney, money } from '@/lib/money';
import { formatClockTime } from '@/lib/time';

import { ChatBubble } from '../ChatBubble';
import { SummaryCard } from './SummaryCard';
import { type useBookingSubmit, type SubmitValues } from './useBookingSubmit';

type Submit = ReturnType<typeof useBookingSubmit>;

export type DetailsStepProps = {
  data: BookingPageReady;
  service: PublicService;
  flow: { serviceId: string; staffId: string | null; startsAt: string };
  /** The chosen day, already labelled. */
  day: string;
  localMinute: number;
  draft: FormStepValues | null;
  onDraft: (values: FormStepValues) => void;
  onDirty: (dirty: boolean) => void;
  submit: Submit['submit'];
  submitting: boolean;
  problem: Submit['problem'];
  fieldError: Submit['fieldError'];
  contactButton: ReactNode;
};

/** The summary and the booking form. */
export function DetailsStep({
  data,
  service,
  flow,
  day,
  localMinute,
  draft,
  onDraft,
  onDirty,
  submit,
  submitting,
  problem,
  fieldError,
  contactButton,
}: DetailsStepProps) {
  const { t, i18n } = useTranslation();
  const staffName = data.staff.find((s) => s.id === flow.staffId)?.displayName;
  const price =
    data.settings.showPrices && service.priceMinor !== null
      ? formatMoney(money(service.priceMinor, service.currency), i18n.language)
      : null;

  const rows = [
    { label: t('bookingPublic.form.service'), value: service.name },
    ...(price ? [{ label: t('bookingPublic.confirmation.price'), value: price }] : []),
    { label: t('bookingChat.booking.day'), value: day },
    { label: t('bookingChat.booking.time'), value: formatClockTime(localMinute, i18n.language) },
    ...(data.settings.staffChoice === 'hidden'
      ? []
      : [
          { label: t('bookingPublic.form.staff'), value: staffName ?? t('bookingPublic.anyStaff') },
        ]),
    ...(data.branches.length > 1
      ? [{ label: t('bookingPublic.confirmation.location'), value: data.branch.name }]
      : []),
  ];

  const onSubmit = (values: SubmitValues) => {
    onDraft({
      name: values.name,
      phone: values.phone,
      email: values.email,
      notes: values.notes,
      ...Object.fromEntries(values.answers.map((a) => [`custom_${a.customFieldId}`, a.value])),
    });
    void submit(values, { branchId: data.branch.id, ...flow });
  };

  return (
    <>
      <ChatBubble text={t('bookingChat.booking.qDetails')} />
      <SummaryCard rows={rows} />
      {problem === 'demo' || problem === 'notBookable' ? null : (
        <FormStep
          fields={data.fields.filter(
            (f) => f.appliesToAllServices || f.serviceIds.includes(flow.serviceId),
          )}
          requireClientEmail={data.settings.requireClientEmail}
          defaultCountry={data.branch.countryCode}
          initialValues={draft ?? undefined}
          submitting={submitting}
          serverFieldError={fieldError}
          onDirtyChange={onDirty}
          onSubmit={onSubmit}
        />
      )}
      {problem ? (
        <>
          <ChatBubble text={t(`bookingChat.booking.${problem}`)} />
          {problem === 'checkForm' ? null : contactButton}
        </>
      ) : null}
    </>
  );
}
