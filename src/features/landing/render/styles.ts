/**
 * Landing page CSS, built from the app's theme tokens at build time (light only).
 * Relative `.ts` imports on purpose: this runs in plain Node (type stripping), not Metro.
 */
import { colors } from '../../../lib/theme/colors.ts';
import { shadowLevels } from '../../../lib/theme/shadowLevels.ts';
import { breakpoints, duration, layout, radius, spacing } from '../../../lib/theme/tokens.ts';
import { fontSize, letterSpacingEm, lineHeight } from '../../../lib/theme/typography.ts';

/** Page width and the big vertical rhythm, as multiples of the spacing scale. */
const pageMaxWidth = 1160;
const sectionGap = spacing[48] * 2;
const sectionGapMobile = spacing[48] + spacing[16];

const px = (n: number) => `${n}px`;

export const landingCss = `
:root {
  --primary: ${colors.primary};
  --primary-hover: ${colors.primaryHover};
  --primary-light: ${colors.primaryLight};
  --accent: ${colors.secondary};
  --accent-light: ${colors.secondaryLight};
  --bg: ${colors.background};
  --surface: ${colors.surface};
  --border: ${colors.border};
  --text: ${colors.textPrimary};
  --text-2: ${colors.textSecondary};
  --muted: ${colors.textMuted};
  --on-primary: ${colors.textOnPrimary};
  --error-bg: ${colors.errorLight};
  --error: ${colors.errorText};
  --shadow-sm: ${shadowLevels.sm.web};
  --shadow-md: ${shadowLevels.md.web};
  --shadow-lg: ${shadowLevels.lg.web};
  --r-sm: ${px(radius.sm)}; --r-md: ${px(radius.md)}; --r-lg: ${px(radius.lg)}; --r-xl: ${px(radius.xl)};
  --gutter: ${px(layout.pagePaddingMobile)};
  --section: ${px(sectionGapMobile)};
  color-scheme: light;
}
@media (min-width: ${px(breakpoints.tablet)}) {
  :root { --gutter: ${px(layout.pagePadding)}; --section: ${px(sectionGap)}; }
}
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-padding-top: ${px(layout.headerHeight + spacing[16])}; }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
body {
  margin: 0; background: var(--surface); color: var(--text);
  font-family: 'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: ${px(fontSize.xl)}; line-height: ${lineHeight.loose};
  -webkit-font-smoothing: antialiased; overflow-x: hidden;
}
img, svg { display: block; max-width: 100%; }
a { color: var(--primary); }
h1, h2, h3 { color: var(--primary); margin: 0; letter-spacing: ${letterSpacingEm.tighter}em; line-height: ${lineHeight.snug}; }
h3 { font-size: ${px(fontSize['3xl'])}; letter-spacing: ${letterSpacingEm.tight}em; }
p { margin: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.skip { position: absolute; left: var(--gutter); top: -${px(spacing[48])}; z-index: 100; background: var(--primary); color: var(--on-primary); padding: ${px(spacing[8])} ${px(spacing[16])}; border-radius: var(--r-md); }
.skip:focus { top: ${px(spacing[8])}; }
:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; border-radius: var(--r-sm); }
.wrap { max-width: ${px(pageMaxWidth)}; margin: 0 auto; padding: 0 var(--gutter); }

/* Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: ${px(spacing[8])};
  min-height: ${px(layout.minTouchTarget)}; padding: ${px(spacing[10])} ${px(spacing[20])};
  border-radius: var(--r-md); border: 1.5px solid transparent; font: inherit; font-weight: 600;
  font-size: ${px(fontSize.lg)}; line-height: ${lineHeight.compact}; text-decoration: none; cursor: pointer;
  transition: background-color ${duration.base}ms ease, color ${duration.base}ms ease, border-color ${duration.base}ms ease;
}
.btn-primary { background: var(--primary); color: var(--on-primary); }
.btn-primary:hover { background: var(--primary-hover); }

/* Header */
.site-header { position: sticky; top: 0; z-index: 50; background: rgba(255,255,255,0.94); backdrop-filter: saturate(1.4) blur(8px); border-bottom: 1px solid var(--border); }
.header-row { display: flex; align-items: center; gap: ${px(spacing[16])}; min-height: ${px(layout.headerHeight)}; }
.site-nav { margin-left: auto; display: flex; align-items: center; gap: ${px(spacing[4])}; }
.nav-links { display: flex; gap: ${px(spacing[4])}; list-style: none; margin: 0; padding: 0; }
.nav-links a { display: inline-flex; align-items: center; min-height: ${px(layout.minTouchTarget)}; padding: 0 ${px(spacing[12])}; color: var(--text-2); text-decoration: none; font-weight: 500; border-radius: var(--r-md); }
.nav-links a:hover { color: var(--primary); background: var(--primary-light); }
.nav-actions { display: flex; gap: ${px(spacing[8])}; margin-left: ${px(spacing[12])}; }
.menu-button { display: none; margin-left: auto; width: ${px(layout.minTouchTarget)}; height: ${px(layout.minTouchTarget)}; align-items: center; justify-content: center; border: 1px solid var(--border); background: var(--surface); border-radius: var(--r-md); color: var(--primary); cursor: pointer; }
.menu-button svg { width: 22px; height: 22px; }
.menu-button .icon-close, .menu-button[aria-expanded="true"] .icon-menu { display: none; }
.menu-button[aria-expanded="true"] .icon-close { display: block; }
@media (max-width: ${px(breakpoints.desktop - 1)}) {
  .js .menu-button { display: inline-flex; }
  .site-nav { flex-wrap: wrap; justify-content: flex-end; }
  .js .site-nav { display: none; position: absolute; left: 0; right: 0; top: 100%; background: var(--surface); border-bottom: 1px solid var(--border); box-shadow: var(--shadow-lg); padding: ${px(spacing[8])} var(--gutter) ${px(spacing[20])}; flex-direction: column; align-items: stretch; }
  .js .site-nav.open { display: flex; }
  .js .nav-links { flex-direction: column; }
  .js .nav-links a { width: 100%; font-size: ${px(fontSize['2xl'])}; }
  .js .nav-actions { flex-direction: column; margin: ${px(spacing[12])} 0 0; }
  .js .nav-actions .btn { width: 100%; }
}

/* Pricing */
.save { background: var(--accent); color: var(--primary); border-radius: ${px(radius.full)}; padding: 0 ${px(spacing[8])}; font-size: ${px(fontSize.sm)}; font-weight: 700; line-height: 1.7; }
.save[hidden] { display: none; }
.price-approx { color: var(--muted); font-size: ${px(fontSize.base)}; font-weight: 600; white-space: nowrap; }
.currency-note { text-align: center; color: var(--primary); font-weight: 600; margin-top: ${px(spacing[24])}; font-size: ${px(fontSize.lg)}; }
.currency-note[hidden] { display: none; }
.currency-note + .fineprint { margin-top: ${px(spacing[6])}; }
.fineprint { text-align: center; color: var(--text-2); margin-top: ${px(spacing[24])}; font-size: ${px(fontSize.lg)}; }
.skeleton { background: var(--border); border-radius: var(--r-md); }
@media (prefers-reduced-motion: no-preference) { .skeleton { animation: shimmer ${duration.skeletonPulse}ms ease-in-out infinite; } }
@keyframes shimmer { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
.sk-line { height: 14px; } .sk-title { height: 24px; width: 40%; } .sk-price { height: 44px; width: 55%; } .sk-btn { height: 44px; }
.pricing-error { max-width: 560px; margin: 0 auto ${px(spacing[24])}; text-align: center; background: var(--error-bg); color: var(--error); border-radius: var(--r-lg); padding: ${px(spacing[20])}; }
.pricing-error p + p { margin-top: ${px(spacing[8])}; color: var(--text-2); }
.pricing-error .btn { margin-top: ${px(spacing[16])}; }
.pricing-failed .plans, .pricing-failed .toggle-row, .pricing-failed .price-dependent,
.no-js .plans, .no-js .toggle-row, .no-js .price-dependent, .no-js .menu-button { display: none; }
table { width: 100%; border-collapse: collapse; font-size: ${px(fontSize.lg)}; }
th, td { padding: ${px(spacing[12])} ${px(spacing[16])}; text-align: start; vertical-align: top; border-bottom: 1px solid var(--border); line-height: ${lineHeight.normal}; }
tbody tr:last-child > * { border-bottom: 0; }
thead th { background: var(--bg); color: var(--primary); font-weight: 700; white-space: nowrap; }
tbody th { font-weight: 600; color: var(--text); }
.nowrap { white-space: nowrap; }
.cell-addon { white-space: nowrap; color: var(--text-2); font-size: ${px(fontSize.base)}; font-weight: 600; }
.cell-no { color: var(--muted); }

/* FAQ */

@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
`;

/** /refund (and any later legal page): the /privacy and /terms look. */
export const legalCss = `
.legal { background: var(--bg); }
.legal-main { max-width: ${px(layout.settingsMaxWidth)}; margin: 0 auto; padding: ${px(spacing[24])} var(--gutter) ${px(spacing[48] + spacing[16])}; }
.legal-main h1 { font-size: ${px(fontSize['7xl'])}; margin: 0 0 ${px(spacing[4])}; }
.legal-main h2 { font-size: ${px(fontSize['4xl'])}; margin: ${px(spacing[32])} 0 ${px(spacing[8])}; }
.legal-main p { margin: 0 0 ${px(spacing[12])}; }
.legal-main .muted { color: var(--text-2); font-size: ${px(fontSize.base)}; }
`;
