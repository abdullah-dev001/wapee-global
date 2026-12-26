/**
 * "Booking chat" section: copy on the left, a phone mock of the real chat on the right (HTML/CSS
 * only, sample content like the hero calendar). No prices here: landingClient.ts adds the monthly
 * price to #chat-price from get_public_pricing().
 *
 * The phone is a `.reveal` element, so its parts play once when it first scrolls into view.
 * Without JS, or with reduced motion, everything is simply shown.
 */
import { attr, tx, type PageContext } from './context.ts';

const CHECK =
  '<svg class="n-ck" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

export function chatSection(ctx: PageContext): string {
  const c = ctx.s.chat;
  const m = c.mock;
  const points = [c.points.answers, c.points.times, c.points.anySite]
    .map((p) => `<li>${CHECK}<span>${tx(ctx, p)}</span></li>`)
    .join('');
  const price = `<li>${CHECK}<span id="chat-price" data-template="${attr(c.points.priced)}">${tx(ctx, c.points.price)}</span></li>`;
  const services = m.services
    .map(
      (s, i) =>
        `<span class="n-ph-card${i === 0 ? ' n-ph-on' : ''}"><strong>${tx(ctx, s.name)}</strong>${tx(ctx, s.length)}</span>`,
    )
    .join('');
  const times = m.times
    .map((t, i) => `<span class="n-ph-time${i === 1 ? ' n-ph-on' : ''}">${tx(ctx, t)}</span>`)
    .join('');
  return `<section class="n-chat" id="chat" aria-labelledby="chat-title">
<div class="n-chat-row">
<div>
  <h2 id="chat-title" class="n-h2">${tx(ctx, c.title)}</h2>
  <p class="n-chat-lead">${tx(ctx, c.lead)}</p>
  <ul class="n-chat-list">${points}${price}</ul>
  <a class="n-btn auth-out" href="${attr(ctx.paths.signup)}">${tx(ctx, c.cta)}</a>
  <a class="n-btn auth-in" href="${attr(ctx.paths.dashboard)}">${tx(ctx, ctx.s.hero.dashboard)}</a>
</div>
<div class="n-phone reveal" role="img" aria-label="${tx(ctx, m.label)}">
  <div class="n-ph-screen" aria-hidden="true">
    <div class="n-ph-head"><strong>${tx(ctx, m.business)}</strong><span>${tx(ctx, m.subtitle)}</span></div>
    <div class="n-ph-log">
      <p class="n-ph-bot n-ph-1">${tx(ctx, m.greeting)}</p>
      <p class="n-ph-me n-ph-2">${tx(ctx, m.ask)}</p>
      <div class="n-ph-row n-ph-3">${services}</div>
      <div class="n-ph-times n-ph-4">${times}</div>
      <div class="n-ph-done n-ph-5"><strong>${tx(ctx, m.booked)}</strong>${tx(ctx, m.bookedMeta)}</div>
    </div>
  </div>
</div>
</div>
</section>`;
}

const parts = [1, 2, 3, 4, 5]
  .map((n) => `.js .n-phone.is-visible .n-ph-${n}{animation-delay:${((n - 1) * 0.55).toFixed(2)}s}`)
  .join('');

export const chatCss = [
  '.n-pills{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}',
  '.n-new{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border-radius:10px;background:#024751;color:#fff;font-size:14px;font-weight:600;text-decoration:none}.n-new:hover{color:#d8ff29}',
  '.n-chat{max-width:1160px;margin:0 auto;padding:88px 24px 0;box-sizing:border-box;scroll-margin-top:16px}',
  '.n-chat-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;align-items:center;padding:48px;border-radius:30px;background:linear-gradient(160deg,#eef8f6,#f4fbdc)}',
  '.n-chat-lead{margin:20px 0 0;font-size:19px;color:#3f5358}',
  '.n-chat-list{margin:24px 0 30px;padding:0;list-style:none}.n-chat-list li{padding:8px 0;display:flex;gap:10px}',
  '.n-phone{justify-self:center;width:100%;max-width:320px;padding:10px;border-radius:40px;background:#0c1f23;box-shadow:0 24px 50px rgba(2,71,81,.25);box-sizing:border-box}',
  '.n-ph-screen{overflow:hidden;border-radius:31px;background:#f8fafb;font-size:14px;line-height:1.35}',
  '.n-ph-head{padding:18px 18px 14px;background:#024751;color:#fff}.n-ph-head strong{display:block;font-size:17px;font-weight:600}.n-ph-head span{font-size:13px;color:#b9d3d3}',
  '.n-ph-log{min-height:400px;padding:16px 14px 20px;display:flex;flex-direction:column;gap:10px}',
  '.n-ph-log p{margin:0;max-width:85%;padding:10px 13px;border-radius:14px}',
  '.n-ph-bot{align-self:flex-start;border:1px solid #e1e9e6;background:#fff;border-bottom-left-radius:4px!important}',
  '.n-ph-me{align-self:flex-end;background:#024751;color:#fff;border-bottom-right-radius:4px!important}',
  '.n-ph-row{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
  '.n-ph-card{padding:10px 12px;border:1px solid #d5e1de;border-radius:12px;background:#fff;color:#4b5f64;font-size:13px}.n-ph-card strong{display:block;color:#0c1f23;font-size:14px;font-weight:600}',
  '.n-ph-times{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}',
  '.n-ph-time{padding:9px 0;border:1px solid #d5e1de;border-radius:10px;background:#fff;text-align:center;font-weight:600;color:#024751;font-size:13px}',
  '.n-ph-card.n-ph-on{border-color:#024751;box-shadow:inset 0 0 0 1px #024751}',
  '.n-ph-time.n-ph-on{border-color:#d8ff29;background:#d8ff29}',
  '.n-ph-done{padding:13px 14px;border-radius:14px;background:#d8ff29;color:#024751}.n-ph-done strong{display:block;font-size:17px}',
  '@media (prefers-reduced-motion:no-preference){.js .n-phone.reveal{opacity:1;transform:none;transition:none}.js .n-phone :is(.n-ph-1,.n-ph-2,.n-ph-3,.n-ph-4,.n-ph-5){opacity:0}.js .n-phone.is-visible :is(.n-ph-1,.n-ph-2,.n-ph-3,.n-ph-4,.n-ph-5),.reveal-all .n-phone :is(.n-ph-1,.n-ph-2,.n-ph-3,.n-ph-4,.n-ph-5){animation:n-pop .45s ease-out both}' +
    parts +
    '@keyframes n-pop{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}}',
  '@media (prefers-reduced-motion:reduce){.js .n-phone.reveal{opacity:1;transform:none}}',
  '@media (max-width:900px){.n-chat-row{grid-template-columns:minmax(0,1fr);gap:32px;padding:32px 20px}}',
  '@media (max-width:560px){.n-chat{padding:56px 12px 0}.n-chat-row{padding:28px 14px}}',
].join('');
