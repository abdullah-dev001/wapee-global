/**
 * Motion + polish CSS for the landing page (built from theme tokens).
 *
 * Rules: animate only transform and opacity; calm loops (3-8 s); everything moving
 * sits behind `prefers-reduced-motion: no-preference`, so reduced-motion visitors get
 * the static final state. motionClient.ts pauses loops that are off screen
 * (`[data-motion]:not(.in-view)`) or while the tab is hidden (`html.page-hidden`).
 * Scroll reveals are gated by `html.js` (set before paint) and forced visible by
 * `html.reveal-all` (a 3 s safety net set in the head script) if the script fails.
 */
import { colors } from '../../../lib/theme/colors.ts';
import { shadowLevels } from '../../../lib/theme/shadowLevels.ts';
import { breakpoints, duration, spacing } from '../../../lib/theme/tokens.ts';
import { fontSize, letterSpacingEm } from '../../../lib/theme/typography.ts';

const px = (n: number) => `${n}px`;

/** `#rrggbb` + alpha as rgba(), for tints of the brand colours. */
function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const ease = 'cubic-bezier(.2,.8,.2,1)';

export const motionCss = `
/* Wordmark: text only, lime marker underline as the one accent */
.wordmark { position: relative; z-index: 0; display: inline-flex; align-items: center; min-height: 44px; font-weight: 700; font-size: ${px(fontSize['7xl'])}; letter-spacing: ${letterSpacingEm.tighter}em; color: var(--primary); text-decoration: none; line-height: 1; }
.wordmark::after { content: ""; position: absolute; z-index: -1; left: -2px; right: -2px; bottom: 11px; height: 7px; border-radius: 4px; background: var(--accent); }

/* Signed-in / signed-out variants: decided by the head script before first paint (html[data-auth]).
   Hidden variants are display:none, so they are neither focusable nor read out. No JS = signed out. */
html:not([data-auth="in"]) .auth-in, html[data-auth="in"] .auth-out { display: none; }
.nav-user { display: inline-flex; align-items: center; min-height: 44px; padding: 0 ${px(spacing[12])}; color: var(--text-2); font-weight: 600; max-width: 14em; }
.nav-user-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: ${px(breakpoints.desktop - 1)}) { .js .nav-actions .nav-user { justify-content: center; max-width: none; } }

/* Header: transparent at the top, white + blur + hairline once scrolled */
.site-header { background: transparent; border-bottom-color: transparent; backdrop-filter: none; transition: background-color ${duration.slow}ms ease, box-shadow ${duration.slow}ms ease, border-color ${duration.slow}ms ease; }
.site-header.is-scrolled, .no-js .site-header, .legal .site-header { background: ${tint(colors.surface, 0.82)}; backdrop-filter: saturate(1.6) blur(12px); -webkit-backdrop-filter: saturate(1.6) blur(12px); border-bottom-color: var(--border); box-shadow: ${shadowLevels.sm.web}; }
@media (max-width: ${px(breakpoints.desktop - 1)}) { .js .site-nav.open { background: var(--surface); } }

.hero::before { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background: radial-gradient(60% 55% at 78% 30%, ${tint(colors.primary, 0.09)} 0%, transparent 70%),
              radial-gradient(40% 40% at 12% 85%, ${tint(colors.secondary, 0.18)} 0%, transparent 70%),
              linear-gradient(180deg, var(--surface) 0%, var(--bg) 100%); }
.hero::after { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background-image: radial-gradient(${tint(colors.primary, 0.13)} 1px, transparent 1.2px); background-size: 22px 22px;
  -webkit-mask-image: radial-gradient(70% 70% at 70% 35%, #000 0%, transparent 75%); mask-image: radial-gradient(70% 70% at 70% 35%, #000 0%, transparent 75%); }

@media (prefers-reduced-motion: reduce) { html.js .reveal { opacity: 1; transform: none; transition: none; } }

/* Section headings: a small lime accent */

/* Hover: transform + shadow only */
.btn { transition: transform ${duration.base}ms ${ease}, box-shadow ${duration.base}ms ease, background-color ${duration.base}ms ease, color ${duration.base}ms ease, border-color ${duration.base}ms ease; }
.btn:hover { transform: translateY(-1px); box-shadow: ${shadowLevels.md.web}; }
.btn:active { transform: translateY(0); box-shadow: none; }
.nav-links a:hover, .btn-ghost:hover { transform: none; box-shadow: none; }

/* Scroll reveal (once). Never on the hero text: it is the LCP element. */
.js .reveal { opacity: 0; transform: translateY(18px); transition: opacity 700ms ${ease}, transform 700ms ${ease}; }
.js .reveal.is-visible, .reveal-all .reveal { opacity: 1; transform: none; }
.js .reveal-d1 { transition-delay: 90ms; } .js .reveal-d2 { transition-delay: 180ms; } .js .reveal-d3 { transition-delay: 270ms; }

/* Pause off screen and in background tabs */
.js [data-motion]:not(.in-view) *, .js [data-motion]:not(.in-view)::before, .js [data-motion]:not(.in-view)::after,
.page-hidden *, .page-hidden *::before, .page-hidden *::after { animation-play-state: paused !important; }
`;
