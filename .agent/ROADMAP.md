# ClubForge — Roadmap & Progress

> **Last updated:** 2026-12-05
> **Current Phase:** Phase 4 in progress (Member Experience) · Phase 5 started early (platform tenant health view)

---

## Next session — pick up here (as of 2026-12-05)

**Shipped 2026-12-05**: the ad manager's `sign_up` event
(`method: 'free_trial'`) is sent at the same moment as the Ads conversion:
when a club is created on `/get-started`. Both go out, then one redirect to
the card page; the wait limit is now 1.5 s (their `event_timeout`).

**Shipped 2026-12-03**: Google Ads "Sign-up" conversion. Google's event
snippet (`gtag_report_conversion`) is on every ClubForge public page; the
conversion is sent once, when a club is created on `/get-started`, on the way
to the card page. It moves on even if Google never answers (ad blockers), so
no owner is stranded. Rules in DECISIONS "Advertising tag".

**Where we stopped (end of 2026-12-05)**
- Everything is committed, pushed and live on `main`. Google Ads are running,
  so the public site and signup are what matter most right now.
- Waiting on the owner, newest first (details under "Owner actions still
  pending"): tell the ad manager each sign-up now sends two signals (only one
  should be the primary conversion); ask them not to enable enhanced
  conversions unannounced; brief them on consent; read the new privacy policy
  wording. Then the four signup decisions from 2026-11-29, still unanswered.
- Likely next work: the "Found, not fixed (signup review)" list.
- Offered and not taken up: making the tag wait for "Accept All" before it
  loads at all (stricter; Google would see far fewer visits). Today it loads
  for everyone and only sets cookies after the yes.

**Shipped 2026-12-01**: Google Ads have started. The Google Tag Manager
container `GTM-KDN9QSTC` now loads on ClubForge's own public pages only (not on
clubs' sites, the signed-in app, or sign-in / password pages), with Google
consent mode wired to the existing cookie banner (denied until "Accept All").
Privacy policy section 9 rewritten to match, with a "Change my cookie choice"
button. `www.clubforgehq.com` now redirects to the main site (it showed an
empty page). Rules in DECISIONS "Advertising tag".

**Before that (end of 2026-11-29)**
- Everything is committed, pushed and live on `main`. That session shipped, in
  order: member categories for HaMeem (af62ab4), the demo-club cancel fix
  (a49227c), and the club signup + first-run rework (2f45a1c). All three were
  checked on the live site.
- The owner's priority is the **marketing campaign**, so new-club signup and
  setup come first. The owner has the full report on the signup review and has
  not yet answered its decisions: the first four items under "Owner actions
  still pending" (pricing-page currencies, existing clubs' billing status,
  preselected plan, one real production signup).
- Most useful next work for the campaign, if the owner agrees: the "Found, not
  fixed (signup review)" list below (no email when a club is created; nothing
  happens when a trial ends or the card page is skipped; Settings → Plan
  wording), then the public-claims items (`/pricing`, the city pages' "free
  tier").
- The owner was given a plain-English summary of member categories to pass on
  to HaMeem (2026-11-29). Ask whether HaMeem has replied.
- Nothing in the lists below has been started. Ask before starting the
  forgot-password bug: the owner parked it.

**Open bug (parked by the owner on 2026-11-22; ask before starting)**
- [ ] **HaMeem forgot-password STILL not arriving (reported again 2026-11-22,
      after fix 1da4bc6 of 2026-11-09).** Parked by the owner in favour of the
      homepage work, and still parked on 2026-11-29 (signup work came first);
      not yet investigated. First checks: Vercel logs for
      `[forgot-password]` lines (the route logs "no account for …", "reset link
      sent … resend <id>" or the failure reason), then the Resend dashboard for
      that id (delivered / bounced / spam), then whether the member is typing
      the same address their auth account uses (the route is silent for unknown
      addresses) and whether they are a child account (no inbox). Ask HaMeem
      for one affected member's email and the time they tried.

**Owner actions still pending**
- [ ] **Advertising tag: tell the person running Google Ads (2026-12-01).**
      (1) The container is live on clubforgehq.com public pages; they can
      confirm with Tag Assistant. (2) The site sends consent mode signals:
      everything is denied until the visitor presses "Accept All", so any
      non-Google tag they add must be set to require consent in Tag Manager.
      (3) Adverts must point at `clubforgehq.com`, not a club address.
- [ ] **Tell the ad manager a sign-up now sends two signals (2026-12-05).**
      The "Sign-up" conversion (`AW-18563585352/o5AmCNmLzsMdEMiq55NF`) and the
      `sign_up` event (`method: free_trial`) both fire when a club is created.
      In Google Ads only one of them should be the primary conversion, or each
      sign-up counts twice. Today `sign_up` reaches the Google Ads tag only:
      the container has no Google Analytics tag, so add one in Tag Manager if
      they expected to see it in Analytics.
- [ ] **What a sign-up means (2026-12-03, looks agreed 2026-12-05).** Both
      signals fire when the club is created on `/get-started` (after the last
      signup step succeeds, before the card page): clubs created, including
      ones that never add a card. The ad manager's second snippet redirects in
      its callback, which is that same moment, so this looks agreed, though
      nobody has said so in words. Counting only clubs that added a card needs
      the tag on the owner's first dashboard visit (`/admin?welcome=1`); not
      built.
- [ ] **Ask the ads person not to switch on "enhanced conversions" without
      telling you (2026-12-03).** It makes Google read the email typed into
      the signup form (sent hashed). The privacy policy does not cover that.
- [ ] **Read the new privacy policy wording (2026-12-01).** Section 7 (Google
      added) and section 9 (Cookies) of `/privacy` were rewritten so they are
      true now that advertising cookies exist. Have whoever looks after the
      legal text confirm it.
- [ ] **Pricing page shows prices Stripe does not charge (2026-11-29).** Plans
      are billed in pounds; for a card in another currency Stripe converts at
      its own rate (test run: Starter shown as AED 195.12, the site's fixed
      table says AED 189). `/pricing` and `CurrencyPrice` still show the fixed
      local table (`src/lib/currency-config.ts`). Either show pounds to
      everyone, or create real per-currency prices in Stripe to match the
      table. Signup now shows pounds with a note.
- [ ] **Club billing status is wrong for every existing club (2026-11-29).**
      The webhook that should mark a club "active" after the card step never
      worked (it wrote a column that does not exist), so 26 of 28 clubs read
      "trialing", all with the trial date passed (the other 2 were set by hand). Fixed for new signups from this
      release. Existing clubs need setting by hand in Platform → Tenants, and
      **any club that paid for a plan upgrade never received the new plan**:
      check Stripe for upgrade payments and set those clubs' tier.
- [ ] **Decide: which plan is preselected at signup (2026-11-29).** It is Pro
      (£129), as before. The price is now spelled out before the card page, but
      a nervous owner may prefer Starter preselected. One-line change in
      `src/app/get-started/page.tsx` (`EMPTY.plan`).
- [ ] **Check once in production (2026-11-29):** sign a real club up end to
      end (or ask the next real signup): the card page shows "You will not be
      charged today…", finishing it lands signed in on the club's dashboard,
      the welcome email arrives with the club's own address, and Platform →
      Tenants shows the club as active. None of this can be run from the dev
      machine (test Stripe key, no webhook).
- [ ] **HaMeem: check the "Payment failed" list (2026-11-29).** Members → Payment
      Due → "payment failed" listed 8 people on 2026-11-29. Until this release a
      member whose card retry succeeded stayed "pending" for good, so some of
      the 8 may be paying normally. Check each against Stripe (Memberships →
      Payments) and set anyone who is paying back to Active. New recoveries now
      fix themselves.
- [ ] **Decide: record a reason for leaving and keep the original join date
      (2026-11-29).** Offered to the owner as an optional extra to the member
      categories work; not built. Needs one small migration (a `left_reason`
      column, and a `first_joined` date that rejoining does not overwrite).
- [ ] **Homepage social proof (2026-11-22):** send the three draft quotes in
      `src/components/home/social-proof.ts` (`DRAFTS_FOR_APPROVAL`) to real club
      owners (HaMeem, Border Performance, Sukata…) to rewrite or approve, and
      ask permission to show their logo. Approved entries go into
      `TESTIMONIALS` / `CLUB_LOGOS` in the same file and the sections switch
      on by themselves (logos need 3 or more). Never publish an unapproved one.
- [ ] **Decide the trial offer (2026-11-22):** the marketing mockup wanted
      "No card required". Signup takes a card today, so the site now says
      "Not charged until your trial ends". If a no-card trial is wanted, the
      signup flow (`/get-started` → `/api/onboard`) has to change first.
- [ ] **Member import (2026-11-22):** `/pricing` says "We support CSV import"
      and lists "Migration assistance" on Pro/Elite, but the app has no import
      tool. Either build it or reword the pricing FAQ. The homepage banner only
      promises a conversation ("Talk to us about switching").
- [ ] **Pricing page claims to check (2026-11-22):** `/pricing` lists "API
      access & webhooks" on Elite (the app has no tenant API or outbound
      webhooks) and badges Pro "Most Popular" (among active clubs Pro is the
      least-chosen plan). The homepage now says "Recommended" and lists
      "Your club on its own domain" instead. Decide and align `/pricing`.
- [ ] **A photo for the homepage story (2026-11-22):** a real picture of the
      academy next to "Built inside a working academy" would add proof.
- [ ] **"Free tier" claim on the city pages (2026-11-22):** the 12 city pages
      show a "£0 — Free tier available" stat and a "Free Tier ✓" row in the
      comparison table. ClubForge has no free tier (plans start at £39 after a
      14-day trial). Remove or reword.
- [ ] **Old claims on other pages (2026-11-22):** the homepage no longer says
      members can *book* classes, that classes have *waitlists*, or that clubs
      can *build their own* belt system, because none exist. `/features/*`,
      `/for/*`, `/faq` and the blog may still say so; sweep them.
- [ ] Optional, Supabase dashboard → Authentication → Emails/SMTP: confirm
      whether custom SMTP is configured. Nothing in the app depends on
      Supabase's mailer any more, but if it is still the default sender,
      leave it — don't be surprised that it "doesn't send" to non-team
      addresses.
- [ ] **HaMeem billing clean-up (2026-10-01):** open hameem.uk → Admin →
      Memberships → **Billing check** (platform admins can do this too) and press
      "Stop billing" on anything flagged. Expect at least the three memberships
      cancelled 24 Aug – 1 Sep (before Stripe sync existed). Refund any charges
      taken after cancellation from the club's Stripe dashboard — the app does
      not refund. The panel itself has not been seen against live data yet.
- [ ] HaMeem to confirm the class roster loads after bf3125d (deployed
      2026-09-21); if any other admin page shows "Failed to load …", run
      `node scripts/verify-crud-selects.mjs` first.
- [ ] Supabase Auth dashboard: enable CAPTCHA (Turnstile/hCaptcha) + Auth rate
      limits, then wire the token into `/register`, `/get-started`, `/login`
      (owner parked this on 2026-09-05).
- [ ] Security researcher (greysurface-security, two trial accounts) to validate
      the fix with a plain member account; afterwards
      `node scripts/cleanup-disclosure-2026-09.mjs --delete-researcher-accounts --yes`.
- [ ] Optional: paste `supabase/migrations/015_platform_user_activity.sql` in the
      SQL editor — makes `/platform/tenants` "last used" a single query instead
      of adaptive `listUsers` paging.
- [ ] **Production test of Stripe-synced cancellation**: on a Stripe-backed
      membership click "End at period end", confirm "cancels on …" in the club's
      Stripe dashboard, then set back to Active (reversible). Could NOT be
      verified locally — `.env.local` holds the TEST key and all connected
      accounts are live-mode.
- [ ] **Production test of the member payment portal** (added 2026-09-06): as a
      member with a Stripe subscription, Membership → "Manage payment details";
      confirm the portal opens on the club's account and shows NO cancel option
      (first use creates the restricted configuration). Same local-key caveat.
- [ ] **Instructor smoke test** (added 2026-09-06): an instructor opens
      Class Roster from the sidebar / mobile Check-in tab, checks a member in
      and out, and opens a student's Details on My Students.
- [ ] All Out Warriors is a test tenant (owner confirmed) — no logo restore
      needed. Tenant health view shows many stale/inactive test tenants worth
      deactivating.

**Product review findings not yet picked (2026-09-06)** — numbering matches
the review the owner chose batch 1 from; batch 1 (1,2,3,5,7,8,10,13,17,19,23,25)
is shipped. Remaining, roughly by value:
- #22 Members can change their own belt/stripes on the profile page (undermines the progression moat; DECISIONS debt #7).
- #24 Structured "request cancellation" button for members (emails the club with details) instead of "email us".
- #11 Replace 12× native `confirm()` / 2× `alert()` in admin with the shared modal pattern.
- #12 Consolidate scattered feature toggles (belt, welcome email, child accounts…) into a Settings → Features tab.
- #4 Admin/instructor/professor layouts resolve tenant from the user's first membership (unscoped `.single()`), not the request — same class as the July bugs.
- #20 Bulk attendance (select-all / booked list / undo) for instructors.
- #21 Grading page: default location/class when there is only one.
- #26 "Check in all my children" for guardians on the Today card.
- #27 In-app "join waitlist" for existing members.
- #14 Invite-by-email with prefilled details + invited-but-not-registered view.
- #15 Per-club toggle for child/family accounts (hide "Add Child" for gyms).
- #16 Rename / opt-in "Weekly Wisdom" (Naseeha) for non-Islamic clubs.
- #18 Sidebar labels every admin "Club Owner".
- #6 (done in batch 1), #9 password rules inconsistent (6 vs 8 chars).
- #28 Registration wizard refactor (1,300 lines; mandatory gender; no progress save).

**Shipped 2026-11-29**: member categories for HaMeem's "separate the people
who have cancelled" request. Everyone is Active, Payment due (payment failed /
sign-up not completed), Former member or Not a member, worked out from their
memberships. Members page opens on current people with a Former Members card;
check-in lists show people who train with a "show everyone" switch; the payment
reminder button only appears where a payment can be chased; "Inactive" folded
into Cancelled; Reports churn and Finance count ended memberships properly;
the connect webhook restores a membership when an overdue payment goes through.
Rules in DECISIONS "Member categories".

**Shipped 2026-11-29**: club signup and first-run review ahead of the
marketing campaign. Signup cut from 5 steps to 3 plus the card page, in plain
words, working with Enter and autofill, valid web address every time, no dead
end after backing out of the card page, owner lands signed in. New numbered
setup guide on the dashboard. Two billing bugs found on the way and fixed (see
owner actions). Rules in DECISIONS "Club signup and first run".

**Found, not fixed (2026-11-29, signup review)**
- A club that never completes the card page can still sign in and use the
  product: nothing checks `trial_ends_at` (`getTrialStatus()` is unused). So
  "card at signup" is not enforced, and nothing happens when a trial ends.
- No email is sent when the club is created, only when the card step
  completes. An owner who abandons the card page has no record of their club's
  address.
- Settings → Plan shows the raw status word ("trialing") and one button for
  both "upgrade" and "manage billing"; `/api/stripe/upgrade` and the admin
  layouts still resolve the club from the user's membership row (#4).
- Class and location forms were not reworked; "MULTISITE" shows on a
  single-location club's card; the dashboard's zero-filled stat cards sit under
  the guide for a brand-new club.
- `settings.country` is written at signup but read nowhere; signup no longer
  asks for it (defaults to GB).

**Fixed 2026-11-29 (same day)**: cancelling a membership on the demo club (Apex)
did nothing. Its Stripe ids are seeded placeholders, Stripe refused the lookup,
and the record was deliberately left alone; the error was shown at the top of
the page (off screen) or behind the edit window. Placeholder ids now skip
Stripe, and errors show where the admin is looking. See DECISIONS "Membership
status ↔ Stripe".

**Found, not fixed (2026-11-29)**
- A real club that disconnects Stripe from ClubForge cannot mark any membership
  cancelled (Stripe refuses, the record is left alone). Owner decided
  2026-11-29 to leave this as it is.
- "End at period end" cannot be shown on the demo club (no real subscription,
  so no paid period); it explains itself instead.
- A member whose payment failed is shown the new-checkout flow on
  `/dashboard/membership` (no active membership → `CompletePaymentFlow`) and
  "Manage payment details" only appears on active memberships. Paying again
  starts a second subscription while the first keeps retrying. They should get
  "update your card" instead.
- Billing check could also flag memberships marked Payment failed whose Stripe
  subscription is active again, with a "mark active" action.
- ~~Admin sidebar hydration warning on Members / Memberships / Attendance pages
  (`<aside><nav>`: server renders a group's count badge, client its chevron).~~
  The count badge was removed in 2f45a1c, which takes away the cause. Not
  re-checked on those three pages afterwards; if the warning is still in the
  dev console, look at the chevron's collapsed state.
- Reports "Total Members" and the belt chart count every profile, including
  guardians and former members.

**Shipped 2026-11-22**: contrast sweep of 45 public pages (invisible
`/for/*` headings, grey-on-navy hero text, gold and pale-grey text on white,
gradient headings, the signup card): 623 failing pairs to 0. New token
`--color-gold-text`. Rules in DECISIONS "Text contrast on public pages".

**Shipped 2026-11-22**: homepage rebuilt to the marketing consultant's mockup
(hero with product, "why clubs switch", six-tab product tour of illustrated
real screens, feature index, disciplines, steps, story, switching banner,
pricing, FAQ, close), new dropdown navigation and a restyled footer sitewide.
The homepage is now statically prerendered. Details in ARCHITECTURE "Recent
additions" and DECISIONS "Marketing homepage".

**Shipped 2026-11-09**: member "Forgot password?" emails never arrived
(Supabase's built-in mailer only delivers to the project's team members) and
the admin "Set my password" link was rejected by the PKCE browser client.
Both now go through Resend with club branding and land on `/auth/confirm`
(server-side `verifyOtp` → session cookie → `/reset-password`), so links work
on any device. `scripts/test-password-reset-link.mjs` proves the mechanism.

**Shipped 2026-10-01**: cancelled members still charged — cancellation now
sweeps every subscription the member holds, member delete cancels Stripe
first, Billing check on Admin → Memberships finds and stops leftovers.

**Shipped 2026-09-21**: class roster loads again (removed non-existent
`classes.membership_type_id` from its select) + `scripts/verify-crud-selects.mjs`.

**Shipped 2026-09-17**: class membership tiers persisting (structural select
sanitiser) · payment reminder built-in template + seeding for all clubs ·
placeholder-address explanation instead of Resend errors · SEO/AEO audit and
plan (`.agent/SEO_PLAN.md`, no code yet).

**Shipped 2026-09-05 → 06** (details in the Phase 4 progress bullets below):
platform-admin tooling · security disclosure remediation (migration 014
applied + verified) · platform tenant health view · belt toggle hides all
rank UI + club-type welcome email + off switch · member contact routing to
the club · guardian email everywhere for children · staff photo
capture/upload + zoom · custom email templates (Pro/Elite) · full Add Member
· fuller Edit Member · membership state per member row · Stripe-synced
cancellations · UX/bug review batch 1 (instructor roster, announcement
audience, multisite Today card, tenant-aware login redirect, legacy wording,
in-person-payment location setting, error boundaries, people-based overview
stats, aria-labels, instructor student details, member payment portal,
30-min late check-in).

**SEO / AEO growth (2026-09-17)** — full audit + prioritised plan in
`.agent/SEO_PLAN.md`. Start with Batch A (static marketing pages, title
template, www redirect, sameAs, metadata gaps, sitemap dates, perf).
Owner: grant GSC access per SEO_PLAN section 4; decide X/Twitter profile.

**Ideas queued (not started)**
- Migrate legacy flat video objects to `videos/<tenantId>/…`.
- Find/fix the corrupt `auth.users` row that breaks `listUsers` paging (DECISIONS debt #12).
- Per-tenant registration page refactor, theming audit, null-avatar backfill (see "Still open").

---

## Transformation Timeline

| Phase | Name | Status | Key Deliverables |
|-------|------|--------|-----------------|
| 0 | Rebranding | ✅ Done | Sport of Kings → DojoHub → ClubForge |
| 1 | Multi-Tenancy Foundation | ✅ Done | tenant_id on all tables, RLS, middleware, context |
| 2 | Public Platform (SaaS Marketing) | ✅ Done | Landing page, pricing, demo, about, FAQ, privacy, terms |
| 3 | Onboarding & Provisioning | ✅ Done | Onboarding wizard, provisioning API, feature gate, Stripe plans, trial |
| **4** | **Member Experience** | 🔶 In progress | Per-tenant registration, theming, tenant settings, Stripe Connect, guardian/child flow, profile media |
| 5 | Platform Operations | ⬜ Planned | Super-admin dashboard, usage metering, tenant management |
| 6 | Scale & Differentiation | ⬜ Planned | Terminology engine, automation, custom domains, white-label |

---

## Phase 1 Details — Multi-Tenancy Foundation ✅

**What was built:**
- Added `tenant_id` UUID column to all 20 tables
- Created `tenants` and `tenant_members` tables
- Implemented RLS policies on every table using `current_tenant_id()` function
- Built subdomain-based tenant resolution middleware (`src/middleware.ts`)
- Created server-side tenant context (`getTenantId()`, `requireTenantId()`)
- Created client-side tenant context (`useTenant()` hook, `TenantProvider`)
- Updated all API routes to include tenant context
- Updated admin pages for tenant scoping

**Migrations:** `001_multi_tenancy.sql`, `002_tenant_resolution_fallback.sql`, `003_tenant_gap_fix.sql`

---

## Phase 2 Details — Public Platform ✅

**What was built:**
- Full SaaS landing page with hero, pain→solution, features, pricing preview, CTA
- 3-tier pricing comparison page with FAQ
- Demo booking form with self-service trial fallback
- About page (company origin story)
- FAQ with 16 questions across 5 categories (accordion UI)
- SaaS-context privacy policy (data processor vs controller, GDPR)
- SaaS-context terms of service (subscriptions, data ownership, 2.5% fee)
- Updated Navbar (Features, Pricing, Demo, Login, "Start Free Trial" CTA)
- Updated Footer (Product, Company, Legal columns)

**Deleted:** `/launch` (birthday page), `/naseeha` (redirect), `/join` (location picker)
**Fixed:** Dead `/join` link in `checkout/cancel/page.tsx` → `/pricing`

---

## Phase 3 Details — Onboarding & Provisioning ✅

**What was built:**
- Schema migration `004_onboarding_schema.sql` (tier rename, onboarding columns, INSERT RLS)
- Feature gate service (`feature-gate.ts`) — tier-based access + usage limits
- Stripe plans config (`stripe-plans.ts`) — plan mapping + price ID placeholders
- Service-role Supabase client (`supabase/admin.ts`) — for provisioning
- Trial management utilities (`trial.ts`) — 14-day countdown + warnings
- 5-step onboarding wizard (`/get-started`) — Your Details → Club → Location → Plan → Review (reworked 2026-11-29 to 3 steps + the card page: see DECISIONS "Club signup and first run")
- Provisioning API (`/api/onboard`) — atomic pipeline: auth → tenant → profile → member → location → Stripe
- Slug availability API (`/api/check-slug`) — with reserved word blocking
- Updated types: `SubscriptionTier` → `'starter' | 'pro' | 'elite'`

**TODO before going live:**
- [ ] Run `004_onboarding_schema.sql` on Supabase
- [ ] Set `SUPABASE_SERVICE_ROLE_KEY` env var
- [ ] Create 3 Stripe Products with Price IDs
- [ ] Set `STRIPE_PRICE_*` env vars

---

## Phase 4 Plan — Member Experience

**Goal:** Club members can self-register and use their club's branded portal.

| Item | Description | Complexity |
|------|-------------|-----------|
| Per-tenant member registration | Adapt `/register` for `/{slug}/register` | High (1700-line page refactor) |
| Dynamic theming | Apply tenant's `primary_color` + logo across member-facing pages | Medium |
| Tenant settings page | `/admin/settings` — branding, contact info, terminology config | Medium |
| Stripe Connect onboarding | Club owner links their Stripe account at `/admin/settings/payments` | High |
| Member payment flow | Members pay club's connected Stripe account, ClubForge takes 2.5% | High |

---

## Phase 4 Progress — Member Experience 🔶

**Done so far (2026-06 → 2026-07):**
- Per-tenant member registration live at `/register` (adult + child), tenant-themed.
- Stripe Connect member payments — members pay the club's connected account, 2.5%
  platform fee (`/api/stripe/checkout-connected`, `checkout-success`).
- Tenant settings page (`/admin/settings`), including `require_profile_photo`.
- **Guardian / child flow** (see ARCHITECTURE → Guardian/Child Accounts):
  - Parent→child Stripe checkout (relationship-validated, was 403 for everyone).
  - Admin-backed `/api/member/*` endpoints (profile GET/PATCH, memberships,
    attendance-count, children) so guardians can view **and edit** children despite
    no guardian RLS policy.
  - Dashboard fixes: correct default profile, pending-membership banner, membership
    card gated to `active`, `isGuardianOnly` derived from "any membership row".
- **Profile pictures:** reliable server-side upload (`/api/upload-profile-image` →
  public `avatars` bucket); mandatory-photo enforced + hard-fails registration when
  it can't be saved; `AvatarUpload` uses the same path; dashboard reminder prompts
  members/guardians to add a missing photo.
- **Tenant/auth resolution hardening (2026-07):** member catalog endpoints and
  admin auth (`requireAuth`) now resolve the tenant from the request context
  (subdomain/custom domain), not the user's `tenant_members` rows. Fixed the
  guardian **empty location dropdown / "Failed to load membership options"**
  (reporter-confirmed) and platform-admin/multi-tenant 403s on admin endpoints.
- **Announcement emails (2026-07):** fixed a 500 that broke *all* announcement
  sends — the recipient query used an invalid `profiles!inner` embed on
  `memberships` (no FK). Now fetches profiles separately; child accounts route to
  the guardian's real email (deduped); legacy unlinked children fall back to
  their own real email. Modal shows a recipient-count preview (countOnly dry run
  of the same endpoint) before sending, and an opt-in checkbox to also include
  pending-payment members (default off).
- **Admin members page stats (2026-07):** membership-status stat cards with
  descriptors (Total Profiles / Active / Pending Payment / No Membership —
  mutually exclusive buckets), clickable as toggling filters; matching status
  dropdown options.
- **Promo codes (2026-07):** page always showed "Stripe Not Activated" because it
  gated on `stripe_account_id`, which `/api/admin/settings` strips as sensitive —
  now gates on a safe `has_stripe_account` boolean. `/api/stripe/coupons` was
  unauthenticated and trusted a client-supplied account id; now requires tenant
  admin (connected account resolved server-side) or platform admin (platform
  account), rate-limited.
- **Admin member editing (2026-07):** Edit Member modal now edits personal
  details (name, email incl. login email via auth admin API, phone, DOB) and
  membership tier (records only — not Stripe billing) via
  `POST /api/admin/update-member`. Members-page modals render via `ModalPortal`
  (portal to body) so dialogs are always viewport-centred — inline rendering
  could land them at the bottom of long pages. Stripe selectors (edit member +
  member profile) are schema-driven: hidden for no-stripe schemas
  (has_stripes=false presets), 0..max_stripes otherwise with 4/12 fallback.
- **Guardian child check-in (2026-07):** every guardian check-in 403'd — the
  endpoint validated the parent-child link by reading the child's profile with
  the user-scoped client (profiles RLS has no guardian policy). Lookups now use
  the admin client (fix `c75519d`); covers TodayClassCard, classes page and
  instructor attendance, which share `/api/attendance/checkin`. Sweeping the
  same pattern found two more (fix `315e5ab`): professor promotions silently
  updated 0 rows (grading/promote belt write ran as the caller; only admins
  pass RLS), and multisite available-locations 404'd for guardians (now has
  explicit auth + admin-client, tenant-scoped reads).
- **Platform mail merge (2026-07):** personal from-addresses (gmail etc.) made
  Resend reject the whole send. Unverified from-domains are now rewritten to
  `Name <noreply@clubforgehq.com>` with the requested address as Reply-To
  (verified domains configurable via `RESEND_VERIFIED_DOMAINS`).
- **Modal system overhaul (2026-07):** root cause of mis-anchored/clipped modals
  found — `.page-transition` (template.tsx) entrance animation persisted an
  identity transform (fill-mode both), making page divs the containing block for
  position:fixed; keyframes now end at `transform: none`. Overlay is scrollable
  with `.modal` centred via margin:auto + 90dvh (tall modals no longer clip the
  top). Since the CSS fix alone didn't resolve it in the field, ALL 23 modals
  across 17 files now render via `ModalPortal` (portal to document.body + scroll
  lock) — this is the convention for any new modal (see DECISIONS → CSS Gotcha).

- **Security hardening — responsible disclosure (2026-09-05):** an external
  researcher reported, and we confirmed live: anon SELECT on `tenants` (13
  active rows incl. contact + Stripe ids), bucket-wide `tenant-assets`
  policies (any signed-in user could list/overwrite/delete any club's logo —
  All Out Warriors' logo was destroyed during their proof), self-editable
  `profiles.role` (a real escalation via `resolveTenantForUser`'s profile
  fallback, not just a control-plane gap), and 42P17 recursion on
  `tenant_members`. Also found in the same pass: owner UPDATE on `tenants`
  allowed self-service tier/status changes; 004's INSERT policies let any
  signed-in user create tenants directly (any slug/tier); `avatars` and
  `videos` had the same policy shape. Fix = `014_security_hardening_authz.sql` + app release
  (middleware / manifest / check-slug / dashboard layout read `tenants_public`
  or use the admin client; logos upload via `/api/admin/upload-logo`; videos
  upload to `videos/<tenantId>/`). Verify with
  `scripts/verify-security-posture.mjs`; one-off cleanup flags in
  `scripts/cleanup-disclosure-2026-09.mjs`.
  **Status 2026-09-05:** 014 applied by the owner; verify script all-PASS
  (anon probes, plus storage/tenant probes signed in as an admin account);
  squatted `info@alloutwarriors.com` auth user deleted; All Out Warriors'
  dead `logo_url` cleared (club must re-upload). **Still pending:** enable
  CAPTCHA + Auth rate limits in the Supabase dashboard (needs token wiring in
  `/register`, `/get-started`, `/login`); researcher to validate with a plain
  member account (the role self-edit probe is inconclusive for admin accounts
  — admins may edit roles in their own club by design), then delete their two
  trial accounts (`scripts/cleanup-disclosure-2026-09.mjs
  --delete-researcher-accounts --yes`).

- **Non-martial-arts clubs (2026-09-05, customer request from a 24/7 gym):**
  the belt-progress toggle (Admin → Grading & Rank Settings) previously only
  removed the Rank Progress nav/page; it now also hides the Current Rank card
  on the member dashboard, the belt badge + Rank Progress card on the member
  profile, and redirects `/dashboard/progress`. Welcome email: default wording
  is now club-type aware (`src/lib/welcome-email-copy.ts` — Gi/mats copy only
  for martial-arts club types; the static fallback template is neutral), and
  Admin → Settings → General has a "Member Emails" switch
  (`settings.welcome_email_enabled`, honoured by `/api/email/welcome`) so any
  tier can turn the automated email off. Existing tenants keep their seeded
  copy — use `scripts/set-welcome-template.mjs --tenant <slug> --yes` to
  rewrite one. Wording customisation stays Pro-gated (Email Templates).

- **Member contact routing (2026-09-05):** members were emailing ClubForge
  support to cancel club memberships. Root cause: member-facing help links
  were hard-coded to `support@clubforgehq.com` — Membership page "Contact
  Support" button (next to "cancellations" copy), the dashboard payment-info
  modal (also hard-coded to "Cheadle Masjid"), the checkout-cancel page, and
  the payment-reminder reply-to. All now resolve to the club's contact email
  (fallback: owner login email) via `useDashboard().tenantContactEmail`;
  add-child now redirects with `?paymentInfo=true` (legacy `?cheadle=true`
  still accepted). See DECISIONS → Member-facing contact points.

- **Children, photos, custom templates (2026-09-05):**
  - *Guardian everywhere:* `sendEmail()` swaps child dummy addresses for the
    guardian's (covers welcome, payment, event, webhook mails in one place);
    staff pages show the guardian's email via `useGuardianContacts()`
    (`GET /api/staff/guardian-contacts`); admin members list/details show
    "Guardian: name · email · View guardian" on children and "Guardian of: …"
    on guardians; payment reminders and CSV export use the guardian address.
  - *Staff photo editing:* `MemberPhotoEditor` (upload, or **take a photo** with
    live camera preview, square crop, device-camera fallback) in the admin Edit
    Member modal and on instructor "My Students" (`StudentPhoto`), via
    `POST /api/staff/member-photo` (admin + instructor, tenant-checked).
  - *Zoom:* `PhotoLightbox` — click any avatar on the members list/details or
    students table to view full size (`Avatar` gained `onClick`).
  - *Custom email templates (Pro/Elite):* Email Templates page now has "New
    Template" (`custom_*` keys, name/description editable, delete) and a
    **Send** flow reusing `/api/email/announcement` (`templateKey`) with the
    same location/audience/include-pending options and live recipient count.
    Placeholders `{{firstName}}`, `{{clubName}}`.

- **Admin "Add Member" (2026-09-05):** the old Create User (name/email/
  password/role, placeholder DOB) is replaced by `CreateMemberModal` +
  rewritten `POST /api/admin/create-user` (requireAdmin, tenant-scoped):
  adult or child (child = generated dummy login + `parent_guardian_id` to a
  chosen adult member), full personal/address/emergency/medical details,
  gender, role (+ `instructors` row for staff roles), schema-driven rank &
  stripes, membership (location + type + active/pending/none), photo
  (upload or take one via `CameraCapture`), waiver/etiquette flags, and for
  adults an optional welcome email and a set-password email (Supabase
  recovery link → `/reset-password`). Blank password ⇒ generated and shown
  once in the success panel with copy. Full cleanup on any failure.

- **Fuller Edit Member + roster zoom (2026-09-05):** the admin Edit Member
  modal now covers gender, address/city/postcode, emergency contact,
  medical info, waiver + etiquette flags (timestamps set server-side only
  when a flag changes), a guardian selector for child accounts, and per
  membership a **status** select (active / pending / inactive / cancelled;
  cancelled/inactive set `end_date`) alongside the tier select.
  `POST /api/admin/update-member` whitelists the new fields, validates
  gender + guardian (adult member of the tenant), and accepts
  `membershipUpdates[{ id, membership_type_id?, status? }]`. Class roster
  avatars open the `PhotoLightbox`; checked-in members show their photo
  with a green tick badge instead of a photo-less green circle.

- **Members page: membership state at a glance (2026-09-05):** every row
  now carries a status line — Active (plan name, £/mo, "Stripe subscription"
  chip when `stripe_subscription_id` is set), Pending payment (plan chosen,
  checkout never completed), Cancelled/Inactive, or No membership with the
  reason (guardian-only / staff account / never chose a plan). Stat-card
  descriptors quantify the buckets (Stripe-paying vs free/manual; guardian ·
  staff · cancelled · never-chose breakdown) and the status filter labels
  say the same thing. NB `membership_types.price` is stored in **pounds**
  (types.ts comment says pence — wrong; the UI renders `£{price}/mo`).

- **Admin cancellations sync to Stripe (2026-09-06):** `membership-billing.ts`
  + `POST /api/admin/membership-status`. Edit Member status select and the
  Memberships page (dropdown, "Cancel now", new "End at period end") all
  cancel / schedule / resume the member's subscription on the club's
  connected Stripe account and stamp `end_date`; `/api/stripe/cancel`
  rewritten to the same helper (it previously hit the platform account, so
  admin cancels of connected-account subscriptions silently failed). Connect
  webhook now also records `end_date` when renewal is stopped/resumed in the
  Stripe dashboard. See DECISIONS → Membership status ↔ Stripe.

- **UX/bug review batch 1 (2026-09-06)** — from the product review, items
  1,2,3,5,7,8,10,13,17,19,23,25:
  - Instructors get their own roster at `/instructor/class-roster` (re-exports
    the admin page; writes go through staff endpoints `/api/attendance/checkin`
    with `classDate` for staff back-dating and new `/api/staff/attendance-remove`).
    Sidebar/bottom-nav links fixed; admin bottom nav hides Grading when belts are off.
  - Member announcements filtered by audience (staff-only hidden from members)
    and by the member's/children's membership locations.
  - Today's Class card handles multiple active memberships (multisite).
  - `/api/auth/role` resolves the role for the club the request is on.
  - Debug `console.log`s removed from register/login/professor/progress/attendance
    (register was logging the club's Stripe account id).
  - Legacy wording: naseeha/announcement titles, neutral etiquette + waiver
    defaults; Cheadle rule generalised to a location setting
    `settings.payment_offline` ("Payments collected in person") on
    Admin → Locations; add-child returns `paysViaClub` (`isCheadleMasjid` kept as alias).
  - Error boundaries + loading for instructor/professor sections.
  - Admin overview stats now count PEOPLE (Active Members / Pending Payment /
    Total Profiles) and deep-link to `/admin/members?status=…` (page reads it).
  - aria-labels/titles on all icon-only buttons.
  - Instructor My Students "Details" modal (`/api/staff/member-details`):
    emergency contact, medical, guardian contact, memberships, recent attendance.
  - Members: "Manage payment details" opens a restricted Stripe customer portal on
    the club's connected account (`/api/stripe/member-portal`; config created once
    per club, cached in `settings.stripe_portal_config_id`; cancel/pause/plan
    changes disabled).
  - Check-in stays open 30 minutes after a class ends (Today card + Classes page).

- **Class membership tiers didn't persist (2026-09-17, HaMeem + demo):** root
  cause was `sanitiseSelect` in `/api/admin/crud` — an exact-string allowlist
  of four embeds that silently fell back to `*` for anything else, so the
  Classes page never received `class_membership_types(...)` (or its
  location/instructor embeds), the edit form opened with tiers unticked, and
  saving did delete-all + reinsert-ticked, wiping the links that WERE in the DB.
  Members page (`membership_types(name, price)` — a space broke the match),
  data-export, reports, memberships and professor-access were degraded the same
  way. Fix: structural validator `src/lib/select-sanitiser.ts` (allowed tables
  only, `tenants`/`platform_admins` blocked, nesting ≤ 3, plain columns), unit
  cases in the scratch test; Classes page now applies a tier DIFF and surfaces
  link errors instead of showing success regardless. Any club whose tiers were
  wiped by an earlier re-save must re-tick them once.

- **Payment reminder "Email template not found" (2026-09-17, HaMeem + demo):**
  the `payment_incomplete` template was never seeded for any club (onboarding
  and migration 012 skip it; the old global migration was never run and had
  Sport of Kings wording). Fix: `/api/admin/send-payment-reminder` now uses
  `requireAdmin`, checks the member belongs to the club, builds the payment
  link on the club's own domain, and falls back to a built-in club-branded
  template (`email-templates/payment-reminder.tsx`) when the club has no DB
  template. Onboarding now seeds `payment_incomplete`; existing clubs seeded
  with `scripts/seed-email-template.mjs --key payment_incomplete --all --yes`
  so Pro/Elite can edit it under Email Templates.

- **Placeholder addresses (2026-09-17, demo tenant):** sending to `@example.com`
  members failed with Resend's cryptic "Invalid `to` field". `sendEmail()` and
  the payment-reminder route now check `undeliverableReason()`
  (`src/lib/member-contact.ts`) after guardian resolution and return a plain
  explanation; demo-tenant members can never receive mail by design.

- **SEO / AEO audit (2026-09-17):** full findings and a four-batch plan in
  `.agent/SEO_PLAN.md`. Nothing shipped yet; Batch A (static marketing pages,
  title template, www redirect, sameAs, metadata gaps, sitemap dates, perf)
  is the next coding session. Owner to grant GSC access (plan section 4).

- **Class roster "Failed to load classes" (2026-09-21, HaMeem):** fallout from
  the 2026-09-17 sanitiser fix. The roster selected `classes.membership_type_id`,
  a column that exists only in an unapplied legacy migration; the old sanitiser
  had silently replaced that select with `*`, the new one passes it through and
  PostgREST rejected it. Removed the column from the roster select/type and the
  legacy single-tier fallback (tiers live only in `class_membership_types`).
  Added `scripts/verify-crud-selects.mjs`, which extracts every CRUD select
  string in `src/` and runs each against the live DB (28 checked, 0 failing) —
  run it whenever an admin page select changes.

- **Cancelled members still being charged (2026-10-01, HaMeem):** three causes,
  none of them the stored-id cancel itself (all 84 stored ids are on HaMeem's
  connected account). (1) Memberships cancelled before 2026-09-05 were
  record-only — 3 HaMeem rows (24 Aug, 26 Aug, 1 Sep) never reached Stripe and
  nothing in the UI could retry them. (2) Each checkout creates a new Stripe
  customer + subscription and the row keeps only the latest id, so a member who
  paid twice (or again after a failed payment) had an earlier subscription the
  cancel never touched. (3) Deleting a member removed the rows and left the
  subscription running. Fix: cancellations sweep the connected account by
  subscription metadata (`cancelOtherLiveSubscriptions`), member delete calls
  `cancelAllSubscriptionsForUser` and aborts if Stripe refuses, and a new
  **Billing check** (Admin → Memberships, `/api/admin/billing-check`) lists
  subscriptions still charging for cancelled/deleted/duplicate cases with a
  "Stop billing" action. Verified with `scripts/test-billing-stripe.mjs` against
  Stripe test mode (19 checks) and `scripts/test-billing-classify.mjs` (20
  checks); the modal was not viewed in a browser and live data is unchecked
  until the owner runs it. Not done: preventing a second checkout for a
  membership that already has a live subscription.

**Still open in Phase 4:**
- Per-tenant registration page refactor (still ~1700 lines).
- Dynamic theming coverage audit across all member-facing pages.
- Backfill/prompt existing members with `profile_image_url = null`.

---

## Phase 5 Plan — Platform Operations

**Goal:** ClubForge team can manage all tenants from a central dashboard.

**Started early (2026-09-05) — `/platform/tenants` tenant health view:**
per-tenant Status (is_active + subscription status), Stripe Connect state
(connected / pending setup / not connected, from `stripe_connect_enabled` +
`stripe_account_id`), Trial ends (days left, "ended Xd ago" for lapsed
trials), and Last used (latest auth sign-in across the tenant's members,
owner and guardian profiles, or latest attendance check-in — computed in
`GET /api/platform/tenants` from auth users — RPC `platform_user_activity()`
if optional migration 015 is applied, else adaptive `listUsers` paging that
skips the one corrupt auth row — plus `attendance.check_in_time`; cached 2 min). Clickable summary chips filter (active,
inactive, on trial, trial ended, past due, Stripe connected / not), sort by
last used / trial ending / newest / members / name. Detail panel adds owner
email + last sign-in, billing-customer presence, Stripe account id, last
sign-in vs last check-in.

| Item | Description |
|------|-------------|
| Super-admin dashboard | `/platform-admin` — tenant list, revenue, health metrics |
| Usage metering | Track member count, location count per tenant for limit enforcement |
| Tenant management | Upgrade/downgrade, suspend, extend trial, impersonate |
| Platform analytics | MRR, churn rate, trial conversions, ARPU |
| Broadcast messaging | Platform-wide announcements to all club owners |

---

## Phase 6 Plan — Scale & Differentiation

**Goal:** Features that no competitor has.

| Item | Description |
|------|-------------|
| Dynamic terminology engine | "Belt" → "Rank" → "Grade" based on club type |
| Automation workflows | Grading → email notification → certificate generation |
| Custom domain mapping | Pro+ clubs map their own domain via Vercel API |
| White-label CSS injection | Elite clubs customize colors, fonts, logo placement |
| Content marketing | Blog, docs, API docs, changelog |

---

## Competitor Landscape

| Competitor | Price/mo | ClubForge Advantage |
|-----------|---------|-------------------|
| Mindbody | £139-£699 | Cheaper, faster, progression system |
| Glofox | £110-£300 | Belt/rank system, white-label |
| Gymdesk | £65-£125 | Multi-tenant, belt system, modern UI |
| Zen Planner | £99-£227 | Modern stack, faster UX |

**ClubForge's moat:** Structured progression system (belt → grading → coach feedback → audit trail). No competitor has this end-to-end.
