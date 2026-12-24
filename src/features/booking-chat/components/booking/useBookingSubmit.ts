import { useCallback, useRef, useState } from 'react';

import { useCreateBooking } from '@/features/booking-public/api/useCreateBooking';
import type { useSlots } from '@/features/booking-public/api/useSlots';
import { MIN_FORM_SECONDS } from '@/features/booking-public/botProtection';
import type { FormStepProps } from '@/features/booking-public/components/steps/FormStep';
import { actionFor } from '@/features/booking-public/errorHandling';
import { PublicApiError, type CreateBookingResult } from '@/features/booking-public/types';

export type SubmitValues = Parameters<FormStepProps['onSubmit']>[0];

export type BookingProblem = 'rateLimited' | 'demo' | 'notBookable' | 'failed' | 'checkForm';

export type FieldError = NonNullable<FormStepProps['serverFieldError']>;

export type BookingTarget = {
  branchId: string;
  serviceId: string;
  staffId: string | null;
  startsAt: string;
};

/**
 * `create_booking` for the chat, with the recoveries: one retry when submitted too fast, one
 * resubmit with a fresh start_token when the old one was refused and the time is still free.
 */
export function useBookingSubmit({
  slug,
  slots,
  onDone,
  onSlotGone,
  onDemoExpired,
}: {
  slug: string;
  slots: ReturnType<typeof useSlots>;
  onDone: (result: CreateBookingResult) => void;
  onSlotGone: () => void;
  onDemoExpired: () => void;
}) {
  const { mutateAsync } = useCreateBooking();
  // A ref, not state: a double tap arrives before the next render.
  const busy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<BookingProblem | null>(null);
  const [fieldError, setFieldError] = useState<FieldError | null>(null);

  const reset = useCallback(() => {
    setProblem(null);
    setFieldError(null);
  }, []);

  const run = async (values: SubmitValues, target: BookingTarget, firstToken: string) => {
    let token = firstToken;
    let waited = false;
    let renewed = false;
    for (;;) {
      try {
        const result = await mutateAsync({
          slug,
          ...target,
          client: {
            name: values.name,
            phone: values.phone,
            email: values.email || null,
            notes: values.notes || null,
          },
          answers: values.answers,
          startToken: token,
          honeypotValue: values.honeypotValue,
        });
        onDone(result);
        return;
      } catch (error) {
        if (!(error instanceof PublicApiError)) return setProblem('failed');

        // An expired start_token is answered with the generic bad_request.
        if (error.code === 'bad_request' && !renewed) {
          renewed = true;
          const fresh = await slots.refetch();
          if (!fresh.data || fresh.isError) return setProblem('failed');
          const free = fresh.data.slots.some((s) => s.startsAt === target.startsAt && s.available);
          if (!free) return onSlotGone();
          token = fresh.data.startToken;
          // The new token is seconds old: wait it out, as for too_fast.
          await pause();
          waited = true;
          continue;
        }

        const action = actionFor(error.code, { fieldId: error.fieldId });
        switch (action.kind) {
          case 'retry_once':
            if (waited) return setProblem('failed');
            waited = true;
            await pause();
            continue;
          case 'refresh_slots':
            return onSlotGone();
          case 'highlight_field': {
            const fieldId =
              error.code === 'invalid_name'
                ? 'name'
                : error.code === 'invalid_phone'
                  ? 'phone'
                  : action.fieldId;
            if (!fieldId) return setProblem('checkForm');
            return setFieldError({ fieldId, message: action.message });
          }
          case 'rate_limited':
            return setProblem('rateLimited');
          case 'demo_not_live':
            return setProblem('demo');
          case 'not_available':
            return setProblem('notBookable');
          case 'demo_expired':
            return onDemoExpired();
          default:
            return setProblem('failed');
        }
      }
    }
  };

  const submit = async (values: SubmitValues, target: BookingTarget) => {
    const token = slots.data?.startToken;
    if (busy.current || !token) return;
    busy.current = true;
    setSubmitting(true);
    reset();
    try {
      await run(values, target, token);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return { submit, submitting, problem, fieldError, reset };
}

function pause() {
  return new Promise<void>((resolve) => setTimeout(resolve, MIN_FORM_SECONDS * 1000 + 200));
}
