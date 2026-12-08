// Enrollment-mode routing for grokforclosers.com (see functions/_lib/enrollment.js and the README).
//
// This only ever touches: "/", "/index.html", "/waitlist*", "/replay" and the six campaign pages. Every other path
// (including /dashboard, /api, /onepercent and all assets) goes straight to its own handler untouched. _routes.json
// also limits which requests reach Functions at all, so ordinary page and image requests never run this code.
//
//   ENROLLMENT_OPEN != "false"  (open, also the default)  -> everything behaves as before
//   ENROLLMENT_OPEN == "false"  (closed)
//       /                                  -> waitlist.html, served at "/" (the address bar is not changed)
//       /partner /sameday /blackfriday /cybermonday /steckler /serialsales (also with trailing slash or .html)
//                                          -> 302 to "/" keeping the utm_* parameters
//       /replay                            -> served, with the enroll button and the dates swapped for the waitlist
import { isEnrollmentOpen, classify, carriedQuery, NO_STORE, REVALIDATE } from './_lib/enrollment.js';

function redirectHome(url, mode) {
  return new Response(null, { status: 302, headers: { Location: url.origin + '/' + carriedQuery(url), 'Cache-Control': NO_STORE, 'X-Enrollment-Mode': mode } });
}

// Fetch a static file from the Pages asset store. Clean-URL handling answers "/waitlist.html" with a redirect to
// "/waitlist", so follow up to two same-origin redirects here instead of ever sending them to the visitor.
async function getAsset(env, url, path) {
  let target = new URL(path, url.origin);
  for (let i = 0; i < 3; i++) {
    const res = await env.ASSETS.fetch(new Request(target.toString(), { method: 'GET', headers: { Accept: 'text/html' } }));
    if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) {
      const next = new URL(res.headers.get('Location'), target);
      if (next.origin !== target.origin) return res;
      target = next;
      continue;
    }
    return res;
  }
  return new Response('Not found', { status: 404 });
}

function withHeaders(res, mode, cache, extra) {
  const h = new Headers(res.headers);
  h.set('Cache-Control', cache);
  h.set('X-Enrollment-Mode', mode);
  h.delete('Location');
  for (const [k, v] of Object.entries(extra || {})) h.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

// /replay has two versions of its enrollment block (data-enrollment="open" | "closed"); keep only the right one.
function replayForMode(res, open) {
  const keep = open ? 'open' : 'closed';
  return new HTMLRewriter().on('[data-enrollment]', {
    element(el) {
      if (el.getAttribute('data-enrollment') === keep) { el.removeAttribute('hidden'); el.removeAttribute('data-enrollment'); } else el.remove();
    },
  }).transform(res);
}

export async function onRequest(context) {
  const { request, env, next } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const url = new URL(request.url);
  const kind = classify(url.pathname);
  if (!kind) return next();

  const open = isEnrollmentOpen(env, url);
  const mode = open ? 'open' : 'closed';

  switch (kind) {
    case 'root': {
      if (open) return withHeaders(await next(), mode, REVALIDATE);
      const res = await getAsset(env, url, '/waitlist');
      if (res.status !== 200) return next(); // never leave visitors without a page: fall back to the sales page
      return withHeaders(res, mode, NO_STORE, { 'Content-Type': 'text/html; charset=utf-8' });
    }
    case 'index': // /index.html
      return open ? next() : redirectHome(url, mode);
    case 'waitlist-internal': // the waitlist is only ever shown at "/"
      return redirectHome(url, mode);
    case 'campaign':
      return open ? next() : redirectHome(url, mode);
    case 'replay': {
      const res = await next();
      if (res.status !== 200 || !/text\/html/i.test(res.headers.get('Content-Type') || '')) return res;
      return withHeaders(replayForMode(res, open), mode, REVALIDATE);
    }
    default:
      return next();
  }
}
