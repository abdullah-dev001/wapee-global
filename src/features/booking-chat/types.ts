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
      businessName: string;
      brandColor: string | null;
      greeting: string | null;
      faqs: ChatFaq[];
      handoverPhone: string | null;
      locations: ChatLocation[];
    };

export type EnabledChatConfig = Extract<BookingChatConfig, { enabled: true }>;
