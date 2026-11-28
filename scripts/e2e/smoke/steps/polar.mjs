/**
 * Step 2b — the owner clicks Subscribe on Solo (monthly) in Settings → Billing, exactly as a
 * customer would. The `billing` Edge Function must answer with a Polar checkout URL on the
 * expected Polar server (production on prod, sandbox on DEV). Nothing is paid: the browser is
 * stopped before Polar's page loads, and the unpaid checkout session expires on its own.
 * Added after B-013 (prod checkout failed silently: Polar rejected the token).
 */
import { open, waitForText } from '../browser.mjs';

const POLAR_HOST = { prod: /^(buy\.)?polar\.sh$/, dev: /^sandbox\.polar\.sh$/ };

export async function polarCheckout(ctx) {
  const page = ctx.ownerPage;
  ctx.lastPage = page;
  // Never load Polar's checkout page (no payment form, no third-party page load).
  await page.context().route(/https:\/\/([a-z-]+\.)?polar\.sh\//, (route) => route.abort());

  await open(page, `${ctx.env.siteUrl}/settings/billing`);
  await waitForText(page, 'Choose a plan');
  await page.getByRole('radio', { name: 'Monthly', exact: true }).click();

  const answer = page.waitForResponse(
    (r) => r.url().includes('/functions/v1/billing') && r.request().method() === 'POST',
    { timeout: 30000 },
  );
  // Plans are listed Solo, Team, Business: the first Subscribe is Solo.
  await page.getByRole('button', { name: 'Subscribe', exact: true }).first().click();
  const res = await answer;

  const sent = res.request().postDataJSON() ?? {};
  ctx.check(
    'Request is a Solo monthly checkout',
    sent.action === 'checkout' && sent.args?.key === 'solo' && sent.args?.interval === 'month',
    `${sent.action} ${sent.args?.kind ?? ''} ${sent.args?.key ?? ''} ${sent.args?.interval ?? ''}`.trim(),
  );

  let body = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  const url = typeof body?.data?.url === 'string' ? body.data.url : null;
  if (url) ctx.secrets.push(url, new URL(url).pathname.split('/').pop() ?? '');
  const host = url ? new URL(url).host : null;
  ctx.check(
    'billing answered with a checkout URL',
    res.status() === 200 && body?.ok === true && !!url,
    url ? `HTTP ${res.status()}` : `HTTP ${res.status()} code ${body?.code ?? 'none'}`,
  );
  if (!url) throw new Error(`No checkout URL (HTTP ${res.status()}, code ${body?.code ?? 'none'})`);
  ctx.check(
    `Checkout is on the ${ctx.env.name === 'prod' ? 'production' : 'sandbox'} Polar server`,
    POLAR_HOST[ctx.env.name].test(host),
    host,
  );
  await page.context().unroute(/https:\/\/([a-z-]+\.)?polar\.sh\//);
}

/**
 * Step 2c (needs SMOKE_POLAR_TOKEN) — every product mapped in `billing_products` exists in the
 * Polar org the token belongs to, is not archived, and charges exactly the database price, using
 * the same `checkProductPrice` the `billing` function runs before a checkout. Read-only.
 */
export function polarProductsSkip(ctx) {
  return ctx.env.polarToken ? null : 'SMOKE_POLAR_TOKEN not set (optional)';
}

export async function polarProducts(ctx) {
  const { admin, env } = ctx;
  const { checkProductPrice } =
    await import('../../../../supabase/functions/_shared/billing/price.ts');
  const [{ data: mapped, error: e1 }, { data: plans, error: e2 }, { data: addons, error: e3 }] =
    await Promise.all([
      admin.from('billing_products').select('polar_product_id, kind, key, interval, active'),
      admin
        .from('plans')
        .select('key, price_monthly_minor, price_annual_minor, currency, priced_per_branch'),
      admin.from('addons').select('key, price_monthly_minor, price_annual_minor, currency'),
    ]);
  if (e1 || e2 || e3) throw new Error('Could not read billing_products / plans / addons');

  const problems = [];
  let ok = 0;
  for (const m of mapped.filter((r) => r.active)) {
    const label = `${m.kind} ${m.key} ${m.interval}`;
    const row = (m.kind === 'plan' ? plans : addons).find((x) => x.key === m.key);
    if (!row) {
      problems.push(`${label}: no ${m.kind} row in the DB`);
      continue;
    }
    const res = await fetch(`${env.polarApi}/products/${encodeURIComponent(m.polar_product_id)}`, {
      headers: { Authorization: `Bearer ${env.polarToken}`, Accept: 'application/json' },
    });
    if (res.status === 401) throw new Error('Polar rejected SMOKE_POLAR_TOKEN (401)');
    if (res.status === 404) {
      problems.push(`${label}: not found in this Polar org`);
      continue;
    }
    if (!res.ok) {
      problems.push(`${label}: Polar HTTP ${res.status}`);
      continue;
    }
    const check = checkProductPrice(await res.json(), {
      interval: m.interval,
      priceMinor: m.interval === 'year' ? row.price_annual_minor : row.price_monthly_minor,
      currency: row.currency,
      perSeat: m.kind === 'plan' && row.priced_per_branch === true,
    });
    if (check.ok) ok += 1;
    else problems.push(`${label}: ${check.code}`);
  }
  const total = mapped.filter((r) => r.active).length;
  ctx.check(
    `All ${total} mapped products exist in Polar ${ctx.env.name === 'prod' ? 'production' : 'sandbox'} at the DB price`,
    problems.length === 0,
    problems.length ? problems.join('; ') : `${ok}/${total} ok`,
  );
}
