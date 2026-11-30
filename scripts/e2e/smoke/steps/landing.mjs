/**
 * Step 0 — Landing page display currency. Read-only (no account, no writes).
 * Asia/Dubai opens in AED with the "billed in USD" note; Asia/Karachi opens in USD and the
 * toggle switches to AED ("AED 143" for the Team plan at launch prices). Billing stays USD.
 */
import { join } from 'node:path';
import { newPage, open } from '../browser.mjs';

const TEAM_AED = 'AED 143';

async function loadPricing(ctx, timezoneId, mobile) {
  const page = await newPage(ctx.browser, { mobile, timezoneId });
  ctx.lastPage = page;
  await open(page, `${ctx.env.siteUrl}/`);
  await page.locator('#plans .plan-name').first().waitFor({ state: 'visible' });
  return page;
}

const pressed = (page) => page.locator('[data-currency][aria-pressed="true"]').textContent();
// Intl puts a no-break space between "AED" and the amount.
const teamText = async (page) =>
  (await page.locator('#plans .plan').nth(1).innerText()).replace(/\s+/g, ' ');

export async function landingCurrency(ctx) {
  const dubai = await loadPricing(ctx, 'Asia/Dubai', true);
  ctx.check('Asia/Dubai opens in AED', (await pressed(dubai)) === 'AED');
  ctx.check(`Team plan shows "${TEAM_AED}"`, (await teamText(dubai)).includes(TEAM_AED));
  ctx.check(
    'AED note "Billed in USD" is shown',
    (await dubai.locator('#currency-note').innerText()).includes('Billed in USD'),
  );
  await dubai.screenshot({ path: join(ctx.dir, 'step0-landing-aed-375.png'), fullPage: false });
  await dubai.context().close();

  const karachi = await loadPricing(ctx, 'Asia/Karachi', false);
  ctx.check('Asia/Karachi opens in USD', (await pressed(karachi)) === 'USD');
  ctx.check('USD mode shows no AED', !(await teamText(karachi)).includes('AED'));
  await karachi.locator('[data-currency="AED"]').click();
  const after = await teamText(karachi);
  ctx.check(`Toggle to AED shows "${TEAM_AED}"`, after.includes(TEAM_AED), after.slice(0, 80));
  const href = await karachi.locator('#plans .plan a.auth-out').nth(1).getAttribute('href');
  ctx.check(
    'Team plan button still goes to signup',
    href === '/signup?plan=team&interval=month',
    href,
  );
  await karachi.context().close();
}
