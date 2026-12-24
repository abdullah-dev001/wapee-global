/**
 * Step 0 — Landing page pricing. Read-only (no account, no writes).
 * Prices are shown in USD only, whatever the visitor's time zone: no currency toggle, no AED.
 */
import { join } from 'node:path';
import { newPage, open } from '../browser.mjs';

export async function landingPricing(ctx) {
  const page = await newPage(ctx.browser, { mobile: true, timezoneId: 'Asia/Dubai' });
  ctx.lastPage = page;
  await open(page, `${ctx.env.siteUrl}/`);
  await page.locator('#plans .n-plan-name').first().waitFor({ state: 'visible' });

  const plans = await page.locator('#plans').innerText();
  ctx.check('Plans are priced in USD', plans.includes('$'), plans.slice(0, 80));
  ctx.check('No AED price for Asia/Dubai', !plans.includes('AED'));
  ctx.check('No currency toggle', (await page.locator('[data-currency]').count()) === 0);
  ctx.check(
    'Fineprint says prices are in USD',
    (await page.locator('#pricing-fineprint').innerText()).includes('USD'),
  );
  const href = await page.locator('#plans .n-plan a.auth-out').nth(1).getAttribute('href');
  ctx.check('Team plan button goes to signup', href === '/signup?plan=team&interval=month', href);
  await page.screenshot({ path: join(ctx.dir, 'step0-landing-375.png'), fullPage: false });
  await page.context().close();
}
