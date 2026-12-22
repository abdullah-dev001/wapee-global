/**
 * Final call to action. Holiday scene (n-xmas) and the plain version (n-normal) are both rendered
 * while the offer runs; landingClient.ts removes the scene and shows the plain one after endsAt.
 * Fireworks and snow animate only transform and opacity, only without reduced motion.
 */
import { holiday } from '../holiday.ts';
import { attr, tx, type PageContext } from './context.ts';

const SCENE = `<svg class="n-cta-art" aria-hidden="true" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMax slice"><g class="n-burst" style="transform-origin:250px 170px;animation-delay:0s"><path d="M282 170L320 170M277 186L311 205M266 197L285 231M250 202L250 240M234 197L215 231M223 186L189 205M218 170L180 170M223 154L189 135M234 143L215 109M250 138L250 100M266 143L285 109M277 154L311 135" fill="none" stroke="#d8ff29" stroke-width="3.5" stroke-linecap="round"/></g><g class="n-burst" style="transform-origin:640px 110px;animation-delay:1.2s"><path d="M680 110L730 110M675 130L718 155M660 145L685 188M640 150L640 200M620 145L595 188M605 130L562 155M600 110L550 110M605 90L562 65M620 75L595 32M640 70L640 20M660 75L685 32M675 90L718 65" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/></g><g class="n-burst" style="transform-origin:1020px 190px;animation-delay:2.1s"><path d="M1054 190L1095 190M1049 207L1085 228M1037 219L1058 255M1020 224L1020 265M1003 219L982 255M991 207L955 228M986 190L945 190M991 173L955 152M1003 161L982 125M1020 156L1020 115M1037 161L1058 125M1049 173L1085 152" fill="none" stroke="#ffd257" stroke-width="3.5" stroke-linecap="round"/></g><g class="n-burst" style="transform-origin:430px 300px;animation-delay:0.7s"><path d="M455 300L485 300M451 312L478 328M442 321L458 348M430 325L430 355M418 321L402 348M409 312L382 328M405 300L375 300M409 288L382 272M418 279L402 252M430 275L430 245M442 279L458 252M451 288L478 272" fill="none" stroke="#9fe3d3" stroke-width="3.5" stroke-linecap="round"/></g><g class="n-burst" style="transform-origin:870px 310px;animation-delay:1.7s"><path d="M897 310L930 310M893 324L922 340M884 333L900 362M870 337L870 370M856 333L840 362M847 324L818 340M843 310L810 310M847 296L818 280M856 287L840 258M870 283L870 250M884 287L900 258M893 296L922 280" fill="none" stroke="#d8ff29" stroke-width="3.5" stroke-linecap="round"/></g><path d="M0 560c170-84 330-60 500-10 210-90 480-90 780 14v236H0z" fill="#1c747a"/><path d="M0 640c220-90 420-60 640-26 230-50 430-50 640 10v176H0z" fill="#a8d3d2"/><g transform="translate(150 640) scale(1.4)"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="#0a5a63"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".85"/></g><g transform="translate(300 610) scale(1.1)"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="#14737b"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".85"/></g><g transform="translate(980 600) scale(1.2)"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="#0a5a63"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".85"/></g><g transform="translate(1120 640) scale(1.5)"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="#14737b"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".85"/></g><g transform="translate(1230 615) scale(1.0)"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="#0a5a63"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".85"/></g><g transform="translate(540 500)"><rect x="6" y="50" width="188" height="150" fill="#024751"/><rect x="6" y="50" width="60" height="150" fill="#01363e"/><rect x="20" y="100" width="42" height="100" rx="4" fill="#ffd257"/><path d="M41 100v100M20 146h42" stroke="#024751" stroke-width="4"/><rect x="82" y="100" width="98" height="64" rx="4" fill="#ffd257"/><path d="M131 100v64" stroke="#024751" stroke-width="4"/><path d="M100 164v-20c0-10 18-10 18 0v20zM148 164v-26c0-11 20-11 20 0v26z" fill="#b8791c"/><path d="M0 78h200l-10 22c-10 8-25 8-30 0-8 8-22 8-30 0-8 8-22 8-30 0-8 8-22 8-30 0-8 8-22 8-30 0-8 8-20 8-30 0z" fill="#d6362c"/><path d="M40 78h40l-5 22c-6 7-20 7-29 0zM120 78h40l-3 22c-8 7-20 7-28 0z" fill="#fff"/><path d="M-8 52C-12 30 10 26 36 24c40-14 96-16 134 0 24 2 44 8 38 28-6 10-16 8-22 0-8 10-24 14-32 0-12 12-22 6-30 2-10 14-28 10-34-2-12 10-26 8-36 0-10 14-26 8-30 0-8 8-24 12-32 0z" fill="#fff"/></g><path d="M0 724c200-70 400-34 640-26 260-40 460-30 640 20v82H0z" fill="#fff"/></svg>`;

function rnd(i: number, k: number): number {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function flakes(): string {
  return Array.from({ length: 36 }, (_, i) => {
    const t = 14 + rnd(i, 4) * 14;
    const s = 4 + rnd(i, 2) * 6;
    return `<span class="n-cflake" style="left:${(rnd(i, 1) * 100).toFixed(1)}%;top:${(rnd(i, 2) * 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;opacity:${(0.55 + rnd(i, 5) * 0.4).toFixed(2)};animation-duration:${t.toFixed(1)}s;animation-delay:${(-t / 2).toFixed(1)}s"></span>`;
  }).join('');
}

export function newCta(ctx: PageContext): string {
  const c = ctx.s.cta2;
  const on = holiday.on;
  const date = new Date(holiday.endsAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const normal = `<section class="n-cta-n n-normal"${on ? ' hidden' : ''} aria-labelledby="cta-n-title">
<h2 id="cta-n-title" class="n-cta-h">${tx(ctx, c.nTitle)}</h2>
<p class="n-cta-p">${tx(ctx, c.nBody)}</p>
<a class="n-btn n-cta-btn auth-out" href="${attr(ctx.paths.signup)}">${tx(ctx, c.nButton)}</a>
<a class="n-btn n-cta-btn auth-in" href="${attr(ctx.paths.dashboard)}">${tx(ctx, c.dashboard)}</a>
</section>`;
  if (!on) return normal;
  return `<section class="n-xmas n-cta-x" data-anim aria-labelledby="cta-x-title">
${SCENE}
<div class="n-cflakes" aria-hidden="true">${flakes()}</div>
<div class="n-cta-copy">
<h2 id="cta-x-title" class="n-cta-h">${tx(ctx, c.xTitle)}</h2>
<p class="n-cta-p">${tx(ctx, c.xBody, { percent: holiday.percentOff, months: holiday.months, date, code: holiday.code })}</p>
<a class="n-btn-lime n-cta-btn auth-out" href="${attr(ctx.paths.signup)}">${tx(ctx, c.xButton)}</a>
<a class="n-btn-lime n-cta-btn auth-in" href="${attr(ctx.paths.dashboard)}">${tx(ctx, c.dashboard)}</a>
</div>
</section>
${normal}`;
}
