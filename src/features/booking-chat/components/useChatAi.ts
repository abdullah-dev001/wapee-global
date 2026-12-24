import { useRef, useState, type Dispatch } from 'react';
import { useTranslation } from 'react-i18next';

import { PublicApiError } from '@/features/booking-public/types';

import { bookingContext, wantedFromAnswer } from '../aiPrefill';
import { useChatAiMessage } from '../api/useBookingChat';
import { historyFor, type ChatAction, type ChatState } from '../chatState';
import { sessionToken } from '../sessionToken';
import { type EnabledChatConfig } from '../types';

/** These end typed answers for this visit. */
const OVER = new Set(['ai_off', 'monthly_limit', 'session_limit']);

/** The text box: sends a message, puts the answer in the log, explains failures. */
export function useChatAi({
  slug,
  config,
  state,
  dispatch,
  submitting,
}: {
  slug: string;
  config: EnabledChatConfig;
  state: ChatState;
  dispatch: Dispatch<ChatAction>;
  /** True while a booking is being sent. */
  submitting: { readonly current: boolean };
}) {
  const { t } = useTranslation();
  const { mutateAsync } = useChatAiMessage(slug);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [over, setOver] = useState(false);
  // A ref, not state: a second Enter arrives before the next render.
  const busy = useRef(false);

  const fail = (message: string, code: string | null) => {
    if (code && OVER.has(code)) {
      setOver(true);
      dispatch({ type: 'aiProblem', text: t('bookingChat.ai.useOptions'), menu: true });
      return;
    }
    setText(message);
    const limited = code === 'rate_limited';
    dispatch({
      type: 'aiProblem',
      text: t(limited ? 'bookingChat.ai.wait' : 'bookingChat.ai.failed'),
      menu: !limited,
    });
  };

  const send = async () => {
    const message = text.trim();
    if (!message || busy.current) return;
    busy.current = true;
    setWaiting(true);
    setText('');
    dispatch({ type: 'typed', text: message });
    try {
      const answer = await mutateAsync({
        message,
        history: historyFor(state),
        sessionToken: sessionToken(slug),
        branchId: state.booking?.branchId ?? null,
        booking: state.booking ? bookingContext(state.booking) : null,
      });
      if (!answer.reply) {
        fail(message, null);
        return;
      }
      dispatch({
        type: 'aiReply',
        text: answer.reply,
        card: answer.card,
        wanted: wantedFromAnswer(answer),
        locationCount: config.locations.length,
        hasFaqs: config.faqs.length > 0,
        submitting: submitting.current,
      });
    } catch (error) {
      fail(message, error instanceof PublicApiError ? error.code : null);
    } finally {
      busy.current = false;
      setWaiting(false);
    }
  };

  return { enabled: config.ai && !over, text, setText, waiting, send: () => void send() };
}
