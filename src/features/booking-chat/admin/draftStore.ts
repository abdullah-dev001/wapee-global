import { create } from 'zustand';

import { type ChatSettingsValues } from './settingsForm.schema';

/**
 * The owner's unsaved chat settings, in memory only, so leaving the screen does not lose them.
 * One draft at a time, keyed by user and business. `draftGuards.ts` clears it on sign-out and
 * business switch.
 */
type DraftState = {
  draft: { key: string; values: ChatSettingsValues } | null;
  set: (key: string, values: ChatSettingsValues) => void;
  clear: () => void;
};

export const useSettingsDraft = create<DraftState>((set) => ({
  draft: null,
  set: (key, values) => set({ draft: { key, values } }),
  clear: () => set({ draft: null }),
}));

export const draftKey = (userId: string, businessId: string) => `${userId}:${businessId}`;

export function readDraft(key: string): ChatSettingsValues | null {
  const { draft } = useSettingsDraft.getState();
  return draft?.key === key ? draft.values : null;
}

export function sameSettings(a: ChatSettingsValues, b: ChatSettingsValues): boolean {
  return (
    a.enabled === b.enabled &&
    a.emailMessages === b.emailMessages &&
    a.greeting === b.greeting &&
    a.phone === b.phone &&
    a.faqs.length === b.faqs.length &&
    a.faqs.every((faq, i) => faq.q === b.faqs[i]?.q && faq.a === b.faqs[i]?.a)
  );
}
