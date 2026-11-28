import { describe, expect, it } from 'vitest';

import { loadNodeFs } from '@/test/nodeFs';

/**
 * B-012 regression. On web, react-native-web creates a Modal's portal on document.body when the
 * component MOUNTS (even while hidden) and every modal shares z-index 9999, so the most recently
 * mounted modal is on top. The review-link host lives in the app shell (mounted at start-up), so
 * it must mount its Dialog only while a link is shown, or a Calendar/Today drawer opened later
 * covers it and its backdrop swallows the "Done" click.
 */
describe('review link dialog layering', () => {
  it('ReviewLinkDialogHost renders nothing (no Modal) until a link is shown', async () => {
    const fs = await loadNodeFs();
    const src = fs.readFileSync(
      fs.join(fs.root, 'src/features/reviews/components/ReviewLinkDialogHost.tsx'),
      'utf8',
    );
    expect(src).toMatch(/if \(!url\) return null;/);
    expect(src).not.toMatch(/open=\{Boolean\(url\)\}/);
  });
});
