// Enrollment mode (waitlist vs. sales pages). Pure helpers, no Cloudflare APIs, so they can be unit tested.
//
// ENROLLMENT_OPEN (Cloudflare Pages variable)
//   "false"  -> enrollment is CLOSED: grokforclosers.com shows the waitlist page, the campaign pages redirect home.
//   anything else (missing, "true", empty, a typo) -> enrollment is OPEN: the normal sales experience.
// Only the exact word "false" (any capitalisation, surrounding spaces ignored) closes enrollment, so a missing or
// invalid value can never switch the live site to the waitlist by accident.

export const CAMPAIGN_PAGES = ['partner', 'sameday', 'blackfriday', 'cybermonday', 'steckler', 'serialsales'];
export const PREVIEW_HOST_SUFFIX = '.grokforclosers.pages.dev';

const CAMPAIGN_RE = new RegExp('^/(' + CAMPAIGN_PAGES.join('|') + ')(?:\\.html|/|/index\\.html)?$', 'i');

export function envEnrollmentOpen(env) {
  const v = env && env.ENROLLMENT_OPEN;
  return !(typeof v === 'string' && v.trim().toLowerCase() === 'false');
}

// Preview deployments (<hash>.grokforclosers.pages.dev and branch aliases) can be flipped with ?enrollment=closed|open
// so both modes can be checked without touching Cloudflare settings. The live domain, and the production
// grokforclosers.pages.dev address, never honour it.
export function previewOverride(url) {
  if (!url.hostname.endsWith(PREVIEW_HOST_SUFFIX)) return null;
  const v = (url.searchParams.get('enrollment') || '').toLowerCase();
  return v === 'closed' ? false : v === 'open' ? true : null;
}

export function isEnrollmentOpen(env, url) {
  const o = url ? previewOverride(url) : null;
  return o === null ? envEnrollmentOpen(env) : o;
}

// What kind of path is this? null means "not ours: pass straight through".
export function classify(pathname) {
  if (pathname === '/') return 'root';
  if (pathname === '/index.html') return 'index';
  if (pathname === '/waitlist' || pathname === '/waitlist.html' || pathname === '/waitlist/') return 'waitlist-internal';
  if (pathname === '/replay') return 'replay';
  if (CAMPAIGN_RE.test(pathname)) return 'campaign';
  return null;
}

// UTM parameters survive the redirect; nothing else does (the preview override is kept only on preview hosts).
export function carriedQuery(url) {
  const out = new URLSearchParams();
  for (const [k, v] of url.searchParams) {
    if (/^utm_[a-z0-9_]{1,30}$/i.test(k)) out.append(k.toLowerCase(), v.slice(0, 200));
  }
  if (previewOverride(url) !== null) out.set('enrollment', url.searchParams.get('enrollment').toLowerCase());
  const s = out.toString();
  return s ? '?' + s : '';
}

export const NO_STORE = 'no-store, max-age=0';
export const REVALIDATE = 'no-cache, max-age=0, must-revalidate';
