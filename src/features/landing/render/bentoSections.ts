/**
 * New landing sections: "who it's for" strip, the four number cards and the features bento.
 * No price appears here: the team price is filled in by landingClient.ts from get_public_pricing().
 * Holiday-only parts carry the class "n-xmas" (removed by the client when the offer ends).
 */
import { holiday } from '../holiday.ts';
import { tx, type PageContext } from './context.ts';

const WHO_KEYS = ['salons', 'beauty', 'clinics', 'fitness', 'tutoring', 'repair'] as const;
const BAR_HEIGHTS = [38, 58, 46, 78, 100, 70, 30] as const;
const PEAK = 4;

export function newWho(ctx: PageContext): string {
  const w = ctx.s.who;
  const items = WHO_KEYS.map((k) => `<li>${tx(ctx, w.items[k])}</li>`).join('');
  return `<section class="n-who" aria-label="${tx(ctx, w.intro)}">
<p class="n-who-intro">${tx(ctx, w.intro)}</p>
<ul class="n-who-list">${items}</ul>
</section>
${numbers(ctx)}`;
}

function numbers(ctx: PageContext): string {
  const n = ctx.s.numbers;
  const on = holiday.on;
  const cap = on
    ? `<span class="n-xmas">${tx(ctx, n.teamCapOffer, { months: holiday.months, code: holiday.code })}</span><span class="n-normal" hidden>${tx(ctx, n.teamCap)}</span>`
    : `<span class="n-normal">${tx(ctx, n.teamCap)}</span>`;
  const offerAttrs = on ? ` data-pct="${holiday.percentOff}" data-ends="${holiday.endsAt}"` : '';
  return `<section class="n-nums" aria-labelledby="nums-title">
<div class="n-grid-lines" aria-hidden="true"></div>
<div class="n-nums-row">
<h2 id="nums-title" class="n-nums-title">${tx(ctx, n.titleA)} <span>${tx(ctx, n.titleB)}</span></h2>
<div class="n-nums-cards">
<div class="n-num n-num-lime n-stag"><span class="n-big">0%</span><span class="n-cap">${tx(ctx, n.commission)}</span></div>
<div class="n-num n-num-light n-stag"><span class="n-big">24/7</span><span class="n-cap">${tx(ctx, n.always)}</span></div>
<div class="n-num n-num-dark" id="team-card"${offerAttrs}><span class="n-big"><span class="n-big-sm n-skel" id="team-now" data-fail="${tx(ctx, n.teamFail)}" aria-live="polite"></span> <s class="n-was" id="team-was" hidden></s></span><span class="n-cap">${cap}</span></div>
<div class="n-num n-num-light"><span class="n-big">${n.trialDays}</span><span class="n-cap">${tx(ctx, n.trial)}</span></div>
</div>
</div>
</section>`;
}

function gift(): string {
  return `<g class="n-xmas" fill="#d6362c"><polygon points="127,70 136,74.500 136,100 127,95.500"></polygon><polygon points="173,70 164,74.500 164,100 173,95.500"></polygon><polygon points="127,69 136,73.500 173,55 164,50.500"></polygon><polygon points="173,69 164,73.500 127,55 136,50.500"></polygon><path d="M150 61c-9-20-28-19-26-9 2 8 15 11 26 9zM150 61c9-20 28-19 26-9-2 8-15 11-26 9z" stroke="#8f1a14" stroke-width="1"></path></g>`;
}

function isoDrawing(): string {
  return `<svg class="n-iso-art" aria-hidden="true" viewBox="0 0 300 190"><g stroke="#a9cfcf" stroke-width="1.2" stroke-linejoin="round"><polygon points="150,96 262,152 150,208 38,152" fill="#0a5a63"></polygon><polygon points="150,66 262,122 150,178 38,122" fill="#14737b" fill-opacity=".9"></polygon><path d="M38 122v30M262 122v30M150 178v30" fill="none"></path><path d="M75 103.500 187 159.500M112 85 224 141M94 150 206 94" fill="none" stroke-opacity=".6"></path></g><g stroke="#024751" stroke-width="1.200" stroke-linejoin="round"><path d="M113 62v26l37 18.500 37-18.500V62l-37 18.500z" fill="#a9d61a"></path><polygon points="150,43.500 187,62 150,80.500 113,62" fill="#d8ff29"></polygon></g>${holiday.on ? gift() : ''}</svg>`;
}

export function newFeatures(ctx: PageContext): string {
  const b = ctx.s.features.bento;
  const services = b.page.services
    .map(
      (s) =>
        `<div class="n-svc"><span>${tx(ctx, s.name)}</span><span>${tx(ctx, s.time)}</span></div>`,
    )
    .join('');
  const days = b.reports.days;
  const bars = [days.mon, days.tue, days.wed, days.thu, days.fri, days.sat, days.sun]
    .map(
      (d, i) =>
        `<div class="n-bar"><div class="n-bar-fill${i === PEAK ? ' n-bar-peak' : ''}" style="height:${BAR_HEIGHTS[i]}%"></div>${tx(ctx, d)}</div>`,
    )
    .join('');
  return `<section id="features" class="n-feat" aria-labelledby="features-title">
<div class="n-feat-line" aria-hidden="true"></div>
<div class="n-feat-box">
<span class="n-feat-dot" aria-hidden="true"></span>
<h2 id="features-title" class="n-h2 n-feat-title">${tx(ctx, b.title)}</h2>
<p class="n-lead n-feat-sub">${tx(ctx, b.subtitle)}</p>
<div class="n-bento">
<article class="n-card n-card-tall">
<div class="n-mock"><div class="n-mock-bar">${tx(ctx, b.page.url)}</div>
<div class="n-mock-hero"><strong>${tx(ctx, b.page.name)}</strong><span>${tx(ctx, b.page.tagline)}</span><div class="n-mock-btn">${tx(ctx, b.page.book)}</div></div>
<div class="n-mock-list">${services}</div></div>
<div><h3 class="n-card-h n-card-h-lg">${tx(ctx, b.page.title)}</h3><p class="n-card-p">${tx(ctx, b.page.body)}</p></div>
</article>
<article class="n-card n-card-wide">
<div class="n-reports-copy"><h3 class="n-card-h">${tx(ctx, b.reports.title)}</h3><p class="n-card-p">${tx(ctx, b.reports.body)}</p></div>
<div class="n-chart"><strong>${tx(ctx, b.reports.chart)}</strong><div class="n-bars">${bars}</div></div>
</article>
<article class="n-card n-card-wa">
<div><h3 class="n-card-h">${tx(ctx, b.whatsapp.title)}</h3><p class="n-card-p">${tx(ctx, b.whatsapp.body)}</p></div>
<div class="n-wa"><div class="n-wa-msg">${tx(ctx, b.whatsapp.message)}</div></div>
</article>
<article class="n-card n-card-iso">
<h3 class="n-card-h n-card-h-lg">${tx(ctx, b.double.title)}</h3>
<p class="n-card-p">${tx(ctx, b.double.body)}</p>
${isoDrawing()}
</article>
</div>
</div>
</section>`;
}
