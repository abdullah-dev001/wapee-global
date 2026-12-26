/** Header, footer and the <head> of the landing page. */
import { colors } from '../../../lib/theme/colors.ts';
import { attr, tx, type PageContext } from './context.ts';
import { icon } from './icons.ts';
import { holiday } from '../holiday.ts';

/** Text-only wordmark (no icon): bold DM Sans, tight tracking, a small lime underline accent (CSS). */
export function logo(ctx: PageContext): string {
  return `<a class="wordmark" href="/" aria-label="${tx(ctx, ctx.s.nav.home)}">${attr(ctx.brandName)}</a>`;
}

/** Offer bar above the header (home page only). The countdown and removal at the end date run in landingClient. */
export function offerBar(ctx: PageContext): string {
  if (!holiday.on) return '';
  const h = ctx.s.holiday;
  const strings = {
    endsIn: h.endsIn,
    dayOne: h.dayOne,
    dayOther: h.dayOther,
    hourOne: h.hourOne,
    hourOther: h.hourOther,
    minuteOne: h.minuteOne,
    minuteOther: h.minuteOther,
  };
  return `<a class="n-offer" id="offer-bar" href="#pricing" data-ends="${attr(holiday.endsAt)}" data-strings="${attr(JSON.stringify(strings))}">
  <span class="n-offer-text"><strong>${tx(ctx, h.text, { percent: holiday.percentOff, months: holiday.months })}</strong> ${tx(ctx, h.sub, { code: holiday.code })}</span>
  <span class="n-offer-pill" id="offer-countdown" hidden></span>
</a>`;
}

export function header(ctx: PageContext): string {
  const n = ctx.s.nav;
  const link = (href: string, label: string) => `<li><a href="${href}">${tx(ctx, label)}</a></li>`;
  return `<header class="site-header n-header">
<div class="n-wrap header-row">
  ${logo(ctx)}
  <button class="menu-button" id="menu-button" type="button" aria-expanded="false" aria-controls="site-nav">
    <span class="sr-only">${tx(ctx, n.menu)}</span>${icon('menu', 'icon icon-menu')}${icon('close', 'icon icon-close')}
  </button>
  <nav class="site-nav" id="site-nav" aria-label="${tx(ctx, n.label)}">
    <ul class="nav-links">
      ${link('#chat', n.chat)}${link('#features', n.features)}${link('#how', n.how)}${link('#pricing', n.pricing)}${link('#faq', n.faq)}
    </ul>
    <div class="nav-actions">
      <a class="n-login auth-out" href="${attr(ctx.paths.login)}">${tx(ctx, n.login)}</a>
      <a class="n-btn auth-out" href="${attr(ctx.paths.signup)}">${tx(ctx, n.trial)}</a>
      <span class="nav-user auth-in"><span class="sr-only">${tx(ctx, n.signedInAs)} </span><span class="nav-user-name" data-user-name>${tx(ctx, n.account)}</span></span>
      <a class="n-btn auth-in" href="${attr(ctx.paths.dashboard)}">${tx(ctx, n.dashboard)}</a>
    </div>
  </nav>
</div>
</header>
${fillUserName()}`;
}

/**
 * Runs right after the header is parsed (before first paint): puts the signed-in name
 * found by the head script into every [data-user-name], with textContent only (never HTML).
 */
function fillUserName(): string {
  return `<script>(function(){var n=window.__landingUser;if(typeof n!=='string'||!n)return;var e=document.querySelectorAll('[data-user-name]');for(var i=0;i<e.length;i++){e[i].textContent=n;}})();</script>`;
}

export function footer(ctx: PageContext): string {
  const f = ctx.s.footer;
  const n = ctx.s.nav;
  const col = (title: string, links: string) =>
    `<div class="n-fcol"><strong>${tx(ctx, title)}</strong>${links}</div>`;
  const a = (href: string, label: string) => `<a href="${attr(href)}">${tx(ctx, label)}</a>`;
  return `<footer class="n-footer">
<div class="n-footer-in">
  <div class="n-fbrand"><a class="n-fwm" href="/" aria-label="${tx(ctx, n.home)}">${attr(ctx.brandName.toLowerCase())}<span>.</span></a><p>${tx(ctx, f.tagline)}</p></div>
  ${col(f.product, a('/#features', n.features) + a('/#how', n.how) + a('/#pricing', n.pricing) + a('/#faq', n.faq))}
  ${col(f.legal, a(ctx.paths.terms, f.terms) + a(ctx.paths.privacy, f.privacy) + a(ctx.paths.refund, f.refund))}
  ${col(f.contact, `<a href="mailto:${attr(ctx.supportEmail)}">${attr(ctx.supportEmail)}</a>` + a(ctx.paths.login, n.login))}
</div>
<p class="n-copy">${tx(ctx, f.copyright, { year: ctx.year })}</p>
</footer>`;
}

export type HeadOptions = {
  title: string;
  description: string;
  /** Path on the public site, e.g. "/" or "/refund". */
  path: string;
  css: string;
  /** Extra tags (preloads, JSON-LD, inline scripts), already safe HTML. */
  extra?: string;
  /** "index, follow" unless stated; every page `head()` builds is public. */
  robots?: string;
};

export function head(ctx: PageContext, o: HeadOptions): string {
  const url = `${ctx.siteUrl}${o.path}`;
  const image = `${ctx.siteUrl}/icons/og-image.png`;
  const imageAlt = tx(ctx, ctx.s.meta.ogImageAlt);
  return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${attr(o.title)}</title>
<meta name="description" content="${attr(o.description)}">
<link rel="canonical" href="${attr(url)}">
<meta name="robots" content="${attr(o.robots ?? 'index, follow')}">
<meta name="theme-color" content="${colors.primary}">
<meta name="color-scheme" content="light">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${attr(ctx.brandName)}">
<meta property="og:title" content="${attr(o.title)}">
<meta property="og:description" content="${attr(o.description)}">
<meta property="og:url" content="${attr(url)}">
<meta property="og:image" content="${attr(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${imageAlt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(o.title)}">
<meta name="twitter:description" content="${attr(o.description)}">
<meta name="twitter:image" content="${attr(image)}">
<meta name="twitter:image:alt" content="${imageAlt}">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
${o.extra ?? ''}
<style>${o.css}</style>
</head>`;
}
