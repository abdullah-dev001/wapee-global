import { beforeEach, describe, expect, it } from 'vitest';

import { draftKey, readDraft, sameSettings, useSettingsDraft } from './draftStore';
import { emptyChatSettings } from './settingsForm.schema';

const values = { ...emptyChatSettings, greeting: 'Hi', faqs: [{ q: 'Q', a: 'A' }] };

describe('settings draft', () => {
  beforeEach(() => useSettingsDraft.getState().clear());

  it('is read back only for the same user and business', () => {
    useSettingsDraft.getState().set(draftKey('u1', 'b1'), values);
    expect(readDraft(draftKey('u1', 'b1'))).toEqual(values);
    expect(readDraft(draftKey('u2', 'b1'))).toBeNull();
    expect(readDraft(draftKey('u1', 'b2'))).toBeNull();
  });

  it('is gone after clear', () => {
    useSettingsDraft.getState().set(draftKey('u1', 'b1'), values);
    useSettingsDraft.getState().clear();
    expect(readDraft(draftKey('u1', 'b1'))).toBeNull();
  });

  it('compares settings by value', () => {
    expect(sameSettings(values, { ...values, faqs: [{ a: 'A', q: 'Q' }] })).toBe(true);
    expect(sameSettings(values, { ...values, faqs: [{ q: 'Q', a: 'B' }] })).toBe(false);
    expect(sameSettings(values, emptyChatSettings)).toBe(false);
  });
});
