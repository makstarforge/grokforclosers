# Grok for Closers

Landing page for grokforclosers.com.

Static site, no build step: `index.html`, `terms.html`, `privacy.html`, `tristan.jpg`.

Deploy on Cloudflare Pages: connect this repo, leave the build command empty, set the output directory to `/`.

## /dashboard (private KPI dashboard)

A password-protected page at `/dashboard`: visits, clicks and purchases (with by-day, by-page and by-coupon breakdowns) plus a separate `/onepercent` breakdown by campaign.

It runs as a Cloudflare Pages Function (`functions/`), so the password and API keys stay on the server. Set these under Workers & Pages > grokforclosers > Settings > Variables and Secrets (as **Secrets**, for Production and for Preview if you want to test previews):

| Name | What it is |
|---|---|
| `DASHBOARD_PASSWORD` | Password for the login. Username is `admin` (override with an optional `DASHBOARD_USER`). If this is missing the dashboard refuses everyone. |
| `FATHOM_API_KEY` | Fathom API token (visits, clicks, signups). |
| `STRIPE_SECRET_KEY` | Stripe key (a restricted read-only key is best) for purchases and coupon codes. |

Numbers are bucketed in Eastern time. Never commit real keys to this repo.

## /dashboard/kit-attribution (read-only diagnostic)

Behind the dashboard login. Enter a subscriber's email and it asks Kit's v4 API (GET requests only, using the `KIT_API_KEY` secret) whether the subscriber's native attribution (UTM source/campaign) is returned, with and without `include=attribution`, on both the lookup-by-email and the individual-subscriber endpoints. It shows the subscriber ID, the HTTP statuses, the raw response JSON and a YES/NO verdict, and which read operations the key is allowed. It creates, changes and deletes nothing, and the key is never displayed.

## Automatic campaign tags (Kit webhook)

After someone subscribes to the course form (Kit form `10176758`), a Kit webhook calls `/api/kit-webhook`. It reads the subscriber's **native Kit attribution** (`GET /v4/subscribers/{id}?include=attribution`, fields `subscriber.attribution.utm_source` and `utm_campaign`), builds a lower-case tag `{utm_source}-{utm_campaign}` (e.g. `webinar` + `steckler` = `webinar-steckler`), finds that tag in Kit (creating it only if missing) and applies it. New campaigns work automatically.

It is independent of the landing page and signup: it only runs after the subscription, answers Kit immediately and works in the background, so it can never affect signup, the redirect or the email course. Kit's attribution is how the subscriber was **originally acquired**, so the tag reflects original acquisition, not necessarily the latest form submitted.

**Rules and safeguards**
- Skipped (after up to 4 looks over about 22 seconds, in case Kit attaches attribution a moment late) if `utm_source` or `utm_campaign` is missing. Values that are too long (over 40 characters after cleaning) or unusable are skipped at once.
- Tag names are lower-case and limited to letters, numbers, `-` and `_`.
- No new tag is created when the account already has `KIT_MAX_TAGS` tags (default 500) or after `KIT_MAX_NEW_TAGS_PER_HOUR` new tags in an hour (default 10, per Cloudflare data centre). Existing tags keep working.
- Duplicates: looking a tag up and applying it are idempotent; simultaneous signups from one new campaign end up with one tag (if Kit ever allowed duplicate names, the lowest-id tag is used); repeat deliveries are skipped for 90 seconds.
- Kit errors are retried with backoff (429 honours `Retry-After`, capped at 8 seconds); every attempt is bounded.
- Security: the endpoint fails closed unless `KIT_WEBHOOK_SECRET` (16+ characters) is set, compares the `?token=` in constant time, and trusts nothing in the payload except the subscriber id; everything else is read from Kit's API. Logs contain the subscriber id, tag and outcome, never emails or keys.

**Cloudflare secrets** (Production; redeploy after changing): `KIT_API_KEY` (already set), `KIT_WEBHOOK_SECRET` (new, 32+ random characters). Optional: `KIT_MAX_TAGS`, `KIT_MAX_NEW_TAGS_PER_HOUR`, `KIT_FORM_ID`.

**Kit webhook:** open `/dashboard/kit-tagging` (dashboard login) on grokforclosers.com. "Tag one subscriber now" runs the logic for a subscriber ID and shows every step; "Register webhook" registers `subscriber.form_subscribe` for form `10176758`, pointing at `https://grokforclosers.com/api/kit-webhook?token=...` (the token is never displayed). Outcomes are logged as `{"evt":"kit-tag", ...}` in Cloudflare's function logs.


## Enrollment mode: waitlist vs. sales pages

One Cloudflare Pages variable decides what visitors to **grokforclosers.com** see. The address in the browser is the same in both modes.

| `ENROLLMENT_OPEN` | What happens |
|---|---|
| `false` | **Enrollment closed.** `/` shows the waitlist page (`waitlist.html`, served at `/`, no redirect). `/partner`, `/sameday`, `/blackfriday`, `/cybermonday`, `/steckler` and `/serialsales` (also with a trailing slash or `.html`) answer with a temporary `302` to `/`, keeping only the `utm_*` parameters. `/replay` stays up but shows "Join The Waitlist" and no enrollment dates. |
| anything else, or not set (`true`, empty, a typo) | **Enrollment open.** Everything works exactly as before: `index.html` at `/`, all campaign pages, the normal `/replay`. |

Only the exact word `false` closes enrollment. A missing or mistyped value can never switch the live site to the waitlist.

### Switch modes

1. Cloudflare dashboard, **Workers & Pages**, the `grokforclosers` project, **Settings**, **Variables and Secrets**.
2. Edit `ENROLLMENT_OPEN` under **Production**: `false` to close enrollment, `true` to reopen it. (Variables only reach new deployments.)
3. **Deployments** tab, the latest Production deployment, **Retry deployment** (or push any commit to `main`). Wait for it to finish.
4. Reload grokforclosers.com. Pages for `/` are never cached by browsers or Cloudflare across a mode change (`/` and `/replay` are always revalidated; redirects and the waitlist are `no-store`), so there is nothing to purge. Check the response header `X-Enrollment-Mode: open|closed` on `/` if you want proof of the mode.

Reopening enrollment is the same steps with `true`. Nothing is deleted in either mode; the sales pages and Stripe links are never touched. When enrollment is open, `/waitlist` and `/waitlist.html` simply redirect to `/`.

### Checking a mode before it goes live

On preview deployments only (`<hash>.grokforclosers.pages.dev` and the branch address), add `?enrollment=closed` or `?enrollment=open` to a URL to see that mode regardless of the variable, e.g. `.../?enrollment=closed`, `.../sameday?enrollment=closed`, `.../replay?enrollment=closed`. The override is ignored on grokforclosers.com, www and `grokforclosers.pages.dev`.

### Pages and files

- `index.html` is the sales page, unchanged. `waitlist.html` is the waitlist (it is only ever shown at `/`). `waitlist-confirmed.html` is the thank-you page at `/waitlist-confirmed`: `noindex`, available in both modes, and not redirected.
- `functions/_middleware.js` and `functions/_lib/enrollment.js` hold the routing. `_routes.json` limits which requests run Functions at all (everything else, including images and `/onepercent`, never touches the middleware). It also lists `/dashboard/*`, `/api/*` and `/functions/*`, which must stay in that list.
- **Adding another campaign page later?** Add its name to `CAMPAIGN_PAGES` in `functions/_lib/enrollment.js` and its three `_routes.json` entries (`/name`, `/name.html`, `/name/*`) or it will not redirect to the waitlist when enrollment is closed.
- `/replay` contains two versions of its enrollment block (`data-enrollment="open"` and `"closed"`); the middleware keeps the one that matches the mode.

### Waitlist signup (Kit)

Both forms on the waitlist page use Kit's own embed (form `10302218`, uid `fe64fe58cc`, `https://app.kit.com/forms/10302218/subscriptions`, script `https://f.convertkit.com/ckjs/ck.5.js`), email only, field `email_address`. Kit handles the submission, UTM attribution and the redirect to `https://grokforclosers.com/waitlist-confirmed` (set in the form's `data-options` and in Kit). There is no custom backend. The page only checks the email format before Kit sees it, shows "Sending…", and sends the Fathom event. This form is separate from the 1% Closer form, so the campaign-tag webhook (which only listens to form `10176758`) does not touch waitlist signups.

### Analytics (Fathom events)

- `Waitlist page view`: once per load of the waitlist at `/` (the pageview itself is just `/`, the same as the sales page).
- `Waitlist signup submit: Hero form` / `Waitlist signup submit: Bottom form`.
- `Waitlist confirmed` (once per load of `/waitlist-confirmed`, whose pageview is also tracked) and `Waitlist confirmed: video play`.
- `CTA click: Replay waitlist` on `/replay` while closed; scroll depth on both new pages.
