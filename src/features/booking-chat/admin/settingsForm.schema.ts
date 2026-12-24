import { z } from 'zod';

import { ANSWER_MAX, duplicateQuestions, GREETING_MAX, MAX_FAQS, QUESTION_MAX } from './logic';

const faqSchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'bookingChatAdmin.errors.question')
    .max(QUESTION_MAX, 'bookingChatAdmin.errors.questionLong'),
  a: z
    .string()
    .trim()
    .min(1, 'bookingChatAdmin.errors.answer')
    .max(ANSWER_MAX, 'bookingChatAdmin.errors.answerLong'),
});

/** Same limits as `save_booking_chat_settings`; the messages are i18n keys. */
export const chatSettingsSchema = z.object({
  enabled: z.boolean(),
  emailMessages: z.boolean(),
  greeting: z.string().trim().max(GREETING_MAX, 'bookingChatAdmin.errors.greeting'),
  phone: z.string().regex(/^(\+[1-9][0-9]{6,14})?$/, 'bookingChatAdmin.errors.phone'),
  faqs: z
    .array(faqSchema)
    .max(MAX_FAQS, 'bookingChatAdmin.errors.tooMany')
    .superRefine((faqs, ctx) => {
      for (const index of duplicateQuestions(faqs)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'q'],
          message: 'bookingChatAdmin.errors.duplicate',
        });
      }
    }),
});

export type ChatSettingsValues = z.infer<typeof chatSettingsSchema>;

export const emptyChatSettings: ChatSettingsValues = {
  enabled: false,
  emailMessages: true,
  greeting: '',
  phone: '',
  faqs: [],
};
