/**
 * The only rules that decide what the smoke test may create or delete.
 * Everything it creates is marked: business name "ZZ Test …", slug "zz-test-…",
 * emails "<gmail>+zz…@gmail.com". Nothing that fails these checks is ever deleted.
 */
export const NAME_PREFIX = 'ZZ Test';
export const SLUG_PREFIX = 'zz-test-';
export const MAX_SIGNUPS_PER_RUN = 2;

/** UTC stamp, e.g. 20261128031502 — unique per run, sortable. */
export function runStamp(date = new Date()) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}

/** `<local>+zz<tag><stamp>@gmail.com` for the configured test inbox. */
export function testEmail(emailBase, tag, stamp) {
  const [local, domain] = emailBase.split('@');
  return `${local}+zz${tag}${stamp}@${domain}`;
}

export function isTestEmail(email, emailBase) {
  if (typeof email !== 'string') return false;
  const [local, domain] = emailBase.toLowerCase().split('@');
  const e = email.toLowerCase();
  return e.startsWith(`${local}+zz`) && e.endsWith(`@${domain}`);
}

export function isTestBusiness(row) {
  return (
    !!row &&
    typeof row.slug === 'string' &&
    row.slug.startsWith(SLUG_PREFIX) &&
    typeof row.name === 'string' &&
    row.name.startsWith(NAME_PREFIX)
  );
}

export function assertTestBusiness(row) {
  if (!isTestBusiness(row))
    throw new Error('SAFETY: refusing to touch a business that is not ZZ Test / zz-test-');
}

export function assertTestEmail(email, emailBase) {
  if (!isTestEmail(email, emailBase))
    throw new Error('SAFETY: refusing to touch a user whose email is not a +zz test address');
}

/** Counts signups so a bug can never create more than MAX_SIGNUPS_PER_RUN accounts. */
export function signupBudget() {
  let used = 0;
  return () => {
    used += 1;
    if (used > MAX_SIGNUPS_PER_RUN)
      throw new Error(`SAFETY: more than ${MAX_SIGNUPS_PER_RUN} signups in one run`);
  };
}
