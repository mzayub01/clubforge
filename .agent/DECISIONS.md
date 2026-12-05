# ClubForge — Decision Log & Design Principles

> **Last updated:** 2026-12-05 (Phase 4 in progress — latest sections: advertising tag, club signup and first run, member categories, membership↔Stripe sync on the demo club)

---

## Core Principles

### 1. Club Operators Are the Customer
Every feature and UX decision serves the **club owner first**. Members are important, but the person paying for ClubForge is the operator. Admin dashboard must be the best part of the product.

### 2. SaaS-Native, Not Retrofitted
ClubForge is not a single-club app with multi-tenancy bolted on. Every new feature must be designed tenant-aware from the start. No hardcoded tenant assumptions.

### 3. Your Data Is Yours
Club owners own their data. Export anytime, no lock-in. This is a trust signal and a competitive differentiator. Data retained 90 days after cancellation, then purged.

### 4. Progression System Is the Moat
Belt/rank progression with grading + coach feedback + audit trail is what no competitor has. This is the primary differentiator and should be protected and enhanced.

### 5. Premium Look, Fast Experience
The UI must feel premium. Glassmorphism, gold accent, subtle animations. No generic Bootstrap look. Performance matters — fast page loads, responsive interactions.

---

## Major Decisions Made

### Naming & Branding
| Decision | Chosen | Alternatives Considered | Rationale |
|----------|--------|------------------------|-----------|
| Platform name | **ClubForge** | DojoHub, Sport of Kings | Generic enough for all club types, not just martial arts |
| Domain | `clubforgehq.com` | clubforge.io, clubforge.app | `.com` conveys professionalism |
| Subdomain pattern | `{slug}.clubforgehq.com` | `app.clubforge.com/{slug}` | Feels like each club has their own domain |

### Architecture
| Decision | Chosen | Alternatives Considered | Rationale |
|----------|--------|------------------------|-----------|
| Tenant resolution | Subdomain-based | Path-based (`/t/{slug}/`) | Cleaner URLs, feels more premium, each club gets "own site" |
| RLS enforcement | Supabase RLS with `current_tenant_id()` | Application-level filtering | Security at DB layer, impossible to leak cross-tenant data |
| Auth provider | Supabase Auth | NextAuth, Clerk | Already using Supabase for DB, simplifies stack |
| Provisioning | Service-role Supabase client | Client-side with elevated permissions | Bypasses RLS for atomic multi-table inserts, no auth edge cases |

### Pricing & Billing
| Decision | Chosen | Alternatives Considered | Rationale |
|----------|--------|------------------------|-----------|
| Tier names | Starter / Pro / Elite | Free / Growth / Enterprise | "Starter" implies low barrier, "Elite" implies exclusivity |
| Pricing | £39 / £129 / £349 | Lower entry, higher enterprise | Undercuts Mindbody (£139+) while including belt system |
| Platform fee | 2.5% on member payments | Flat rate, higher % | Transparent, aligns incentive (we grow when clubs grow) |
| Trial duration | 14 days | 7, 30 | 14 days enough to set up club + see value, not so long they forget |
| Payment during signup | **Collect payment method** | Card-free trial | Reduces abandoned trials, higher conversion, still 14 days free |
| Annual discount | 20% off | 10%, 25% | Standard SaaS practice, meaningful but not excessive |

### Registration Flows
| Decision | Chosen | Alternatives Considered | Rationale |
|----------|--------|------------------------|-----------|
| Club owner signup URL | `/get-started` | `/signup`, `/register` | `/register` already exists as member signup (1700 lines), `/get-started` is action-oriented |
| Club owner signup flow | 5-step wizard | Single long form | Reduces cognitive load, clear progress indicator |
| Member signup | Keep existing `/register` | Build new | 1700-line page works, will be adapted for per-tenant use in Phase 4 |
| Slug input | Auto-generate from club name, editable | Manual only | Reduces friction, most owners accept the auto-generated slug |

### Guardian / Child Accounts & Profile Media
| Decision | Chosen | Rationale |
|----------|--------|-----------|
| Child accounts | Phantom Supabase auth users linked via `profiles.parent_guardian_id`, `is_child = true` | Each child gets its own profile + membership while a guardian manages them |
| Guardian access to child data | Admin-backed `/api/member/*` (and `/api/parent/*`) endpoints that validate the parent-child link | `profiles`/`memberships` RLS has **no guardian policy** (only `auth.uid() = user_id` or admin), so the browser client can't touch a child's rows |
| Parent→child payments | `checkout-connected` validates the relationship instead of a strict `user.id === userId` check | A strict match returned 403 for every parent-paying-for-child checkout |
| Profile photo upload | Server-side via `POST /api/upload-profile-image` (admin client → public `avatars` bucket) | Client-side upload to `profile-images` was subject to Storage RLS / signup session and failed **silently**, saving null URLs |
| Mandatory photo | Validated in the register wizard AND upload runs before signup, hard-failing registration if a required photo can't be saved | "Mandatory" must guarantee the photo is stored, not merely selected |
| `isGuardianOnly` | Derived from "parent has **no membership row at all**" (any status) | Active-only misclassified a parent with a *pending* membership as guardian-only and hid their own payment banner |
| Pending membership on dashboard | Treated as "needs payment": shows Complete-Membership banner, hides the membership stat card | A pending row is not a real membership |
| Child announcement emails | Routed to the guardian's real email (children have dummy `@child.clubforge.local` addresses), deduped by destination. Unlinked legacy children (no `parent_guardian_id`, real email on profile from the /register child flow) fall back to their own email (`0401aa7`) | Children can't receive email; the guardian is the right recipient. HaMeem verified: 43 active members → 38 destinations (12 adults + 9 linked children deduped to guardians + 22 legacy unlinked children) |

### Pages Removed
| Page | Reason |
|------|--------|
| `/launch` | Birthday celebration — club-specific, not SaaS |
| `/naseeha` | Redirect to `/dashboard/naseeha` — club-specific |
| `/join` | Location picker — per-club concept, not platform-level |

### Pages Retained
| Page | Reason |
|------|--------|
| `/waiver` | Waivers are relevant for individual clubs — kept as base template |
| `/register` | Will become per-tenant member registration in Phase 4 |
| `/waitlist-confirmation` | Waitlist concept applies to SaaS platform |

---

## Feature Gating Design

Features are gated server-side using `src/lib/feature-gate.ts`:

```
Starter: members, classes, attendance, basic_reports, belt_progression, 
         check_in, announcements, single_location, stripe_billing

Pro:     + events, email_templates, waitlist, advanced_reports, 
         multi_location, videos, naseeha, grading_feedback, 
         data_export_csv, data_export_json

Elite:   + custom_domain, api_access, white_label, automation, 
         unlimited_locations, priority_support, data_export_api, 
         webhooks, sla
```

Usage limits enforced per tier:
- Starter: 150 members, 1 location, 3 staff, 20 classes, 5 events
- Pro: 750 members, 3 locations, 10 staff, 100 classes, 50 events
- Elite: Unlimited everything

---

## Security Principles

1. **RLS everywhere** — every table has tenant_id + RLS policies. No exceptions.
2. **Service role only on server** — `supabase/admin.ts` never exposed to client
3. **Stripe handles PCI** — no card data stored in our DB
4. **Auto-cleanup on failure** — provisioning API deletes auth user if later steps fail
5. **Reserved slugs** — system names (www, api, admin, etc.) blocked from tenant use
6. **Never trust client-supplied Stripe account ids** — routes acting on a
   connected account must resolve `stripe_account_id` server-side from the
   caller's tenant (see `/api/stripe/coupons`). The raw id is also stripped from
   API responses (`/api/admin/settings` exposes `has_stripe_account` instead) —
   don't gate UI on fields that API deliberately removes.
7. **No anonymous reads of `tenants`** (2026-09 disclosure: the anon key could
   pull every club's contact details + Stripe ids). Anon/member code paths read
   the **`tenants_public`** view (id, name, slug, logo_url, primary_color,
   tagline, custom_domain, is_active, whitelisted `settings` keys); anything
   else is server-side with the admin client. Client-side UPDATE and INSERT on
   `tenants` were removed too (an owner could self-upgrade `subscription_tier`;
   any signed-in user could insert a tenant with any slug/tier — 004's unused
   "client-side provisioning fallback"). Never add a permissive
   SELECT/INSERT/UPDATE policy back to `tenants`; provisioning is `/api/onboard`
   with the service role.
8. **Storage policies are tenant-scoped by path.** Object paths carry the tenant
   (`tenants/<tenantId>/…`, `videos/<tenantId>/…`) and policies gate on
   `is_tenant_admin(storage_path_tenant_id(name, prefix))`. Prefer server-side
   uploads with the service role (`/api/admin/upload-logo`,
   `/api/upload-profile-image`). Never `WITH CHECK (bucket_id = '…')` alone —
   that let any trial account overwrite/delete every club's logo.
9. **Privileged profile columns are server-only.** `profiles.role`, `tenant_id`,
   `user_id`, `parent_guardian_id`, `stripe_customer_id` can't be changed with
   the anon/authenticated role (trigger `protect_profile_privileged_columns`;
   tenant admins may change them within their tenant). `tenant_members` is the
   role source of truth — `resolveTenantForUser` still falls back to
   `profiles.role` for guardians, which is exactly why the column must be locked.

---

## Patterns & Conventions

### File Naming
- Pages: `src/app/{route}/page.tsx`
- API routes: `src/app/api/{name}/route.ts`
- Components: `src/components/{ComponentName}.tsx` (PascalCase)
- Lib files: `src/lib/{name}.ts` (kebab-case)

### CSS Gotcha — animations vs position:fixed (caused broken modals app-wide)
Entrance animations with `fill-mode: forwards|both` must END at `transform: none`,
never `translate(0)`/identity — the persisted transform makes the element a
**containing block for `position:fixed` descendants**, so modals anchor to it
instead of the viewport (cut off, backdrop not covering the screen). This bit us
via `.page-transition` (`template.tsx` wraps every dashboard page). Also:
`.modal-overlay` centers `.modal` via `margin:auto` + scrollable overlay (flex
`align-items:center` clips the top of an overflowing child). **Convention: ALL
modals render through `ModalPortal`** (portal to document.body + scroll lock) —
the keyframe fix alone did not resolve it in the field, so any new modal must be
wrapped in `<ModalPortal>` to be immune to ancestor CSS.

### Component Patterns
- Server components by default (no `'use client'` unless needed)
- Client components marked with `'use client'` directive
- Inline styles for page-level components (using CSS variables)
- `glass-card` CSS class for card containers

### API Route Patterns
- Always validate with early returns
- Use `requireTenantId()` for tenant-scoped routes
- Use `createAdminClient()` for provisioning operations
- Template: validate → authenticate → authorize → execute → respond

### Supabase Patterns
- Server components: `createClient()` from `@/lib/supabase/server`
- Client components: `createClient()` from `@/lib/supabase/client`
- Admin operations: `createAdminClient()` from `@/lib/supabase/admin`
- Always `.eq('tenant_id', tenantId)` in queries (RLS is defense-in-depth)
- **No FK between `memberships` and `profiles`** (both only FK `auth.users`). Do
  NOT embed `profile:profiles!inner(...)` on `memberships` — PostgREST can't
  resolve the relationship and the whole query errors. Fetch member `user_id`s,
  then their profiles via `.in('user_id', …)`, and join in JS (see
  `/api/email/announcement`, and the admin members page).

### Tenant & Auth Resolution (IMPORTANT — caused multiple prod bugs)
Resolve the tenant from the **request context** (subdomain / custom domain →
`x-tenant-id` / `x-tenant-slug`, via `getTenantId()`), NOT by gating on the
user's `tenant_members` / `profiles` rows. Guardians, platform admins, and
multi-tenant users often lack a matching row, so membership-gated resolution
returns null/wrong and silently breaks flows.
- `requireAuth` (auth-guard) resolves role **scoped to the request tenant** and
  falls back to `platform_admins` (acting as admin of the browsed tenant) —
  mirrors the admin CRUD route. Never use an unscoped `.single()` on
  `tenant_members` (breaks for users in >1 tenant).
- Member catalog endpoints (`/api/member/locations-tiers`) and `/api/parent/add-child`
  resolve via `getTenantId()` first, `resolveTenantForUser` only as fallback.
  `resolveTenantForUser` itself falls back to `profiles.tenant_id`.
- **Inside a route, use the ADMIN client for any query touching another user's
  rows** — validate authorization explicitly first, then query with admin. The
  user-scoped client silently fails under RLS (guardian reading a child → null →
  spurious 403/404; professor updating a member's belt → 0 rows updated but no
  error). Three prod bugs from this: guardian check-in 403 (`c75519d`),
  professor promotions not persisting + guardian multisite 404 (`315e5ab`).
  When using the admin client, add explicit `.eq('tenant_id', …)` scoping —
  RLS's tenant isolation no longer applies.
- Symptoms this class produced: guardian empty location dropdown / "Failed to
  load membership options" (fix `22e7560`). The `requireAuth` hardening
  (`4ca81cb`) prevents platform admins / multi-tenant users from getting spurious
  403s on admin endpoints. (NB: the HaMeem announcement-email "undefined sent,
  undefined failed" was a *separate* 500 — the recipient query embedded
  `profile:profiles!inner(...)` on `memberships`, but there is **no FK between
  memberships and profiles** (both only FK `auth.users`), so PostgREST couldn't
  resolve the embed; fix `e0b5216` fetches profiles separately. Not this auth
  class, and not the null-email guess (`0b00b21` was defensive hardening only).
  Verify with SQL/schema/logs before assuming.)

### Member-facing contact points (IMPORTANT — caused support-mailbox leakage)
Anything a **member** can click or reply to must reach **their club**, never
`support@clubforgehq.com`: contact = `tenants.contact_email`, else the owner's
login email (resolved in `dashboard/layout.tsx` and exposed via
`useDashboard().tenantContactEmail` / `tenantName`), else — and only as a last
resort — the platform address. Outbound member emails set `replyTo` to the club
contact. The platform address is for club *owners*. 2026-09: members were
emailing ClubForge support to cancel memberships because the member Membership
page's "Contact Support" button, the dashboard payment-info modal (which was
also hard-coded to "Cheadle Masjid"), the checkout-cancel page and the
payment-reminder reply-to all pointed at ClubForge.

### Email Patterns (Resend)
- **From-addresses must be on a verified domain** (`RESEND_VERIFIED_DOMAINS`,
  default clubforgehq.com). Never pass a user-supplied address straight to
  `from:` — Resend rejects the send, and personal-provider domains (gmail etc.)
  can never verify (DMARC would junk the mail regardless). Pattern: keep the
  display name, send as `Name <noreply@clubforgehq.com>`, put the user's real
  address in `replyTo` (see `/api/platform/mail-merge`, `/api/email/announcement`).
- Placeholder addresses (`@example.com/.org/.net`, `.test`, `.invalid`, `.local`)
  are rejected by Resend with a cryptic "Invalid `to` field". `sendEmail()`
  refuses them first with a plain reason (`undeliverableReason()` in
  `member-contact.ts`); the demo tenant's members all use `@example.com`, so
  emails there can never send — that's expected, not a bug.
- Child accounts have dummy `@child.clubforge.local` emails — never a send
  target and never shown to staff. `sendEmail()` resolves dummy recipients to
  the linked guardian centrally (unlinked children are dropped with a warning),
  so new call sites need do nothing; for display use
  `useGuardianContacts().contactFor(email)` (client) or resolve
  `parent_guardian_id` server-side (see instructor "My Students"). Helpers in
  `src/lib/member-contact.ts`.

### Auth emails never go through Supabase's mailer (IMPORTANT — 2026-11-09)
HaMeem members pressed "Forgot password?", saw "we've sent a link" and got
nothing. Two causes, both fixed in `src/lib/password-reset.ts`:
- **Supabase Auth's built-in mailer only delivers to the Supabase project's
  own team members** unless custom SMTP is configured (and is capped at ~2
  emails/hour) — see https://supabase.com/docs/guides/auth/auth-smtp. The
  browser-side `supabase.auth.resetPasswordForEmail()` used that mailer and
  returns 200 regardless (anti-enumeration), so the page lied. **Rule:** any
  email a member must receive is generated server-side
  (`auth.admin.generateLink`) and sent through Resend via `sendEmail()` with the
  club's branding. Signups are `mailer_autoconfirm`, admin email changes use
  `email_confirm: true`, so nothing else relies on the Supabase mailer today;
  keep it that way (no magic links / `inviteUserByEmail` / `signInWithOtp`).
- **Never hand a user Supabase's `action_link`.** It completes as an
  implicit-flow redirect (`/reset-password#access_token=…`) and the
  `@supabase/ssr` browser client hard-codes `flowType: 'pkce'`, so auth-js
  rejects it ("Not a valid PKCE flow url.") and the member sees "link expired".
  **Rule:** build links with `buildRecoveryUrl(origin, hashed_token)` →
  `/auth/confirm?token_hash=…&type=recovery&next=/reset-password`. That route
  (`src/app/auth/confirm/route.ts`) calls `verifyOtp` server-side and writes
  the session cookies onto the redirect, so the link works in any browser or
  device the email is opened in. `/reset-password` reads the cookie session
  (its `getSession()` path) and shows a clear message on `?error=link_invalid`.
- `POST /api/auth/forgot-password` answers `{ success: true }` for unknown
  addresses and child dummies (no enumeration) but returns 503 when Resend or
  `generateLink` genuinely fails — never a fake success. Limits: 5/IP/15 min,
  3/address/hour. Verify the mechanism any time with
  `node scripts/test-password-reset-link.mjs` (throwaway auth user, no email).
- Known limitation: the one-click GET link can be consumed by an aggressive
  corporate link scanner before the member clicks. If "link already used"
  reports appear, land on a page with a button that POSTs the token instead.

### Membership status ↔ Stripe (IMPORTANT)
Member subscriptions live on the **club's connected account**, so every Stripe
call about them needs `{ stripeAccount: tenant.stripe_account_id }` — the old
`/api/stripe/cancel` called the platform account and could never find them.
**Never write `memberships.status` directly from admin code.** Go through
`applyMembershipStatusChange()` (`src/lib/membership-billing.ts`): `cancelled` /
`inactive` cancel the Stripe subscription immediately and stamp `end_date`;
`cancel_at_period_end` sets Stripe `cancel_at_period_end`, keeps the membership
active with `end_date = period end` (the connect webhook flips it to cancelled
when Stripe ends it); `active` clears a scheduled cancellation. If Stripe rejects
the change the record is left untouched, so the club never believes billing has
stopped when it hasn't. Entry points: `POST /api/admin/membership-status`,
`POST /api/admin/update-member` (`membershipUpdates[].status`), `/api/stripe/cancel`.

**One membership row can have several live subscriptions** (2026-10-01, HaMeem:
cancelled members still charged). Every checkout creates a NEW Stripe customer +
subscription (`customer_email`, not `customer`), and the row only remembers the
latest id, so paying twice — or paying again after a failed payment — leaves the
earlier one running. Rules that follow:
- A cancellation cancels the stored id AND sweeps the connected account for any
  other live subscription tagged with the member (`metadata.user_id` +
  `location_id`): `cancelOtherLiveSubscriptions()`. Never cancel by stored id alone.
- Never delete membership rows without stopping billing first. Member delete
  (`DELETE /api/admin/members`) calls `cancelAllSubscriptionsForUser()` and
  refuses to delete if Stripe refuses.
- "Live" = active, trialing, past_due, unpaid, paused, incomplete — a past-due
  subscription still retries and can charge later.
- Keep `subscription_data.metadata { user_id, location_id, tenant_id }` on every
  checkout; it is the only link from a Stripe subscription back to a member.
- The club's safety net is **Billing check** (Admin → Memberships):
  `src/lib/billing-check.ts` + pure classifier `src/lib/billing-classify.ts`
  list subscriptions still charging for a cancelled membership, a deleted member,
  or a duplicate, each with a "Stop billing" button. Subscriptions without
  ClubForge metadata (created by hand in Stripe) are never touched.
- Memberships cancelled before 2026-09-05 were record-only changes; their
  subscriptions were never cancelled. Billing check is how they get found.
- Known gap (not fixed): checkout does not stop a member starting a second
  subscription for a membership that already has a live one.
- **Demo placeholder ids count as "no Stripe id"** (2026-11-29). The seeded demo
  club (`supabase/seed_demo_tenant.sql`) has made-up ids (`acct_demo_apex_mma_fake`,
  `sub_demo_001`…). Stripe answers a made-up account with a 403 `account_invalid`,
  which looks like a real refusal, so no membership on the demo club could be
  cancelled or deleted. `isDemoStripeId()` / `realStripeId()` in
  `membership-billing.ts` recognise `<prefix>_demo_…` (real Stripe ids never have
  a second underscore) and skip Stripe; the admin is told nothing was changed in
  Stripe. "End at period end" on the demo explains that there is no paid period.
  Billing check reports the demo club as not connected. Seed new demo data with
  the same `_demo_` shape.
- Stripe's text for a permission error quotes the masked platform key and the
  account id, so admins are shown "ClubForge cannot reach this club's Stripe
  account" instead (`describeStripeError()`); the full text goes to the server log.
- A real club whose Stripe account has been disconnected gets that refusal on
  every cancellation, so its memberships cannot be marked cancelled. **Owner
  decision 2026-11-29: leave it as it is** (no record-only cancellation). Do not
  raise it again unless a club actually hits it.
- A failed status change must be visible where the admin is looking: both edit
  windows and the delete window show the error inside the window, and the
  Memberships page scrolls its result banner into view.
- Verify Stripe code with `node scripts/test-billing-stripe.mjs` (runs the real
  library against the platform's TEST account using trial subscriptions) and
  `node scripts/test-billing-classify.mjs` (pure). Cancelling a subscription
  never refunds past payments — that is done in the club's Stripe dashboard.

### Advertising tag (Google Tag Manager): ClubForge's own public pages only (2026-12-01)
Google Ads started and the owner was asked to put container `GTM-KDN9QSTC` on
"all public pages". Rules:
- **Only on ClubForge's own website.** The root layout serves every host (the
  marketing site, each club's sub-domain and custom domain, the signed-in
  app), so the tag is gated by `src/lib/marketing-tag.ts`: the host must be
  `clubforgehq.com` and the path must not be the app or a sign-in / password
  page (`PRIVATE_PATH_PREFIXES`). Never on a club's site: those visitors are a
  club's members, many of them children, and ClubForge is only their
  processor. Never on localhost or a preview deployment, so test signups
  cannot count as advert conversions.
- **Sign-in and password pages are excluded** because their address can carry
  an email (`/login?onboarded=true&email=…`) or a one-time token, which must
  not reach an ad platform.
- **Decided in the browser, not on the server**, so the homepage and
  `/get-started` stay static (reading `headers()` in the root layout would
  make every page dynamic). The inline script in `<head>` is Google's snippet
  (dataLayer, gtag, `gtag('js')`, `gtm.js` async) with the host / path check
  and the consent default in front. `gtag` must push the `arguments` object;
  Google ignores plain arrays.
- **Consent first.** Google consent mode: `ad_storage`, `ad_user_data`,
  `ad_personalization` and `analytics_storage` are `denied` until the visitor
  presses "Accept All" on the cookie banner, which until now stored a choice
  that nothing read. The container still loads for everyone (Google gets
  cookie-free pings and can model conversions); cookies need the yes. A yes
  given before the banner mentioned adverts (stored without `v: 2`) does not
  count and is asked again on marketing pages. This only governs Google's own
  tags: a non-Google tag added to the container must be set to require
  consent inside Tag Manager.
- **The banner says what is true where it is shown**: advert wording on
  ClubForge's public pages, the old wording everywhere else (nothing changed
  for clubs). Privacy policy section 9 used to say "essential cookies only …
  no tracking, advertising, or analytics cookies"; it is rewritten and has a
  "Change my cookie choice" button (`CookieSettingsButton`, window event
  `clubforge:cookie-settings`).
- **Known limit:** the check runs once per full page load. A visitor who goes
  from a public page to `/login` by an in-site link keeps the tag loaded until
  the next full load (signing in to a club leaves the host, which is one).
- **A sign-up is reported when the club is created (2026-12-03).** The person
  running the adverts supplied Google's event snippet (`gtag_report_conversion`,
  `send_to` `AW-18563585352/o5AmCNmLzsMdEMiq55NF`, "call it when someone clicks
  the chosen button"), without saying which button. The function is defined on
  every public page by the inline script, and called in exactly one place:
  `/get-started`, after `/api/onboard` has succeeded, on the way to the card
  page (`goAfterSignup`). Not on "Start free trial" clicks (that would count
  interest as sign-ups and teach Google to chase clicks), and not from the
  "One step left: add your card" panel (no double count). This was Claude's
  choice of moment, reported to the owner. "Card entered" still cannot be
  counted: that happens on the club's own address, where the tag does not run.
- **Google's snippet only moves on when Google answers.** With an ad blocker
  it never does, and the owner would be stranded before the card page. So the
  function also moves on after `CONVERSION_WAIT_MS`, once (1 s at first; 1.5 s
  since 2026-12-05, the ad manager's `event_timeout`). Measured: 80 to 370 ms
  normally, about 1.6 s with Google blocked.
- **`sign_up` event at the same moment (2026-12-05).** The ad manager asked
  for `gtag('event', 'sign_up', { method: 'free_trial', event_callback: () =>
  { window.location.href = redirectUrl; }, event_timeout: 1500 })` "in the tag
  too". Its `redirectUrl` is the redirect to the card page, so it belongs
  exactly where the conversion fires. The signup page now calls
  `clubforge_report_signup(url)` (inline script), which sends the Ads
  conversion and `sign_up`, then redirects once: when Google has answered
  both, or after the wait. Two snippets each redirecting in their own callback
  would cut one of them short, hence one shared redirect. Each signal has its
  own flag, not a shared counter, because Google can call a callback once per
  destination. `gtag_report_conversion` stays defined on every public page, as
  asked, but the site no longer calls it: calling both would send the
  conversion twice.
- Checked with the real container (2026-12-05, faked as before): `sign_up`
  goes to the Google Ads tag `AW-18563585352` (cookie-free `ccm/collect` when
  consent is denied; the remarketing endpoints as well after "Accept All").
  Nothing went to Google Analytics: the container holds no GA4 tag.
- **What Tag Manager sees (read from the live container, 2026-12-05).** The
  site's `gtag('event', 'sign_up', …)` arrives in Tag Manager as an event
  named `sign_up` with `eventModel.method = free_trial`, so a Custom Event
  trigger on `sign_up` works; the conversion arrives as event `conversion`
  with `eventModel.send_to`. The only destination is the Google Ads tag
  `AW-18563585352`, loaded by the container (no separate gtag.js, no GA4). The
  ad click id is kept: `_gcl_aw` and `_gcl_au` appear after "Accept All",
  including when the visitor accepts after landing; nothing before a choice.
  The owner was given step-by-step Tag Manager instructions for the ad manager
  the same day: no conversion tag and no consent-default template in the
  container (the site does both), consent required on non-Google tags, one
  primary conversion.
- **Double counting is decided in the Ads account, not here.** Every sign-up
  now sends two signals. If the "Sign-up" conversion action and a conversion
  built on the `sign_up` event are both primary, each sign-up counts twice.
- Checked with the real container (2026-12-03, club creation and the reply
  from Google both faked, so nothing real was created or reported): the
  container passes the gtag event to Google Ads' conversion endpoints with the
  right account and label; `gcs=G100` and the cookie-free endpoint when consent
  is denied, `G111` after "Accept All". A test signup on localhost reports
  nothing.
- **Enhanced conversions are not covered.** If they are switched on in the
  Google Ads account, Google's tag reads the email typed into the signup form
  and sends it hashed. The privacy policy does not say that. Tell the owner
  before anyone enables it.
- `www.clubforgehq.com` now 301s to the main site in the middleware. It was
  being treated as a club called "www": an empty page, with every marketing
  path bounced back to it (SEO plan A3).
- **Do not also push the classic `{ 'gtm.start': …, event: 'gtm.js' }`.** The
  container takes `gtag('js', new Date())` as its start / page-view event
  (checked on the live site 2026-12-01: the container's `gtm.start` equals the
  snippet's date, and the Google Ads tag sent `en=page_view` with `gcs=G100`,
  meaning consent denied, and set no cookie; `_gcl_au` appeared only after
  "Accept All"). Pushing both would fire every page-view tag twice. No literal
  `{event:'gtm.js'}` entry shows in `window.dataLayer` with this snippet; that
  is normal.
- Tests: `node scripts/test-marketing-tag.mjs` runs the inline script in a
  fake browser for each kind of host and page.

### Club signup and first run: written for owners who are not technical (2026-11-29)
Reviewed end to end before the marketing campaign (walked on desktop and phone,
and with two throwaway clubs). Rules that came out of it:
- **Signup asks only what creating the club needs.** `/get-started` is three
  short steps (You, Your club, Plan) and then Stripe's card page, shown as a
  fourth step so it is not a surprise. Address, logo, classes and prices belong
  to the setup guide, not the signup form. Do not add fields to signup.
- **Owners never deal with a "slug".** The club's web address is derived from
  its name by `src/lib/club-slug.ts` (pure; `scripts/test-club-slug.mjs`),
  shared by the form, `/api/check-slug` and `/api/onboard`. A generated address
  is always valid, and if it is taken the form picks a free one and says so
  (`/api/check-slug` returns a `suggestion`). The old form produced
  "sams-karate-" from a trailing space and then blamed a field the owner had
  not touched.
- **Every step is a real `<form>`** with labelled, autocompletable fields,
  16px inputs (no iOS zoom), Enter to continue, all problems shown at once next
  to their field. `/api/onboard` returns `{ error, field }` in the owner's
  words and never a database message.
- **Nothing typed is lost.** A draft (never the password) lives in
  sessionStorage. Backing out of the card page lands on
  `/get-started?card=back`, which shows "One step left: add your card" with a
  link back to the SAME Stripe session (kept in sessionStorage, valid 24h). It
  used to show an empty form that then refused the email as already registered.
- **The owner lands signed in.** Sessions are per sub-domain, so after the card
  page they were asked to sign in again. `/api/onboard` now puts a one-time
  `magiclink` token in the Stripe `success_url`, verified by `/auth/confirm`,
  landing on `/admin?welcome=1`. `/auth/confirm` takes an `onfail` same-site
  path; signup uses it so an expired link shows the sign-in page with the
  email filled in, not an error.
- **Prices in signup are in pounds, for everyone.** Plans are billed in GBP and
  Stripe converts on the card page at its own rate (seen 2026-11-29: Starter
  shown as AED 195.12 against the site's fixed AED 189). The old form put the
  visitor's currency symbol in front of the sterling number ("$39"). The
  pricing page still shows the fixed local table: see ROADMAP owner actions.
- **Plan copy in signup is the homepage's** (only things the product does;
  "Recommended", not "Most Popular"). `?plan=` and `?billing=` preselect, and
  the homepage and pricing buttons pass the plan.
- **The setup guide is derived, ordered and reversible**
  (`/api/admin/setup-progress`, `components/admin/SetupWizard.tsx`): steps come
  from the club's data; order is address, prices, class, grading, logo, card
  payments, invite (quick wins first, Stripe once invested, invite last so
  nobody is invited to a club that cannot take payment); one step is open with
  its button; "Hide guide" leaves a bar that brings it back. "TBC" is not an
  address, and payments count as done only when `stripe_connect_enabled` (an
  account id exists as soon as the Stripe form is opened).
- **Club types that do not grade start with belts off**
  (boxing, wrestling, crossfit, dance, swimming, yoga:
  `settings.belt_progress_enabled = false`), so they are not asked to
  "configure grading". Others get their rank schemas seeded as before.
- **The owner's mobile is not the club's public phone.** It stays on their
  profile; `tenants.contact_phone` is only set from a club number.
- **`tenants` has NO `stripe_subscription_id` column.** The platform webhook
  wrote it in both the signup and the upgrade branch, which failed the whole
  update: no club ever left `trialing` and a paid upgrade never changed the
  tier. Fixed by not writing it (the id is logged). If the id is ever needed,
  add the column first.
- The welcome email (sent by the webhook when the card step completes) now
  leads with the club's own address and a sign-in button to it; it used to
  link to `clubforgehq.com/admin`.

### Member categories: one rule, worked out from memberships (2026-11-29)
HaMeem asked how to separate people who have cancelled from current members,
so they only chase payments and attendance for members and can still find
ex-members. Decision: **no manual tag and no new column.** Every profile falls
into exactly one category, derived by `src/lib/member-category.ts` (pure,
tested by `scripts/test-member-category.mjs`):
- **active**: at least one `active` membership.
- **payment_due**: no active membership, one `pending`. Split by whether that
  row has a `stripe_subscription_id`: with one = **payment failed** (a
  subscription only exists after a first payment or a trial card, so they were
  paying before); without = **sign-up not completed**.
- **former**: only ended memberships (`cancelled` / `inactive`), or a guardian
  with no membership of their own whose joined children have all left.
- **not_member**: staff accounts, guardians of a current member, and people who
  registered and never chose a plan.
Order matters for someone with no live membership: staff, then guardian of a
current member, are checked **before** "former", so an instructor whose old
membership ended, or a parent who stopped training while their child carries
on, stays in the current list.

Rules that follow:
- **Use the library; do not re-derive buckets from `status` in a page.** The
  Members page, dashboard counts, both check-in lists, Reports churn and Finance
  all go through it. Guardians need the whole club, so use `categoriseClub()`
  (or `GET /api/staff/member-categories` / `useMemberCategories()` from pages
  that cannot read memberships, such as the instructor area).
- **Former members are hidden by default, never deleted.** `/admin/members`
  opens on "current" (everyone except former); a search looks through
  everyone. Check-in lists show people who train (active + payment due) with a
  "show everyone" switch, and fall back to everyone if categories fail to load.
- **`inactive` is retired as a choice.** It always did exactly what `cancelled`
  does. It is no longer offered in the status selects (still shown for rows
  that carry it) and counts as ended everywhere (`isEndedStatus()`).
- **Instructors are not told about payments.** The staff endpoint returns
  `payment_due` as `active` for non-admins.
- **The payment reminder button** shows only for payment due, or for someone
  who registered and never chose a plan. Not former members, guardians or staff.
- Connect webhook (`customer.subscription.updated`): `past_due` only demotes an
  **active** membership to `pending` (it used to revive cancelled ones too), and
  `past_due`/`unpaid` → `active` now restores a `pending` membership to
  `active`. Before this a member whose retry succeeded stayed "pending" for good.
- Known gaps (not fixed): a member with a failed payment still sees the
  new-checkout flow on `/dashboard/membership` rather than "update your card"
  (the duplicate-subscription gap noted under Membership status ↔ Stripe);
  memberships that recovered **before** this fix are still `pending` and need
  setting to Active by hand; rejoining overwrites `start_date`, so the original
  join date is lost; no "reason for leaving" is recorded (needs a column).

### Admin CRUD select strings (IMPORTANT — silent data loss class)
`/api/admin/crud` validates `select` with `src/lib/select-sanitiser.ts`
(structural: embeds only on allowlisted tables, `tenants`/`platform_admins`
blocked, ≤3 levels, plain columns). **Never reintroduce an exact-string
allowlist** — the previous one fell back to `*` for unrecognised embeds and
pages silently lost joined data; the Classes page then wiped tier links on
re-save. Two rules for pages: (1) never "delete all + reinsert" a junction from
form state — diff against what the row already has; (2) never call
`setSuccess` before every write has been checked for an error.

- Because valid-looking selects now reach PostgREST unchanged, a column or
  relationship that is missing in production fails the page at runtime instead
  of silently degrading (2026-09-21: the roster asked for
  `classes.membership_type_id`, which only exists in an unapplied legacy
  migration). After changing any select run `node scripts/verify-crud-selects.mjs`
  — it probes every select string in `src/` against the live DB. Class tiers
  live ONLY in `class_membership_types`; never read a tier off `classes`.

### Staff routes & roles
Anything an **instructor** must reach lives under `/instructor/*` (the `/admin`
layout admits admins and platform admins only; instructors were being bounced
from the roster). Shared screens are re-exported (`instructor/class-roster/page.tsx`
re-exports the admin roster) and their writes use staff endpoints
(`requireStaff`) rather than the admin-only CRUD route, which only permits
`select` for non-admins. Member-facing check-in stays open 30 minutes after a
class ends; staff can back-date via `classDate` on `/api/attendance/checkin`.

### Marketing / SEO pages (2026-09-17)
- The SEO/AEO backlog is `.agent/SEO_PLAN.md` (fourth source-of-truth doc,
  alongside ARCHITECTURE/DECISIONS/ROADMAP). Tick items there; re-audit with
  its section 5 commands after each batch.
- Marketing pages (home, pricing, features, faq, about, blog, `/for/*`, city
  pages) must be **statically prerendered**: never call `createClient()` /
  `auth.getUser()` / `cookies()` in those server components — logged-in state
  for the Navbar belongs in a client component. (Today they all do, which is
  why they serve `private, no-cache, no-store`; Batch A removes it.)
- Page-level `metadata.title` must NOT include "| ClubForge" — the root layout
  template `%s | ClubForge` adds it (doubling was live on 2026-09-17).
- Structured data lives in `components/structured-data.tsx`; add schema there,
  not inline, and only link `sameAs` profiles that actually exist.

### Marketing homepage (2026-11-22)
Rebuilt from a mockup by the owner's marketing consultant. Rules that came out
of it, for every public page:
- **Public copy must be true of the product today.** `PRODUCT.md` (repo root)
  lists what is and is not in the app; check it before writing a claim. Things
  the mockup or older pages claimed that do not exist: class *booking*,
  per-class *waitlists*, a *custom* belt-system builder, a member *import*
  tool, "members drifting away" reports, and a card-free trial.
- **No invented social proof.** Logos and quotes render only from
  `src/components/home/social-proof.ts`, and only entries a real club has
  approved (fake testimonials breach the CAP Code and the DMCC Act 2024). The
  owner asked for invented quotes on 2026-11-22; this was declined and draft
  wording for real owners to approve was provided instead.
- **Product visuals are illustrated twins of real screens** (`screens.tsx`),
  labelled "Sample data", because the demo club (Apex MMA, 7 profiles) is too
  sparse to screenshot. Only draw screens and controls that exist; when a real
  screen changes materially, update its twin. If a populated showcase club is
  ever seeded, genuine screenshots can replace them.
- **Homepage is static.** No `cookies()` / `getUser()` in the page; the Navbar
  detects the session client-side. Other marketing pages still pass `user` and
  stay dynamic until SEO Batch A1 converts them the same way (just drop the
  prop and the server lookup).
- The hero H1 is the consultant's "Run your whole club from one place." with
  the category line "Club management software for martial arts." inside the
  same `<h1>`; the keyword-heavy phrasing lives in `<title>`/meta. Section
  kickers above headings were dropped on purpose.
- Footer keeps the Features / Built for / Locations lists: they are the
  sitewide internal links to the feature, discipline and city pages. The
  mockup's Compare and Case studies columns wait for those pages
  (SEO_PLAN C1, D3). The dead Twitter link is gone.

### Text contrast on public pages (2026-11-22)
The owner spotted invisible headings on `/for/karate`. An audit of 45 public
pages found 623 text/background pairs below WCAG AA; all were fixed (0 left).
Rules, so they do not come back:
- **A heading on a dark section must set its own colour.** `globals.css` gives
  every `h1`–`h6` `color: var(--text-primary)` (near-black), which beats a
  white colour inherited from the section. That is what hid the `/for/*` H1s.
- **Gold `#C5A456` is for fills, borders, icons and text on navy only.** As
  text on white it is 2.4:1. On light backgrounds use `#7A5F1A` /
  `var(--color-gold-text)` (new token in `globals.css`; `theme-provider.tsx`
  points it at the club's dark brand colour on club sites).
- On light backgrounds grey text is `#64748B` or darker (`#475569` on slate
  tints); `#94A3B8` is for dark backgrounds only, where `#64748B` is too dim.
- No gradient-filled text on light backgrounds; use a solid colour.
- Text on the gold call-to-action band is solid `#0F172A`, not translucent.
- `.btn-outline` (global, gold text) needs `color: var(--color-gold-text)`
  when it sits on a light marketing page.

### Stripe Patterns
- Lazy initialization: `getStripeClient()` returns null if not configured
- Check `isStripeConfigured()` before Stripe operations
- Use `stripe-plans.ts` for plan/price mapping
- Platform fee: 2.5% via `PLATFORM_FEE_PERCENT` constant

---

## Known Technical Debt

1. **Build cache issue:** `.next/dev` sometimes caches references to deleted pages. Fix: `Remove-Item .next -Recurse -Force` before building.
2. **Stripe API version mismatch:** Legacy export uses `'2025-12-15.clover'`, new code uses `'2024-06-20'`. Should be unified.
3. **Register page size:** 1700 lines — needs refactoring into sub-components when adapted for per-tenant use.
4. **Professor vs Coach:** Role enum still uses `professor` — planned rename to `coach` in future migration.
5. **Tenant type duplication:** `Tenant` interface defined in both `types.ts` and `tenant.ts` — should be consolidated.
6. **Legacy null avatars:** members who registered before the server-side upload fix have `profile_image_url = null` and must re-upload (a dashboard reminder now prompts this). All new uploads land in the public `avatars` bucket via `/api/upload-profile-image`.
7. **Self-editable rank:** the member profile page lets a member (or a guardian for a child) change belt rank/stripes directly. Pre-existing behaviour, preserved — revisit if self-promotion should be blocked.
8. **`avatars` bucket auto-create:** several routes lazily `createBucket('avatars')` at runtime instead of a migration provisioning it. Consider a storage migration + explicit RLS policies.
9. **Signup hardening (Supabase Auth dashboard):** signups are open with `mailer_autoconfirm` and no CAPTCHA / per-IP limit, so anyone can pre-register ("squat") an email such as a club's advertised contact address. Enable Turnstile/hCaptcha (token must be wired into `/register`, `/get-started`, `/login`) and Auth rate limits.
10. **Applying SQL:** there is no CLI / psql / DB-password path from the dev machine. Migrations are pasted into the Supabase SQL editor by the owner, then verified with `scripts/verify-security-posture.mjs`. Ship app code that works both before and after a migration (e.g. `tenants_public` with fallback).
11. **Legacy flat video objects** (`videos/<file>`) predate tenant-scoped paths; any tenant admin can delete them until they are moved under `videos/<tenantId>/`.
12. **Corrupt `auth.users` row breaks `auth.admin.listUsers`:** any page that contains it returns "Database error finding users" (page 2 at perPage 100 today; perPage 1000 fails outright). `getUserById` works. Code that needs all users must page adaptively (see `GET /api/platform/tenants`, 100 → 10 → 1) or use the service-role-only RPC `platform_user_activity()` (optional migration 015). Worth finding the bad row in the dashboard (likely a NULL in a text column of a hand-inserted/child user) and fixing it.

---

## User Preferences (from conversations)

- Prefers collecting **payment method during signup** (not card-free trials)
- Public pages must **strongly reflect SaaS vision** — no single-club language
- Appreciates the **glassmorphism + gold/dark** aesthetic
- Values **comprehensive context preservation** for future sessions
- Wants each phase to be **build-verified** before moving on
- Comfortable with **incremental migrations** rather than a single big-bang schema change
