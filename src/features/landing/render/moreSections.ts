/**
 * New landing sections after the features bento: the icon arc, the roles accordion and the
 * add-ons grid shell. The add-on cards (names, prices) are filled by landingClient.ts from
 * get_public_pricing(); only skeletons are rendered here. Holiday parts carry "n-xmas".
 */
import { holiday } from '../holiday.ts';
import { tx, type PageContext } from './context.ts';

const P = {
  clients:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a6.5 6.5 0 0 1 3 6"/>',
  invoice:
    '<path d="M5.5 2.5h13v19l-3-2-3.5 2-3.5-2-3 2z"/><path d="M9 7.5h6M9 11.5h6M9 15.5h3.5"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  reports: '<path d="M3.5 3.5v17h17"/><path d="M8 16v-4M12.5 16V8M17 16v-6.5"/>',
  team: '<path d="M12 2.5 4.5 5.5v6c0 4.6 3.2 8.4 7.5 10 4.3-1.6 7.5-5.4 7.5-10v-6z"/><path d="m9 12 2 2 4-4"/>',
  pin: '<path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar:
    '<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M8 2.5v4M16 2.5v4M3.5 10h17"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
} as const;

const ARC = [
  'clients',
  'invoices',
  'commission',
  'reviews',
  'reports',
  'roles',
  'locations',
] as const;
const ARC_ICON = [P.clients, P.invoice, P.percent, P.star, P.reports, P.team, P.pin];
const ROLES = ['owner', 'reception', 'staff', 'customer'] as const;
const ROLE_ICON = [P.team, P.clients, P.calendar, P.phone];

/** Deterministic snow-globe dots (no Math.random: the page must build the same every time). */
function globe(): string {
  const dots = Array.from({ length: 24 }, (_, i) => {
    const x = 60 + ((i * 97) % 560);
    const y = 24 + ((i * 53) % 190);
    const r = 2 + (i % 3);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill-opacity=".85"/>`;
  }).join('');
  const trees = [
    [150, 296, '#0a5a63'],
    [250, 304, '#14737b'],
    [360, 300, '#0a5a63'],
    [470, 306, '#14737b'],
    [570, 298, '#0a5a63'],
  ]
    .map(
      ([x, y, c]) =>
        `<g transform="translate(${x} ${y})"><path d="M0-62 15-36H8L23-12H13L30 14H5v12H-5V14H-30L-13-12H-23L-8-36H-15Z" fill="${c}"/><path d="M0-62 15-36 7-39 0-34-6-40-15-36ZM-20-14l7-7 13 5 12-5 8 7-8 0-11 6-12-6z" fill="#fff" fill-opacity=".8"/></g>`,
    )
    .join('');
  return `<svg class="n-xmas n-globe" aria-hidden="true" viewBox="0 0 680 340"><g fill="#fff">${dots}</g>${trees}<path d="M96 340c60-52 140-44 226-58 110-10 190 18 262 58z" fill="#fff"/><path d="M52 250C62 150 120 76 196 42" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="7" stroke-linecap="round"/></svg>`;
}

function arc(ctx: PageContext): string {
  const a = ctx.s.more.arc;
  const tiles = ARC.map((k, i) => {
    const th = Math.PI * (0.07 + (0.86 * i) / (ARC.length - 1));
    const x = (50 - 41 * Math.cos(th)).toFixed(2);
    const y = (100 - 82 * Math.sin(th)).toFixed(2);
    const name = tx(ctx, a.items[k]);
    return `<span class="n-arc-tile" title="${name}" style="left:${x}%;top:${y}%"><svg role="img" aria-label="${name}" viewBox="0 0 24 24" fill="none" stroke="#0b7a75" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ARC_ICON[i]}</svg></span>`;
  }).join('');
  return `<section class="n-arc-sec" aria-labelledby="arc-title">
<div class="n-arc"><div class="n-arc-a" aria-hidden="true"></div><div class="n-arc-b" aria-hidden="true"></div>${holiday.on ? globe() : ''}${tiles}</div>
<h2 id="arc-title" class="n-h2 n-arc-h">${tx(ctx, a.title)}</h2>
<p class="n-lead n-arc-p">${tx(ctx, a.body)}</p>
</section>`;
}

function roles(ctx: PageContext): string {
  const r = ctx.s.more.roles;
  const cards = ROLES.map(
    (k, i) => `<button type="button" class="n-role" data-role aria-pressed="${i === 0}">
<svg class="n-role-iso" aria-hidden="true" viewBox="0 0 140 108"><polygon points="70,30 132,65 70,100 8,65" fill="#a9d61a" style="filter:blur(5px)"/><path class="n-role-ln" d="M6 42v22l64 38 64-38V42M70 78v24" fill="none" stroke-width="1.3" stroke-linejoin="round"/><polygon class="n-role-ln" points="70,6 134,42 70,78 6,42" fill="#f4fbe2" stroke-width="1.3" stroke-linejoin="round"/><g transform="translate(70 42) matrix(.87 .5 -.87 .5 0 0) scale(1.75) translate(-12 -12)" fill="none" stroke="#024751" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${ROLE_ICON[i]}</g></svg>
<span class="n-role-body"><span class="n-role-name">${tx(ctx, r.items[k].name)}</span><span class="n-role-text">${tx(ctx, r.items[k].text)}</span></span>
</button>`,
  ).join('');
  return `<section class="n-roles" aria-labelledby="roles-title">
<h2 id="roles-title" class="n-h2 n-roles-h">${tx(ctx, r.title)}</h2>
<div class="n-roles-row">${cards}</div>
</section>`;
}

function addons(ctx: PageContext): string {
  const a = ctx.s.more.addons;
  const skel = '<div class="n-addon n-addon-skel"></div>'.repeat(6);
  return `<section class="n-addons" id="n-addons" aria-labelledby="n-addons-title">
<div class="n-addons-cells" aria-hidden="true"></div>
<div class="n-addons-in">
<h2 id="n-addons-title" class="n-h2 n-addons-h">${tx(ctx, a.title)}</h2>
<p class="n-lead n-addons-sub">${tx(ctx, a.subtitle)}</p>
<div class="n-addons-grid" id="n-addons-grid" aria-busy="true">${skel}</div>
</div>
</section>`;
}

const STEPS = ['services', 'link', 'calendar'] as const;
const CHEVRON =
  '<svg class="n-step-ic" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path d="M9 6l6 6-6 6" fill="none" stroke="#4b5f64" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function how(ctx: PageContext): string {
  const h = ctx.s.more.how;
  const host = new URL(ctx.siteUrl).host;
  const buttons = STEPS.map(
    (k, i) =>
      `<button type="button" class="n-step" data-step="${k}" aria-expanded="${i === 0}"><span class="n-step-top">${tx(ctx, h.steps[k].name)}${CHEVRON}</span><span class="n-step-text">${tx(ctx, h.steps[k].text)}</span></button>`,
  ).join('');
  const panels = STEPS.map((k, i) => {
    const rows = h.steps[k].rows
      .map(
        (r, n) =>
          `<div class="n-prow${(k === 'link' && n === 0) || (k === 'calendar' && n === 3) ? ' n-prow-a' : ''}"><span>${tx(ctx, r[0] ?? '', { host })}</span><span>${tx(ctx, r[1] ?? '', { host })}</span></div>`,
      )
      .join('');
    return `<div class="n-pcard" data-step-panel="${k}"${i === 0 ? '' : ' hidden'}><strong>${tx(ctx, h.steps[k].panel)}</strong>${rows}</div>`;
  }).join('');
  return `<section id="how" class="n-how" aria-labelledby="how-title">
<h2 id="how-title" class="n-h2 n-how-h">${tx(ctx, h.title)}</h2>
<div class="n-how-row"><div class="n-steps">${buttons}</div><div class="n-panel-how">${panels}</div></div>
</section>`;
}

export function more(ctx: PageContext): string {
  return arc(ctx) + roles(ctx) + addons(ctx) + how(ctx);
}
