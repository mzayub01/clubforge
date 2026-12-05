# ClubForge — Project Architecture & Context

> **Last updated:** 2026-12-05 (Phase 4 in progress — see "Recent additions (2026-09)" below for new modules/endpoints; each row is labelled with its date)
> **Repository:** `c:\Users\user\dev\dojohub`
> **Live Domain:** `clubforgehq.com`

---

## What is ClubForge?

ClubForge is a **multi-tenant SaaS platform** for managing clubs (martial arts gyms, boxing clubs, dance studios, etc). It's the operating system that handles members, classes, attendance, billing, belt progression, and everything else a club operator needs.

**Origin:** Built originally as "Sport of Kings" (a single BJJ club app), then rebranded to "DojoHub", then to **"ClubForge"** as part of the SaaS transformation.

**Business Model:**
- Club owners pay ClubForge a monthly subscription (Starter £39 / Pro £129 / Elite £349)
- ClubForge takes 2.5% platform fee on member payments processed through Stripe Connect
- 14-day free trial, payment method required at signup

---

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| **Framework** | Next.js 14 (App Router) | `src/app` directory structure |
| **Language** | TypeScript | Strict mode enabled |
| **UI** | React 19 | Client + Server components |
| **Styling** | CSS Variables + Glassmorphism | Dark theme, gold (#c5a456) accent |
| **Icons** | Lucide React | Consistent icon library |
| **Auth** | Supabase Auth | Email/password, session cookies |
| **Database** | Supabase (PostgreSQL) | RLS enforced on all tables |
| **Payments** | Stripe | Platform subscriptions + Connect for club billing |
| **Deployment** | Vercel | Edge middleware, auto-deploy |
| **Email** | React Email templates | Stored in `src/lib/email-templates/` |

---

## Multi-Tenancy Architecture

### How Tenants Work

1. **Subdomain-based resolution:** `{slug}.clubforgehq.com` → middleware extracts slug
2. **Middleware** (`src/middleware.ts`) sets `x-tenant-id` and `x-tenant-slug` headers
3. **Server components** use `getTenantId()` / `requireTenantId()` from `src/lib/tenant.ts`
4. **Client components** use `useTenant()` hook from `src/lib/tenant-provider.tsx`
5. **Database** enforces isolation via RLS policies using `current_tenant_id()` function

### Tenant Resolution Flow

```
Browser → {slug}.clubforgehq.com
  → middleware.ts
    → extractSlugFromHost(host)
    → Supabase query (anon key): tenants_public WHERE slug = ? AND is_active = true
    → Sets x-tenant-id header
  → Server component / API route
    → getTenantId() reads header
    → All Supabase queries automatically scoped by tenant_id
```

### Database: Key Tables

| Table | Purpose | Tenant-scoped? |
|-------|---------|---------------|
| `tenants` | Club instances (slug, name, tier, Stripe IDs) | Root table |
| `tenant_members` | User ↔ Tenant junction with role | Yes |
| `profiles` | User details (name, belt, contact) | Yes |
| `locations` | Training venues | Yes |
| `membership_types` | Pricing/membership plans | Yes |
| `memberships` | Active member subscriptions | Yes |
| `classes` | Recurring class schedule | Yes |
| `attendance` | Check-in records | Yes |
| `belt_progression` | Belt/rank history | Yes |
| `events` | Seminars, competitions | Yes |
| `event_rsvps` | Event registrations + payments | Yes |
| `announcements` | Club news/updates | Yes |
| `videos` | Technique library | Yes |
| `naseeha` | Weekly advice/content | Yes |
| `waitlist` | Capacity overflow queue | Yes |

### Subscription Model

| Tier | Price | Members | Locations | Staff |
|------|-------|---------|-----------|-------|
| **Starter** | £39/mo (£31 annual) | 150 | 1 | 3 |
| **Pro** | £129/mo (£103 annual) | 750 | 3 | 10 |
| **Elite** | £349/mo (£279 annual) | ∞ | ∞ | ∞ |

Type enum: `'starter' | 'pro' | 'elite'` (updated from old `'free' | 'pro' | 'enterprise'`)

### Subscription Lifecycle

```
trialing → active (payment method added)
trialing → cancelled (trial expires)
active → past_due (payment fails)
past_due → active (payment recovered)
past_due → cancelled (3 failed attempts)
active → cancelled (owner cancels)
cancelled → active (resubscribes)
```

---

## Directory Structure

```
src/
├── app/
│   ├── (public pages)
│   │   ├── page.tsx          # SaaS landing page
│   │   ├── pricing/          # 3-tier comparison
│   │   ├── demo/             # Book a demo form
│   │   ├── about/            # Company story
│   │   ├── faq/              # SaaS FAQ (16 questions)
│   │   ├── privacy/          # SaaS privacy policy
│   │   ├── terms/            # SaaS terms of service
│   │   ├── get-started/      # Club owner signup (3 steps + Stripe card page)
│   │   ├── login/            # Auth
│   │   └── register/         # Member registration (1700 lines, per-tenant in Phase 4)
│   │
│   ├── admin/                # Club admin dashboard
│   │   ├── page.tsx          # Admin overview
│   │   ├── members/          # Member management
│   │   ├── classes/          # Class scheduling
│   │   ├── events/           # Event management
│   │   ├── membership-types/ # Plan configuration
│   │   ├── reports/          # Analytics/reports
│   │   └── schedule/         # Schedule templates
│   │
│   ├── dashboard/            # Member dashboard
│   │   ├── page.tsx          # Member overview
│   │   ├── membership/       # Membership details
│   │   ├── progress/         # Belt progression
│   │   ├── events/           # Event RSVP
│   │   └── videos/           # Technique library
│   │
│   ├── instructor/           # Instructor dashboard
│   ├── professor/            # Professor dashboard
│   │
│   └── api/
│       ├── onboard/          # Tenant provisioning
│       ├── check-slug/       # Slug availability check
│       ├── stripe/           # Stripe webhooks/checkout
│       ├── admin/            # Admin operations
│       ├── attendance/       # Check-in
│       ├── grading/          # Belt promotions
│       └── email/            # Email sending
│
├── lib/
│   ├── types.ts              # All TypeScript interfaces
│   ├── tenant.ts             # Server-side tenant context
│   ├── tenant-provider.tsx   # Client-side tenant context
│   ├── feature-gate.ts       # Tier-based feature access control
│   ├── stripe.ts             # Stripe client (lazy init)
│   ├── stripe-plans.ts       # Plan config + Price IDs
│   ├── trial.ts              # Trial status calculator
│   ├── email.ts              # Email sending
│   ├── email-templates/      # React Email templates
│   ├── supabase/
│   │   ├── client.ts         # Browser Supabase client
│   │   ├── server.ts         # Server Supabase client
│   │   ├── middleware.ts     # Auth session refresh
│   │   └── admin.ts          # Service-role client (bypass RLS)
│   └── hooks/
│       └── useTenantId.ts    # Client hook for tenant ID
│
├── components/
│   ├── Navbar.tsx            # SaaS navigation
│   ├── Footer.tsx            # SaaS footer
│   ├── BJJBelt.tsx           # Belt rank display
│   ├── BeltSelector.tsx      # Belt picker
│   ├── Avatar.tsx            # User avatar
│   ├── AvatarUpload.tsx      # Avatar upload
│   ├── dashboard/            # Dashboard-specific components
│   ├── events/               # Event components
│   └── grading/              # Grading components
│
└── middleware.ts             # Root middleware (tenant + auth)
```

---

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server-only, for provisioning) |
| `STRIPE_SECRET_KEY` | Stripe secret key (server-only) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe publishable key |
| `STRIPE_PRICE_STARTER_MONTHLY` | Stripe Price ID for Starter monthly |
| `STRIPE_PRICE_STARTER_ANNUAL` | Stripe Price ID for Starter annual |
| `STRIPE_PRICE_PRO_MONTHLY` | Stripe Price ID for Pro monthly |
| `STRIPE_PRICE_PRO_ANNUAL` | Stripe Price ID for Pro annual |
| `STRIPE_PRICE_ELITE_MONTHLY` | Stripe Price ID for Elite monthly |
| `STRIPE_PRICE_ELITE_ANNUAL` | Stripe Price ID for Elite annual |
| `NEXT_PUBLIC_BASE_DOMAIN` | Base domain (default: `clubforgehq.com`) |

---

## Roles & Permissions

| Role | Scope | Capabilities |
|------|-------|-------------|
| **Admin** | Tenant-wide | Everything within the tenant (members, classes, events, settings) |
| **Instructor** | Assigned classes | Teach classes, take attendance, view assigned members |
| **Professor** | Assigned classes | Attendance, grading, feedback, belt promotions |
| **Member** | Own data | View schedule, check-in, view belt progress, RSVP to events |

> **Note:** Current DB enum is `member | instructor | professor | admin`. Future plans include adding `owner`, `coach`, and `staff` roles.

### Platform Admins (super-admin)

Platform-level access is a **separate** system from `tenant_members.role`: a row in
`public.platform_admins` (`user_id` → `auth.users`; **no RLS policies**, so service-role
only — migration `002_platform_admins.sql`). It is checked server-side in
`platform/layout.tsx`, `/api/auth/role` (login redirect → `/platform`), `requireAuth`
(a platform admin acts as admin of whichever tenant is being browsed), and the
`/api/platform/*` routes. `/platform` is **apex-domain only** — middleware redirects it
away on tenant subdomains — so platform admins sign in at `clubforgehq.com/login`.

**Grant / revoke / list** with `scripts/create-platform-admin.mjs` (reads
`SUPABASE_SERVICE_ROLE_KEY` from `.env.local`):

```
node scripts/create-platform-admin.mjs --list
node scripts/create-platform-admin.mjs --email ops@example.com [--password …] [--first-name …] [--last-name …]
node scripts/create-platform-admin.mjs --remove --email ops@example.com
```

Creates a confirmed auth user if one doesn't exist (the `on_auth_user_created` trigger
adds the `profiles` row from `user_metadata`), generating and printing a one-time
password when none is supplied, then inserts the `platform_admins` row. Existing auth
users are reused unchanged. `--remove` only deletes the `platform_admins` row.

---

## Guardian / Child Accounts

A guardian (parent) can register and manage one or more children. Each child is a
**separate Supabase auth user** ("phantom" account) with its own `profiles` row,
linked to the guardian via `profiles.parent_guardian_id` (→ guardian's `profiles.id`)
and flagged `is_child = true`. Children may have their own `memberships`.

**RLS caveat (important):** `profiles`/`memberships` RLS only grants access when
`auth.uid() = user_id` (or admin/instructor). There is **no guardian policy**, so a
guardian's *browser* client cannot read or write a child's rows. All
guardian-on-behalf-of-child access therefore goes through **admin-backed API routes**
that re-validate the parent-child relationship server-side:

| Endpoint | Purpose |
|----------|---------|
| `GET /api/member/profile?userId=` | Read own or a child's full profile |
| `PATCH /api/member/profile` | Update own or a child's profile (whitelisted fields, admin client) |
| `GET /api/member/memberships?userId=` | Read own or a child's memberships |
| `GET /api/member/attendance-count?userId=` | Attendance count for own or a child |
| `GET /api/member/children` | List a guardian's children |
| `POST /api/parent/add-child` | Create a child (profile + membership + optional photo) |
| `POST /api/upload-profile-image` | Server-side avatar upload (admin → `avatars` bucket) |
| `POST /api/attendance/checkin` | Check in self or a child (guardian validated via admin client) |
| `GET /api/multisite/available-locations` | Multisite options for self or a child (auth: self/guardian/staff) |
| `GET /api/staff/guardian-contacts` | Staff only: child → guardian contact map for the tenant (used by `useGuardianContacts()` so children show the guardian's email everywhere) |
| `POST /api/staff/member-photo` | Staff only: upload / camera-capture a member's profile photo (service role → `avatars`, updates `profile_image_url`) |
| `POST /api/admin/create-user` | Admin only: create a complete adult or child member (auth user, profile, tenant_members, optional membership, photo, welcome + set-password emails). Children get a dummy login and `parent_guardian_id` |
| `GET /api/staff/member-details?userId=` | Staff only: emergency contact, medical, guardian contact, memberships, recent attendance (instructor "Details" modal) |
| `POST /api/staff/attendance-remove` | Staff only: undo a check-in by attendance id (roster works for instructors) |
| `POST /api/stripe/member-portal` | Member/guardian: Stripe customer portal session on the club's connected account with a restricted configuration (update card, invoices; no cancel/pause/plan change) |

Staff routes live under `/instructor/*` for instructors (e.g. `/instructor/class-roster`
re-exports the admin roster page) — the `/admin` layout admits admins only.

**Child emails:** children's generated `@child.clubforge.local` addresses are never
shown or mailed. `sendEmail()` (`src/lib/email.ts`) swaps any dummy recipient for the
linked guardian's address (deduped) so every trigger is covered; staff pages display
`contactFor(email).label` from `useGuardianContacts()`; the admin members page also
lists each child's guardian (name, email, phone, "View guardian") and each guardian's
children.

The member dashboard uses a profile switcher (`DashboardProvider` + `ChildSwitcher`)
to select which profile (`selectedProfileId`) is viewed. Two derived flags drive
guardian UI, computed in `dashboard/layout.tsx`:
- `hasParentMembership` — parent has an **active** membership → controls the default
  selected profile (own vs first child).
- `isGuardianOnly` — parent has **no membership row at all** (any status) → suppresses
  the payment banner on the guardian's own profile. (Deliberately *not* active-only,
  so a parent with a pending membership still sees their own payment banner.)

Payments for a child are made by the guardian; `POST /api/stripe/checkout-connected`
allows a parent→child payment after validating the relationship.

### Public tenant data & storage authorization (2026-09 hardening)

- `public.tenants` is readable only by the tenant's owner/admins (and the
  service role). Anonymous and member code paths read **`public.tenants_public`**
  — a view (owner-executed, not `security_invoker`) exposing `id, name, slug,
  logo_url, primary_color, tagline, custom_domain, is_active, created_at` plus a
  whitelisted `settings` object (waiver/etiquette/registration text,
  `require_profile_photo`, `belt_progress_enabled`, `membership_location_mode`).
  Middleware resolves subdomains and custom domains through it (falling back to
  `tenants` only while the view doesn't exist yet). There is no client-side
  UPDATE on `tenants`: every tenant write goes through server routes.
- Storage policies are path-scoped: `tenant-assets` → `tenants/<tenantId>/…`,
  `videos` → `videos/<tenantId>/…` (legacy flat `videos/<file>` stay deletable
  by any tenant admin), both gated by
  `is_tenant_admin(storage_path_tenant_id(name, prefix))`. `avatars` has no
  client policies at all (server-side writes only). Public buckets still serve
  downloads without RLS; policies only govern list / upload / overwrite /
  delete / signed URLs.
- Logo upload: `POST /api/admin/upload-logo` (multipart `logo`, tenant admin
  only, service role, path derived from the caller's tenant, `?v=` cache-buster).
- `profiles` trigger `protect_profile_privileged_columns` rejects anon /
  authenticated changes to `role, tenant_id, user_id, parent_guardian_id,
  stripe_customer_id` (tenant admins may change them within their tenant;
  `is_child` stays writable because `/register` sets it client-side).
- Migration `014_security_hardening_authz.sql`; verify with
  `scripts/verify-security-posture.mjs` (anon probes, optional signed-in probes).

### Profile Images / Storage
- Uploads go **server-side** through `POST /api/upload-profile-image` using the admin
  client into the public **`avatars`** bucket (auto-created if missing), path
  `profile-images/...`. This replaced client-side uploads to a `profile-images`
  bucket, which were subject to Storage RLS / signup-session state and failed
  *silently* (saving `null`).
- Rendered via `next/image`; `next.config.ts` allowlists
  `*.supabase.co/storage/v1/object/public/**`.
- Club setting `require_profile_photo` makes the photo mandatory at registration; the
  register flow uploads **before** account creation and hard-fails registration if a
  required photo can't be saved (no orphaned auth user, no silent null).

---

## Recent additions (2026-09)

| Area | Where to look |
|------|---------------|
| Platform admin tooling | `scripts/create-platform-admin.mjs` (grant/revoke/list); `/platform/tenants` health view fed by `GET /api/platform/tenants` (status, Stripe Connect state, trial end, last used) |
| Security hardening | `supabase/migrations/014_security_hardening_authz.sql` (**applied**): `tenants_public` view, owner/admin-only `tenants` SELECT, tenant-scoped storage policies, `protect_profile_privileged_columns` trigger; `scripts/verify-security-posture.mjs`; `scripts/cleanup-disclosure-2026-09.mjs` |
| Member contact routing | `useDashboard().tenantName / tenantContactEmail` (dashboard layout resolves club contact → owner login email); membership help card, payment modal, checkout-cancel page, payment reminders |
| Children / guardians | `src/lib/member-contact.ts`; `sendEmail()` swaps child dummies for guardian; `useGuardianContacts()` + `GET /api/staff/guardian-contacts`; members page guardian/children links |
| Photos | `components/MemberPhotoEditor.tsx` (exports `CameraCapture`), `PhotoLightbox.tsx`, `StudentPhoto.tsx`, `Avatar` `onClick`; `POST /api/staff/member-photo`; `POST /api/admin/upload-logo` |
| Members admin | `components/admin/CreateMemberModal.tsx` + rewritten `POST /api/admin/create-user`; fuller `POST /api/admin/update-member`; per-row `membershipSummary()` on `/admin/members` |
| Billing sync | `src/lib/membership-billing.ts` (`applyMembershipStatusChange`), `POST /api/admin/membership-status`, `/api/stripe/cancel` (rewritten); connect webhook `end_date` sync |
| Email | `src/lib/welcome-email-copy.ts` (club-type aware defaults), `settings.welcome_email_enabled` (Admin → Settings → General), custom templates (`custom_*` keys) created on `/admin/email-templates` and sent via `/api/email/announcement` `templateKey`; `scripts/set-welcome-template.mjs` |
| Belt toggle | `settings.belt_progress_enabled=false` now hides the dashboard rank card, profile badge/section and redirects `/dashboard/progress` |
| Review batch 1 (2026-09-06) | `/instructor/class-roster` (re-export), `POST /api/staff/attendance-remove`, `GET /api/staff/member-details` + `components/instructor/StudentDetailsButton.tsx`, `POST /api/stripe/member-portal` + `components/dashboard/ManagePaymentButton.tsx`, location `settings.payment_offline` (Admin → Locations), `/api/auth/role` request-tenant resolution, announcements audience/location filter, 30-min late check-in (`TodayClassCard`, `dashboard/classes`) |
| Admin CRUD select validation (2026-09-17) | `src/lib/select-sanitiser.ts` — structural validator for `/api/admin/crud` `select` strings (allowed tables only, `tenants`/`platform_admins` never embeddable, nesting ≤ 3); replaced the exact-string allowlist that silently fell back to `*` and lost class tier links |
| Marketing homepage (2026-11-22) | `src/app/page.tsx` (static, no `getUser()`), content arrays at the top of the file (FEATURES, ARTS, PLANS, FAQS — FAQS also feeds the FAQPage schema). `src/components/home/`: `home.module.css` (all homepage styles and tokens), `screens.tsx` (illustrated twins of the real admin/member screens, sized in `em` off a container-query font size so they scale like screenshots), `ProductTour.tsx` (client tabs; all six panels are in the server HTML), `social-proof.ts` (CLUB_LOGOS / TESTIMONIALS, empty until approved, plus DRAFTS_FOR_APPROVAL). `Navbar.tsx` + `Navbar.module.css`: dropdown nav sitewide; `user` prop is optional and, when omitted, the bar reads the Supabase session in the browser (Supabase is dynamically imported). `Footer.tsx` + `Footer.module.css`. Product facts for public copy: `PRODUCT.md`; page direction: `.impeccable/surfaces/src-app-page-tsx.md` |
| Advertising tag (2026-12-01) | Google Tag Manager `GTM-KDN9QSTC` for ClubForge's own adverts. `src/lib/marketing-tag.ts` (pure: `isMarketingPage`, `marketingTagScript`, `needsCookieChoice`, `sendConsentToTag`; test `scripts/test-marketing-tag.mjs`). Inline script in the root layout `<head>` loads the container only on host `clubforgehq.com` and outside `PRIVATE_PATH_PREFIXES` (app, sign-in, password pages); never on club hosts, localhost or previews. Consent mode: denied until "Accept All" on `components/CookieConsent.tsx` (localStorage `clubforge_cookie_consent`, `v: 2`); `components/CookieSettingsButton.tsx` on `/privacy` reopens the banner. `src/middleware.ts` 301s `www.clubforgehq.com` to the main site. Sign-up conversion (2026-12-03): the inline script defines Google's `gtag_report_conversion(url)` (`SIGNUP_CONVERSION`, moves on after `CONVERSION_WAIT_MS` even if Google never answers); since 2026-12-05 the inline script also defines `clubforge_report_signup(url)`, which sends that conversion and `gtag('event','sign_up',{method:'free_trial'})` and redirects once; `/get-started` calls it through `goAfterSignup(url)` when `/api/onboard` succeeds (`gtag_report_conversion` is defined but no longer called by the site). Rules in DECISIONS "Advertising tag" |
| Club signup and first run (2026-11-29) | `/get-started` (client, static; `get-started.module.css`): 3 steps + Stripe card page, sessionStorage draft `clubforge_signup_draft` and `clubforge_signup_pending` (resume after backing out of the card page, `?card=back`), `?plan=`/`?billing=` preselect. `src/lib/club-slug.ts` (pure: `slugify`, `slugProblem`, `slugAlternatives`; test `scripts/test-club-slug.mjs`) used by the form, `GET /api/check-slug` (`{ available, message, suggestion }`) and `POST /api/onboard` (`{ error, field, code }` on failure; one-time sign-in link in the Stripe `success_url` via `/auth/confirm?…&onfail=`). Setup guide: `GET/POST /api/admin/setup-progress` (`requireAdmin`, actions dismiss / reopen / complete) rendered by `components/admin/SetupWizard.tsx` on `/admin` (`?welcome=1` shows the welcome line). Rules in DECISIONS "Club signup and first run" |
| Member categories (2026-11-29) | `src/lib/member-category.ts` (pure): `ownStanding()`, `categorisePerson()`, `categoriseClub()`, `isEndedStatus()`, `isTrainingMember()`; active / payment_due (payment_failed, signup_incomplete) / former / not_member. Test: `scripts/test-member-category.mjs`. Used by `/admin/members` (four category cards, default "current" view, `?status=` deep links: current, has-active, pending-payment, payment-failed, signup-incomplete, former, no-membership, no-active, waitlist-only, all), `/admin` counts, `/admin/memberships` (Ended filter and count), `/admin/reports` churn, `/admin/finance`. Check-in lists (`/admin/attendance`, `/instructor/attendance`) read `GET /api/staff/member-categories` through `src/hooks/useMemberCategories.ts`. Rules in DECISIONS "Member categories" |
| Password links via Resend (2026-11-09) | `src/lib/password-reset.ts` (`requestOrigin`, `createRecoveryLink` → `hashed_token`, `buildRecoveryUrl`, `sendPasswordEmail` set/reset variants); `GET /auth/confirm` (`verifyOtp` + session cookies on the redirect, safe `next=`); `POST /api/auth/forgot-password` (rate-limited, silent for unknown/child addresses, honest 503 on send failure); `/forgot-password` posts to it, `/reset-password` handles `?error=link_invalid`; `create-user` set-password email uses the same link. Test: `scripts/test-password-reset-link.mjs`. Supabase's own mailer is no longer used anywhere (see DECISIONS) |
| Billing check + cancellation sweep (2026-10-01) | `src/lib/membership-billing.ts` gained `listLiveSubscriptions`, `cancelOtherLiveSubscriptions` (sweep by subscription metadata) and `cancelAllSubscriptionsForUser` (member delete); `src/lib/billing-check.ts` + pure `src/lib/billing-classify.ts`; `GET/POST /api/admin/billing-check`; "Billing check" modal on `/admin/memberships`; tests `scripts/test-billing-classify.mjs` (pure) and `scripts/test-billing-stripe.mjs` (Stripe TEST mode, trial subscriptions, self-cleaning) |
| CRUD select verification (2026-09-21) | `scripts/verify-crud-selects.mjs` — extracts every `adminFetch(table, { select })` string from `src/` and runs each against the live DB; catches columns/relationships that do not exist in production (the class roster's `classes.membership_type_id`). Run after editing any admin page select |
| Payment reminder (2026-09-17) | `POST /api/admin/send-payment-reminder` (`requireAdmin`, club-domain payment link) → club `payment_incomplete` DB template else `email-templates/payment-reminder.tsx`; onboarding seeds the template; `scripts/seed-email-template.mjs --key <key> --all|--tenant <slug>` for existing clubs |
| Undeliverable addresses (2026-09-17) | `isPlaceholderEmail()` / `undeliverableReason()` in `src/lib/member-contact.ts`; `sendEmail()` returns a plain explanation for `@example.com`-style demo addresses instead of Resend's "Invalid `to` field" |
| SEO / AEO (2026-09-17) | Audit + plan in `.agent/SEO_PLAN.md`. Surface: `src/app/sitemap.ts`, `robots.ts`, `llms.txt/route.ts`, `opengraph-image.tsx`, `components/structured-data.tsx` (Organization, WebSite, SoftwareApplication, FAQPage, Breadcrumb, City), blog articles in `src/app/blog/[slug]/articles/`, `/for/*` discipline pages, ~30 city pages. Marketing pages are currently dynamic because they call `getUser()` server-side for the navbar (Batch A fixes this) |

Facts worth remembering: `membership_types.price` is whole **pounds**; member
Stripe subscriptions live on each club's **connected account** (always pass
`stripeAccount`); `.env.local` carries the **test** Stripe key so Stripe
behaviour must be verified in production; the working copy uses CRLF line
endings (scripted edits must be EOL-aware).

## Design System

### Colour Palette
- **Primary Gold:** `#c5a456` (used for CTAs, accents, highlights)
- **Background:** Dark gradient (`#0F172A` → `#1E293B`)
- **Dark Green:** `#1a3a2a` (secondary accent, nature/growth feel)
- **Text:** White/light gray hierarchy

### Design Language
- **Glassmorphism** cards (`backdrop-filter: blur`, semi-transparent backgrounds)
- **Gold accent** on all interactive elements
- **Subtle animations** (hover effects, transitions)
- **CSS Variables** for theming (`--color-gold`, `--bg-primary`, etc.)
- **Lucide React** icons throughout

### Key CSS Variables
```css
--color-gold: #c5a456
--color-green: #22c55e
--color-red: #ef4444
--bg-primary: dark background
--bg-secondary: slightly lighter card background
--text-primary: white/near-white
--text-secondary: gray
--text-tertiary: darker gray
--border-light: subtle border color
--radius-lg: border radius
--radius-xl: larger border radius
--radius-full: pill shape
--space-1 through --space-8: spacing scale
```

---

## Migrations History

| # | File | Phase | Purpose |
|---|------|-------|---------|
| 001 | `001_multi_tenancy.sql` | 1 | Tenants + tenant_members tables, tenant_id on all tables, RLS |
| 002 | `002_tenant_resolution_fallback.sql` | 1 | Fallback tenant resolution helpers |
| 003 | `003_tenant_gap_fix.sql` | 1 | Gap fixes for tenant context propagation |
| 004 | `004_onboarding_schema.sql` | 3 | Tier rename (free→starter, enterprise→elite), new columns, INSERT policies |
