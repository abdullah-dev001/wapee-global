export type ChatHour = { dayOfWeek: number; startMinute: number; endMinute: number };

export type ChatLocation = {
  name: string;
  address: string | null;
  phone: string | null;
  timezone: string;
  hours: ChatHour[];
};

export type ChatFaq = { q: string; a: string };

export type BookingChatConfig =
  | { enabled: false }
  | {
      enabled: true;
      /** Typed messages are answered. */
      ai: boolean;
      businessName: string;
      brandColor: string | null;
      greeting: string | null;
      faqs: ChatFaq[];
      handoverPhone: string | null;
      locations: ChatLocation[];
    };

export type EnabledChatConfig = Extract<BookingChatConfig, { enabled: true }>;

export type AiCard = 'none' | 'book' | 'hours' | 'location' | 'faqs' | 'contact' | 'message';

/** `booking_chat_ai`'s answer. Ids and dates are still checked against the booking page. */
export type AiAnswer = {
  reply: string | null;
  card: AiCard;
  service_id: string | null;
  staff_id: string | null;
  date: string | null;
  part: 'morning' | 'afternoon' | 'evening' | null;
  time: string | null;
};
