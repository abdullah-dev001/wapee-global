import { useScopeSelection } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';

import { useSettingsDraft } from './draftStore';

/*
 * Imported for its side effects by the settings form, the only place a draft is made, so these
 * are in place before there is anything to lose. They outlive the screen.
 */

const clear = () => useSettingsDraft.getState().clear();

useScopeSelection.subscribe((next, previous) => {
  if (previous.businessId && next.businessId !== previous.businessId) clear();
});

supabase?.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') clear();
});

// Reload and closing the browser tab lose the draft: ask first, only while there is one.
const warn = (event: BeforeUnloadEvent) => event.preventDefault();
useSettingsDraft.subscribe((next, previous) => {
  // React Native has a `window` without events.
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  if (next.draft && !previous.draft) window.addEventListener('beforeunload', warn);
  if (!next.draft && previous.draft) window.removeEventListener('beforeunload', warn);
});
