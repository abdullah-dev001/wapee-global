/**
 * Hero of the new landing design: teal sky, offer pill, headline, buttons and the sample
 * calendar card with the "what your customer sees" panel.
 *
 * Holiday parts (lights, ornament, gifts, tile snow, card snow, falling snow and the offer
 * wording) carry the class "n-xmas" and are only rendered while `holiday.on`. When the offer
 * ends, landingClient.ts removes every .n-xmas and un-hides every .n-normal.
 * The calendar is sample content, not data. No prices anywhere in here.
 */
import { holiday } from '../holiday.ts';
import { attr, tx, type PageContext } from './context.ts';

/** Lucide-style 24x24 stroke paths for the four tiles. */
const TILE_ICONS = {
  spa: 'M12 21c-5 0-8-3-9-8 4 0 7 1.5 9 5 2-3.5 5-5 9-5-1 5-4 8-9 8zM12 18c-3-4-3-9 0-14 3 5 3 10 0 14z',
  scissors:
    'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  book: 'M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
  car: 'M5 17H3v-5l2-5h11l4 5h1v5h-2M9 17h6M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM3.5 12H20',
} as const;

const TILES: readonly {
  icon: keyof typeof TILE_ICONS;
  side: 'l' | 'r';
  x: string;
  top: string;
  w: string;
  o: number;
}[] = [
  { icon: 'spa', side: 'l', x: '6%', top: '56px', w: '96px', o: 0.5 },
  { icon: 'scissors', side: 'l', x: '2%', top: '208px', w: '132px', o: 0.8 },
  { icon: 'book', side: 'r', x: '6%', top: '56px', w: '96px', o: 0.5 },
  { icon: 'car', side: 'r', x: '2%', top: '208px', w: '132px', o: 0.8 },
];

const GIFTS = [
  { side: 'l', x: '9%', a: '#0f7078', b: '#024751', c: '#2f9497', r: '#d8ff29' },
  { side: 'r', x: '9%', a: '#c22a21', b: '#96190f', c: '#dc4b41', r: '#ffffff' },
] as const;

/** Deterministic pseudo-random, so the build output is stable. */
const rnd = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const FIRST_ROW_TOP = 2;
const HOUR_PX = 68;
const GRID_START_HOUR = 9;
const slotShift = (hour: number) => (hour - GRID_START_HOUR) * HOUR_PX;

/** Content shown only during the offer, with a plain version for after it. */
function xmasOr(on: boolean, offer: string, normal: string): string {
  return on
    ? `<span class="n-xmas">${offer}</span><span class="n-normal" hidden>${normal}</span>`
    : `<span class="n-normal">${normal}</span>`;
}

function lights(): string {
  const svgs = Array.from({ length: 12 }, (_, i) => {
    const a = `${-(i % 3) * 0.8}s`;
    const b = `${-(i % 3) * 0.8 - 1.2}s`;
    return `<svg viewBox="0 0 160 62" width="160" height="62"><path d="M0 0C40 34 120 34 160 0" fill="none" stroke="#0a3f47" stroke-width="2"/><g class="n-tw" style="animation-delay:${a}"><path d="M20 15c7 4 7 17-2 20-8-6-6-18 2-20z" fill="#d8ff29"/><path d="M80 25c8 5 8 18 0 23-8-5-8-18 0-23z" fill="#d6362c"/></g><g class="n-tw" style="animation-delay:${b}"><path d="M50 22c8 5 7 17-1 21-8-6-7-18 1-21z" fill="#fff"/><path d="M112 22c8 4 8 16 1 21-8-4-8-16-1-21z" fill="#ffd257"/><path d="M143 13c8 4 9 15 2 20-8-4-9-15-2-20z" fill="#0f8a86"/></g></svg>`;
  }).join('');
  return `<div class="n-xmas n-lights" aria-hidden="true">${svgs}</div>`;
}

function snow(): string {
  const flakes = Array.from({ length: 70 }, (_, i) => {
    const t = 16 + rnd(i, 4) * 16;
    const s = 4 + rnd(i, 2) * 7;
    return `<span class="n-flake" style="left:${(rnd(i, 1) * 100).toFixed(1)}%;top:${(rnd(i, 2) * 100).toFixed(1)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;opacity:${(0.55 + rnd(i, 5) * 0.45).toFixed(2)};animation-duration:${t.toFixed(1)}s;animation-delay:${(-t / 2).toFixed(1)}s"></span>`;
  }).join('');
  return `<div class="n-xmas n-snow" aria-hidden="true">${flakes}</div>`;
}

function ornament(ctx: PageContext): string {
  const h = ctx.s.hero2;
  return `<div class="n-xmas n-iso n-orn"><svg class="n-sway" role="img" aria-label="${tx(ctx, h.ornament, { percent: holiday.percentOff })}" viewBox="0 0 138 224"><path d="M69 0v74" stroke="#0a3f47" stroke-width="2"/><rect x="58" y="72" width="22" height="15" rx="3" fill="#ffd257"/><circle cx="69" cy="152" r="66" fill="#c22a21"/><path d="M69 86a66 66 0 0 1 0 132c40-22 40-110 0-132z" fill="#9c1c15" fill-opacity=".55"/><path d="M22 128c6-14 16-23 29-27" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="6" stroke-linecap="round"/><text x="69" y="160" text-anchor="middle" fill="#fff" font-size="44" font-weight="700" letter-spacing="-2">${holiday.percentOff}%</text><text x="69" y="185" text-anchor="middle" fill="#fff" font-size="20" font-weight="600">${tx(ctx, h.ornamentOff)}</text></svg></div>`;
}

function tiles(on: boolean): string {
  return TILES.map((t) => {
    const pos = t.side === 'l' ? `left:${t.x}` : `right:${t.x}`;
    const cap = on
      ? `<path class="n-xmas" d="M6 42 70 6l64 36c-3 12-11 5-16 12-6 9-14 1-20 10-6 9-14 1-20 12-4 8-12 8-16 0-6-11-14-3-20-12-6-9-14-1-20-10-5-7-13 0-16-12z" fill="#fff" stroke="#1d4a50" stroke-width="1.3" stroke-linejoin="round"/>`
      : '';
    return `<svg class="n-iso n-tile" aria-hidden="true" viewBox="0 0 140 108" style="${pos};top:${t.top};width:${t.w};opacity:${t.o}"><polygon points="70,30 132,65 70,100 8,65" fill="#a9d61a" style="filter:blur(5px)"/><path d="M6 42 70 6l64 36-64 36z" fill="#fff" stroke="#1d4a50" stroke-width="1.3" stroke-linejoin="round"/><path d="M6 42v22l64 38 64-38V42M70 78v24" fill="none" stroke="#1d4a50" stroke-width="1.3" stroke-linejoin="round"/>${cap}<g transform="translate(70 42) matrix(.87 .5 -.87 .5 0 0) scale(1.75) translate(-12 -12)"><path d="${TILE_ICONS[t.icon]}" fill="none" stroke="#024751" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`;
  }).join('');
}

function gifts(): string {
  return GIFTS.map((g) => {
    const pos = g.side === 'l' ? `left:${g.x}` : `right:${g.x}`;
    return `<svg class="n-xmas n-iso n-gift" aria-hidden="true" viewBox="0 0 160 168" style="${pos}"><ellipse cx="82" cy="140" rx="74" ry="24" fill="#0a3f47" fill-opacity=".16"/><polygon points="10,68 80,106 80,162 10,124" fill="${g.a}"/><polygon points="150,68 80,106 80,162 150,124" fill="${g.b}"/><polygon points="80,30 150,68 80,106 10,68" fill="${g.c}"/><g fill="${g.r}"><polygon points="37,82.7 53,91.3 53,147.3 37,138.7"/><polygon points="107,91.3 123,82.7 123,138.7 107,147.3"/><polygon points="37,82.7 53,91.3 123,53.3 107,44.7"/><polygon points="107,91.3 123,82.7 53,44.7 37,53.3"/></g><g fill="${g.r}" stroke="#0a3f47" stroke-opacity=".5" stroke-width="1.3" stroke-linejoin="round"><path d="M80 64C62 34 34 34 36 50c2 14 26 17 44 14z"/><path d="M80 64c18-30 46-30 44-14-2 14-26 17-44 14z"/><path d="M72 58h16v13H72z"/></g></svg>`;
  }).join('');
}

function calendar(ctx: PageContext, on: boolean): string {
  const h = ctx.s.hero2;
  const count = h.staff.reduce((n, s) => n + s.items.length, 0) + 1;
  const heads = h.staff
    .map((s, i) => `<div class="n-cal-name${i > 1 ? ' n-c3' : ''}">${tx(ctx, s.name)}</div>`)
    .join('');
  const cols = h.staff
    .map((s, i) => {
      const blocks = s.items
        .map(
          (b) =>
            `<div class="n-bk n-bk-${attr(b.k)}" style="top:${slotShift(b.t) + FIRST_ROW_TOP}px;height:${Math.round(b.d * HOUR_PX - 2)}px"><strong>${tx(ctx, b.who)}</strong>${tx(ctx, b.what)}</div>`,
        )
        .join('');
      const emma =
        s.name === 'Noah'
          ? `<div class="n-bk n-bk-n n-bk-new" id="hero-new-booking" style="top:${FIRST_ROW_TOP}px;height:${Math.round(0.75 * HOUR_PX - 2)}px;transform:translateY(${slotShift(h.defaultSlot)}px)"><strong>${tx(ctx, h.newBookingWho)}</strong>${tx(ctx, h.newBooking)}</div>`
          : '';
      return `<div class="n-cal-col${i > 1 ? ' n-c3' : ''}">${blocks}${emma}</div>`;
    })
    .join('');
  const hours = h.hours.map((x) => `<div>${tx(ctx, x)}</div>`).join('');
  const drift = on
    ? `<svg class="n-xmas n-drift" aria-hidden="true" viewBox="0 0 1160 48" preserveAspectRatio="none"><path d="M10 34C4 12 60 6 140 8 300 0 460 12 620 5c180-6 330 6 440 3 70 0 94 8 90 26-8 14-26 10-36 0-10-8-26-8-36 2-12 14-36 8-44-4-60-12-120-2-168-6-14 0-16 20-36 20s-20-18-40-18c-70 4-130-6-196 0-16 2-18 14-34 14s-18-12-36-13c-90-3-150 4-226-1-16 0-20 22-40 21-18-1-18-19-36-20-40-2-70 4-104 2-14 0-18 12-32 13-16 0-18-10-34-10-22 1-34 14-42 0z" fill="#fff"/></svg>`
    : '';
  const picked = h.slots.find((s) => s.v === h.defaultSlot) ?? h.slots[0];
  const slots = h.slots
    .map(
      (s) =>
        `<button class="n-slot" type="button" data-slot="${s.v}" data-label="${attr(s.label)}" aria-pressed="${s.v === h.defaultSlot}">${tx(ctx, s.label)}</button>`,
    )
    .join('');
  return `<div class="n-board" id="hero-board">
${drift}
<div class="n-cal-card">
  <div class="n-cal-head"><strong>${tx(ctx, h.calTitle)}</strong><span>${tx(ctx, h.calCount, { count })}</span></div>
  <div class="n-cal">
    <div></div>${heads}
    <div class="n-cal-hours">${hours}</div>${cols}
  </div>
</div>
<div class="n-panel">
  <span class="n-panel-label">${tx(ctx, h.panelLabel)}</span>
  <strong class="n-panel-title">${tx(ctx, h.panelService)}</strong>
  <span class="n-panel-meta">${tx(ctx, h.panelMeta)}</span>
  <span class="n-panel-pick">${tx(ctx, h.pick)}</span>
  <div class="n-slots">${slots}</div>
  <div class="n-booked" aria-live="polite"><div><strong id="hero-booked" data-template="${attr(h.booked)}">${tx(ctx, h.booked, { time: picked?.label ?? '' })}</strong>${tx(ctx, h.bookedNote)}</div></div>
</div>
</div>`;
}

export function newHero(ctx: PageContext): string {
  const h = ctx.s.hero2;
  const on = holiday.on;
  const date = new Date(holiday.endsAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const percent = holiday.percentOff;
  const pill = on
    ? `<a class="n-pill" href="#pricing"><span class="n-pill-tag n-xmas">${tx(ctx, h.pillOffer, { percent })}</span>${xmasOr(on, tx(ctx, h.pillText, { months: holiday.months, date }), tx(ctx, h.pillNormal))}</a>`
    : `<a class="n-pill" href="#pricing">${xmasOr(on, '', tx(ctx, h.pillNormal))}</a>`;
  return `<section class="n-hero" id="top" aria-labelledby="hero-title" data-motion>
${on ? lights() : ''}${on ? snow() : ''}${on ? ornament(ctx) : ''}${tiles(on)}${on ? gifts() : ''}
<div class="n-hero-copy">
  <div class="n-pills">${pill}<a class="n-new" href="#chat">${tx(ctx, h.newBadge)}</a></div>
  <h1 class="n-h1" id="hero-title">${tx(ctx, h.title)}</h1>
  <p class="n-hero-lead">${tx(ctx, h.lead)}</p>
  <div class="n-hero-cta">
    <a class="n-btn auth-out" href="${attr(ctx.paths.signup)}">${xmasOr(on, tx(ctx, h.ctaOffer, { percent }), tx(ctx, h.ctaNormal))}</a>
    <a class="n-btn auth-in" href="${attr(ctx.paths.dashboard)}">${tx(ctx, ctx.s.hero.dashboard)}</a>
    <a class="n-btn-line" href="#pricing">${tx(ctx, h.secondary)}</a>
  </div>
  <p class="n-hero-note">${tx(ctx, h.note)}</p>
</div>
${calendar(ctx, on)}
</section>`;
}
