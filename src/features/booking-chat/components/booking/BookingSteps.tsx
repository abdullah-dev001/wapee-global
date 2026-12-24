import { useEffect, useRef, useState, type Dispatch } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Dialog, Skeleton } from '@/components/ui';
import { brand } from '@/config/brand';
import { useBookingPage } from '@/features/booking-public/api/useBookingPage';
import { useSlots } from '@/features/booking-public/api/useSlots';
import { type FormStepValues } from '@/features/booking-public/components/steps/FormStep';
import { currentStep } from '@/features/booking-public/flowState';
import { theme } from '@/lib/theme';
import { formatClockTime, todayInZone } from '@/lib/time';

import { slotsOnDay, weekWindow } from '../../bookingDays';
import { type ChatAction, type ChatBooking } from '../../chatState';
import { BackChip } from '../BackChip';
import { ChatBubble } from '../ChatBubble';
import { ChatOption } from '../ChatOption';
import { DayCards, useDayLabel } from './DayCards';
import { DetailsStep } from './DetailsStep';
import { PageProblem } from './PageProblem';
import { ServiceQuestion, StaffQuestion } from './PickQuestions';
import { TimeStep } from './TimeStep';
import { useAutoAnswer } from './useAutoAnswer';
import { useBookingSubmit } from './useBookingSubmit';

export type BookingStepsProps = {
  slug: string;
  booking: ChatBooking;
  accent: string;
  dispatch: Dispatch<ChatAction>;
  /** Leaves the booking and shows the contact card. */
  onContact: () => void;
  /** Where the current step starts, so the panel can scroll to its question. */
  onAnchor: (y: number) => void;
  /** Whether the booking is being sent, which a typed message must not disturb. */
  onSubmitting: (submitting: boolean) => void;
};

/** Past any content height: the list clamps it to the end. */
const END = 100_000;

/** The current step of a booking: the question, its cards and the Back chips. */
export function BookingSteps({
  slug,
  booking,
  accent,
  dispatch,
  onContact,
  onAnchor,
  onSubmitting,
}: BookingStepsProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const { flow, week } = booking;

  const page = useBookingPage(slug, booking.branchId);
  const data = page.data && !page.data.needsBranch ? page.data : null;
  const staffChoice = data?.settings.staffChoice ?? 'optional';
  const flowStep = currentStep(flow, staffChoice, false);
  const step = !page.data
    ? 'loading'
    : page.data.needsBranch
      ? 'location'
      : flowStep === 'slot'
        ? booking.date
          ? 'time'
          : 'day'
        : flowStep;

  const today = todayInZone(data?.branch.timezone ?? 'UTC');
  const range = data ? weekWindow(today, week, data.settings.bookingWindowDays) : null;
  const ready = data && flow.serviceId && (staffChoice === 'hidden' || flow.staffChosen);
  const slots = useSlots(
    ready && range
      ? {
          slug,
          branchId: data.branch.id,
          serviceId: flow.serviceId as string,
          staffId: flow.staffId,
          fromDate: range.from,
          toDate: range.to,
        }
      : null,
  );
  const dayLabel = useDayLabel(today);
  const answering = useAutoAnswer({ data, booking, slots, today, dispatch });

  // What was typed, kept while the form is away (time taken, or changed by a typed message).
  const [draft, setDraft] = useState<FormStepValues | null>(null);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState<'bookingBack' | 'bookingExit' | 'contact' | null>(null);

  const { submit, submitting, problem, fieldError, reset } = useBookingSubmit({
    slug,
    slots,
    onDone: (result) =>
      dispatch({
        type: 'bookingDone',
        entry: {
          from: 'bot',
          kind: 'bookingDone',
          result,
          manageUrl: `${brand.urls.site}/${slug}/manage#token=${encodeURIComponent(result.manageToken)}`,
          branchAddress: data?.branch.address ?? null,
        },
      }),
    onSlotGone: () => {
      setDirty(false);
      dispatch({ type: 'bookingSlotGone', notice: t('bookingChat.booking.slotGone') });
      void slots.refetch();
    },
    onDemoExpired: () => void page.refetch(),
  });

  const hasTyped = dirty || Object.values(draft ?? {}).some(Boolean);
  useEffect(() => {
    onSubmitting(submitting);
    return () => onSubmitting(false);
  }, [submitting, onSubmitting]);

  const perform = (action: 'bookingBack' | 'bookingExit' | 'contact') => {
    reset();
    setDirty(false);
    if (action === 'contact') onContact();
    else dispatch({ type: action });
  };
  const leave = (action: 'bookingBack' | 'bookingExit' | 'contact') => {
    // Back only loses the form when we are on it; leaving the booking always does.
    const loses = action === 'bookingBack' ? step === 'form' && hasTyped : hasTyped;
    if (loses) setLeaving(action);
    else perform(action);
  };

  const answer = (
    question: string,
    text: string,
    patch: Extract<ChatAction, { type: 'bookingAnswer' }>['patch'],
  ) => dispatch({ type: 'bookingAnswer', question, answer: text, patch });

  const service = data?.services.find((s) => s.id === flow.serviceId);

  const contactButton = (
    <ChatOption label={t('bookingChat.contact')} accent={accent} onPress={() => leave('contact')} />
  );

  const renderStep = () => {
    if (!page.data) {
      if (!page.isError) return <Skeleton height={120} radius="lg" />;
      return (
        <PageProblem
          error={page.error}
          onRetry={() => void page.refetch()}
          contactButton={contactButton}
        />
      );
    }

    if (page.data.needsBranch) {
      const question = t('bookingChat.booking.qLocation');
      return (
        <>
          <ChatBubble text={question} />
          {page.data.branches.map((b) => (
            <ChatOption
              key={b.id}
              label={b.name}
              accent={accent}
              onPress={() => answer(question, b.name, { branchId: b.id })}
            />
          ))}
        </>
      );
    }
    if (!data) return null;
    if (answering) return <Skeleton height={120} radius="lg" />;

    switch (step) {
      case 'service':
        return <ServiceQuestion data={data} flow={flow} answer={answer} />;
      case 'staff':
        return <StaffQuestion data={data} flow={flow} answer={answer} />;
      case 'day': {
        const question = t('bookingChat.booking.qDay');
        return (
          <>
            <ChatBubble text={question} />
            {range ? (
              <DayCards
                slots={slots}
                range={range}
                week={week}
                zone={data.branch.timezone}
                today={today}
                onPick={(date, label) => answer(question, label, { date })}
                onWeek={(next) => dispatch({ type: 'bookingWeek', week: next })}
                onContact={() => leave('contact')}
              />
            ) : null}
          </>
        );
      }
      case 'time': {
        const question = t('bookingChat.booking.qTime');
        const daySlots = slotsOnDay(
          slots.data?.slots ?? [],
          booking.date as string,
          data.branch.timezone,
        );
        return (
          <TimeStep
            slots={slots}
            daySlots={daySlots}
            slotDisplay={data.settings.slotDisplay}
            wanted={booking.wanted}
            accent={accent}
            onShowAll={() => dispatch({ type: 'bookingAllTimes' })}
            onPick={(slot) =>
              answer(question, formatClockTime(slot.localMinute, locale), {
                flow: { ...flow, startsAt: slot.startsAt },
                localMinute: slot.localMinute,
              })
            }
          />
        );
      }
      default:
        if (!service || !flow.startsAt || !booking.date || booking.localMinute === null)
          return null;
        return (
          <DetailsStep
            data={data}
            service={service}
            flow={{ serviceId: service.id, staffId: flow.staffId, startsAt: flow.startsAt }}
            day={dayLabel(booking.date)}
            localMinute={booking.localMinute}
            draft={draft}
            onDraft={setDraft}
            onDirty={setDirty}
            submit={submit}
            submitting={submitting}
            problem={problem}
            fieldError={fieldError}
            contactButton={contactButton}
          />
        );
    }
  };

  // A problem appears under the form: bring it into view.
  useEffect(() => {
    if (problem) onAnchor(END);
  }, [problem, onAnchor]);

  // A new key remounts the step, so `onLayout` reports where it now starts.
  const key = answering
    ? 'answering'
    : step === 'day' || step === 'time'
      ? `${step}:${week}:${Boolean(slots.data)}`
      : step;
  // Once per step: a later resize (a validation message) must not move the view.
  const anchored = useRef('');

  return (
    <>
      <View
        key={key}
        style={styles.step}
        onLayout={(e: LayoutChangeEvent) => {
          if (answering || anchored.current === key) return;
          anchored.current = key;
          onAnchor(e.nativeEvent.layout.y);
        }}
      >
        {renderStep()}
        {submitting ? null : (
          <View style={styles.chips}>
            <BackChip label={t('bookingChat.booking.back')} onPress={() => leave('bookingBack')} />
            <BackChip label={t('bookingChat.back')} onPress={() => leave('bookingExit')} />
          </View>
        )}
      </View>
      <Dialog
        open={leaving !== null}
        onClose={() => setLeaving(null)}
        title={t('bookingPublic.form.leaveTitle')}
        message={t('bookingPublic.form.leaveBody')}
        confirm={{
          label: t('bookingPublic.form.leaveConfirm'),
          variant: 'danger',
          onPress: () => {
            const action = leaving;
            setLeaving(null);
            setDraft(null);
            if (action) perform(action);
          },
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  step: { gap: theme.spacing[10] },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: theme.spacing[8] },
});
