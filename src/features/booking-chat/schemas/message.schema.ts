import { z } from 'zod';

/** Same limits as `submit_booking_chat_message`; the messages are i18n keys. */
export const messageSchema = z.object({
  name: z.string().trim().min(1, 'bookingChat.errors.name').max(160, 'bookingChat.errors.name'),
  phone: z.string().regex(/^\+[1-9][0-9]{6,14}$/, 'bookingChat.errors.phone'),
  message: z
    .string()
    .trim()
    .min(1, 'bookingChat.errors.message')
    .max(2000, 'bookingChat.errors.message'),
});

export type MessageValues = z.infer<typeof messageSchema>;
