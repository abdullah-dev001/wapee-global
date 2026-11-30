/**
 * Small Playwright helpers for the React Native Web screens.
 * RN Web renders form labels as aria-labels and Pressables as role=button, so most targets are
 * found by role + visible English text (the app's base locale). No testIDs are needed.
 */
import { chromium } from 'playwright';

export async function launch({ headed = false } = {}) {
  return chromium.launch({ headless: !headed });
}

/** A fresh, isolated browser context (own storage), desktop by default. */
export async function newPage(browser, { mobile = false, timezoneId = 'Europe/London' } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'en-GB',
    timezoneId,
    // "Copy link" buttons (manage link, booking link) are read back from the clipboard.
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return page;
}

/** Page-load limit; raise it on a slow connection with SMOKE_NAV_TIMEOUT_MS (default 45 s). */
const NAV_TIMEOUT_MS = Number(process.env.SMOKE_NAV_TIMEOUT_MS) || 45000;

/** Load a route and wait until the app has hydrated (typing before hydration gets wiped). */
export async function open(page, url) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: NAV_TIMEOUT_MS });
}

/** Type into the text field whose label is `label`. */
export async function fill(page, label, value) {
  const field = page.getByLabel(label, { exact: true }).first();
  // A pre-rendered page (signup, login) can still be hydrating — slowest right after a deploy,
  // while the bundle is cold on the CDN — and hydration wipes what was typed. Retype until it sticks.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await field.click();
    await field.fill('');
    await field.fill(value);
    await page.waitForTimeout(400);
    if ((await field.inputValue()) === value) return;
  }
  throw new Error(`Field "${label}" kept losing its value (page not hydrated)`);
}

export async function press(page, name, { exact = true } = {}) {
  await page.getByRole('button', { name, exact }).first().click();
}

/**
 * Pick `option` from the app's Select (a button labelled `label` that opens a sheet with a
 * virtualised list). Scrolls the list until the option is rendered.
 */
export async function pick(page, label, option, { hint } = {}) {
  await page.getByRole('button', { name: label, exact: true }).first().click();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // An option's accessible name is its label plus its hint line, e.g. "United Kingdom GBP · Europe/London".
  const all = page.getByRole('button', { name: new RegExp(`^${esc(option)}( |$)`) });
  const target = hint
    ? page.getByRole('button', { name: new RegExp(`^${esc(option)} .*${esc(hint)}`) }).first()
    : all.last();
  for (let i = 0; i < 80; i += 1) {
    if (await target.isVisible().catch(() => false)) {
      // How many options carry this exact label (duplicates are a data bug worth reporting).
      const count = await all.count();
      await target.click();
      return { count };
    }
    await page.mouse.move(720, 600);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(120);
  }
  throw new Error(`Option "${option}" not found in "${label}"`);
}

export async function waitForText(page, text, timeout = 20000) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });
}

/** Accessibility tree of the page — written next to failure screenshots for debugging. */
export async function ariaDump(page) {
  try {
    return await page.locator('body').ariaSnapshot();
  } catch {
    return '';
  }
}
