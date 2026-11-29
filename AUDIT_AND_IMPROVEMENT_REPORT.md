# AXON Web Portal (`askme.pk`) — Diagnostic Audit & Improvement Report

**Audit Date:** 2026-11-29  
**Repository:** `d:\askme.pk` (`Next.js 15.5.29` + `React 19` + `@opennextjs/cloudflare@^1.20.19` + `Supabase PostgreSQL`)  
**Scope:** Static type/lint/build verification, auth/RBAC/API security & DB audit, UI & route completeness, dead/duplicate code review, and prioritized improvement checklist. *(No application source files were modified and no git commits/pushes were made during this audit.)*

---

## 1. Executive Summary & Overall Readiness Score

**Overall Production Readiness Score: `82 / 100`**  
- **Codebase & Build Health:** `92 / 100` — Zero TypeScript errors, zero ESLint errors/warnings, clean `next build` across all 50+ routes, and offline-deterministic local WOFF2 fonts (`src/app/fonts/`).  
- **Security & Access Governance:** `74 / 100` — Strong 9-tier RBAC, scrypt password hashing, Zod validation, and `SUPER_ADMIN`-locked password governance, tempered by a hardcoded session-secret fallback in `getSecret()`, unrestricted `image/svg+xml` uploads served inline, and `GET /api/portfolio` bypassing `isPublic` checks.  
- **Database & Deployment Readiness:** `76 / 100` — Clean schema (`supabase/schema.sql`), `GET`-based PostgREST diagnostics, and Cloudflare Workers/R2 support, but live deployment (`askme-delta.vercel.app`) still awaits executing `supabase/schema.sql` in Supabase SQL Editor and provisioning secrets (`AXON_SESSION_SECRET`, `RESEND_API_KEY`).  
- **Maintainability & Test Automation:** `75 / 100` — Well-structured `validation.ts` and `rbac.ts`, offset by large monolithic files (`AdminPanelClient.tsx` at 2,109 lines, `db.ts` at 2,800+ lines) and no automated unit/E2E test runner in `package.json`.

---

## 2. Test & Verification Results

### Executed Locally (Clean Pass)
| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| TypeScript Typecheck | `node node_modules/typescript/bin/tsc --noEmit` | **PASS** (`TSC_EXIT=0`) | Zero type errors across app, API routes, and libs. |
| ESLint | `npm run lint` | **PASS** (`LINT_EXIT=0`) | `✔ No ESLint warnings or errors` (`next lint` deprecation notice for Next 16). |
| Production Next.js Build | `npm run build` | **PASS** (`BUILD_EXIT=0`) | Compiled in `5.3min`; all 9 static + 40+ dynamic/API routes built (`First Load JS` shared `103 kB`; `/dashboard` `136 kB`, `/admin` `122 kB`). Temporary `.next` & `tsconfig.tsbuildinfo` cleaned afterward. |

### Observed on Previous Build / Live Endpoint (Not Re-Run in This Pass)
- **Cloudflare Workers Bundle (`npm run build:cf`)**: Passed at HEAD commit `c12d6a0` (`CF_BUILD_EXIT=0`), producing `.open-next/worker.js` and `.open-next/assets` with advisory warnings for Windows builds and `compatibility_date: 2025-05-05` in `wrangler.jsonc`.
- **Live Vercel Health Check (`https://askme-delta.vercel.app/api/health`)**: Confirmed `supabaseConfigured: true`, `supabaseKeyKind: "service_role"`, `members: 0`, `events: 0`, `certificates: 0`, `projects: 0` — confirming the live Supabase database has not yet had `supabase/schema.sql` executed.
- **Not Testable Locally (Missing Credentials)**: Live authenticated Supabase CRUD, Resend email dispatch (`axon@askme.pk`), Supabase Storage / Cloudflare R2 uploads, and `wrangler deploy` could not be executed locally because `.env.local` and cloud secrets are absent by design.

---

## 3. Must-Change Items (Bugs, Security, Auth, Env & DB Issues)

1. **Remove Hardcoded Session Secret Fallback in Production (`src/lib/auth.ts#L24-L30`)**
   - `getSecret()` currently falls back to `"axon-imac-uet-lahore-dev-secret-change-in-production"` even when `NODE_ENV === "production"` if `AXON_SESSION_SECRET` is unset or `<16` chars. Anyone reading the public GitHub repository could forge `SUPER_ADMIN` cookies on a misconfigured deploy.
   - **Fix:** Throw an explicit error in production when `AXON_SESSION_SECRET` is missing/short, and add an `exp` timestamp inside `signSession()` (`#L103-L112`) verified inside `verifySessionToken()`.

2. **Prevent Stored XSS via `image/svg+xml` Uploads (`src/app/api/upload/route.ts#L16-L21`, `src/app/api/media/[...path]/route.ts#L29-L36`)**
   - `IMAGE_TYPES` allows `image/svg+xml`, and `/api/media/[...path]` serves uploaded objects inline with their original `Content-Type`. Malicious `<script>` inside an uploaded SVG can execute on the `askme.pk` origin.
   - **Fix:** Restrict user uploads to raster images (`PNG`, `JPEG`, `WebP`) or serve `image/svg+xml` with `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff`.

3. **Enforce `isPublic` & `PENDING_APPLICANT` Guards on `GET /api/portfolio` (`src/app/api/portfolio/route.ts#L27-L43`)**
   - Unlike `/portfolio/[slug]/page.tsx`, `GET /api/portfolio?username=<slug>` returns sanitized member data even if `member.isPublic === false` or `member.rbacRole === "PENDING_APPLICANT"`.
   - **Fix:** Return `404` when `!isOwnerOrCouncil && (!member.isPublic || member.rbacRole === "PENDING_APPLICANT")`.

4. **Eliminate Email Enumeration & Silent Unconfigured Failures in OTP Request (`src/app/api/auth/otp/request/route.ts#L35-L58`)**
   - Currently returns `404` for unknown emails (allowing unauthenticated account enumeration) and saves an OTP + returns HTTP `200` (`delivered: false`) when `RESEND_API_KEY` is missing.
   - **Fix:** Return `503` if `RESEND_API_KEY` is unconfigured, and return a uniform generic `200` message regardless of whether the email exists.

5. **Consistent Static Fallback for `/talent` and `/api/og` When DB Unconfigured (`src/app/talent/page.tsx#L17`, `src/app/api/og/route.ts#L17`)**
   - `/projects`, `/events`, `/blogs`, and `/portfolio/[slug]` fall back to read-only seed data when `!isSupabaseConfigured()`, whereas `/talent` renders `0` members and `/api/og` renders generic placeholder text.
   - **Fix:** Use `MEMBERS_PORTFOLIOS` as read-only fallback when `!isSupabaseConfigured()` (matching `portfolio/[slug]/page.tsx`).

6. **Execute `supabase/schema.sql` on Live Supabase (`axon-portal`)**
   - The live Vercel deployment cannot sign in any `@askme.pk` account until `supabase/schema.sql` is executed in Supabase SQL Editor and `/api/health` runs auto-seeding (`members: 29`).

---

## 4. Can-Be-Improved Items ("اس کو چینج کر کے یہ کیا جا سکتا ہے")

1. **Split Massive Monolithic Files (`AdminPanelClient.tsx`, `MemberDashboardClient.tsx`, `db.ts`, `axonData.ts`)**
   - `AdminPanelClient.tsx` (`2,109` lines), `MemberDashboardClient.tsx` (`1,203` lines), and `db.ts` (`2,800+` lines) hurt readability and inflate client bundles (`/dashboard` is `136 kB` First Load JS).
   - **Change:** Split `db.ts` into `src/lib/db/{users,events,projects,content,governance}.ts` and split admin/dashboard tabs into lazy-loaded subcomponents.

2. **Make PostgreSQL Rate Limiting Atomic (`src/lib/rateLimit.ts#L26-L60`)**
   - Currently performs a `select` followed by `update`/`upsert`, which can race under burst traffic.
   - **Change:** Use a single PostgreSQL RPC (`INSERT INTO rate_limits ... ON CONFLICT (key) DO UPDATE`) for atomic increment-and-check.

3. **Enforce Event Capacity on RSVP (`src/app/api/events/rsvp/route.ts` + `src/lib/db.ts`)**
   - Check `attendee_count >= capacity` before accepting new RSVPs and reject closed/unapproved events cleanly.

4. **Migrate `next lint` to ESLint CLI Flat Config**
   - `next lint` is deprecated in Next.js 15.5 and will be removed in Next.js 16; migrating now avoids future upgrade breakage.

5. **Update `wrangler.jsonc` `compatibility_date` & Enable R2 When Ready**
   - Bump `compatibility_date` from `2025-05-05` to a current Workers date to eliminate build advisories.

---

## 5. Keep / Useful As-Is ("یہ چیز کام کی ہے")

- **9-Tier RBAC + `SUPER_ADMIN`-Locked Password Governance** (`src/lib/rbac.ts`, `src/app/api/admin/users/password/route.ts`): Clean scope enforcement across Advisor, President, Finance Auditor, Core Leads, Directors, Co-Directors, and Members; internal `reportsTo` mappings never leak publicly.
- **Scrypt Password Hashing, HMAC Cookies & Zod Validation** (`src/lib/auth.ts`, `src/lib/validation.ts`): Timing-safe comparisons and strict input schemas on API routes.
- **Dynamic Editorial Portfolio (`/portfolio/[slug]`) + Print/PDF `Download CV`** (`src/components/PortfolioProfileClient.tsx`, `src/lib/portfolio.ts`): Clean light/dark editorial aesthetic, accessible `<dialog>` project modal, clipboard fallback, and working CV export with `.no-print` rules.
- **Cryptographic Certificate Verification & Technical CSV Bulk Import** (`/verify`, `/api/certificates/csv`, `DigitalIdCard.tsx`): Deterministic SHA-256 verification and QR-backed digital ID cards.
- **Local WOFF2 Font Bundling + Light/Dark Theme Toggle** (`src/app/layout.tsx`, `src/components/ThemeToggle.tsx`): Eliminates Google Fonts build-time TLS flakiness and syncs `<meta name="color-scheme">`.
- **Cloudflare-Native Resend HTTP Email + `waitUntil` Jobs** (`src/lib/email.ts`, `src/lib/jobs.ts`): Zero Node TCP/SMTP dependencies.

---

## 6. Cut / Deprecate / Simplify ("یہ چیز بیکار ہے")

- **Delete Unused `src/components/PortfolioActions.tsx` (`88` lines):** Completely dead code — zero imports anywhere in `src/` since `/portfolio/[slug]` moved to `PortfolioProfileClient.tsx`.
- **Consolidate Duplicate Password Route (`/api/auth/password` vs `/api/admin/users/password`):** Both endpoints enforce `canResetPasswords` (`SUPER_ADMIN`-only) and call `setMemberPasswordHash`; keep one canonical endpoint (`/api/admin/users/password`) to reduce surface area.
- **Hide Quick-Select Role/Demo List on Production `/login` (`LoginFormClient.tsx`):** Showing internal role-switch shortcuts and a `PENDING_APPLICANT` sample (`daniyal@uet.edu.pk`) in production UI adds clutter; gate behind `NODE_ENV !== "production"` or `?demo=1`.

---

## 7. Recommended Add-Ons ("یہ چیز ایڈ آن ہونی چاہیے")

| Add-On | Value | Effort | Notes |
| :--- | :--- | :--- | :--- |
| **1. Automated Test Suite (Vitest + Playwright) + GitHub Actions CI** | High | Medium | Cover `auth`, `rbac`, `validation`, CSV parser, and critical auth/API smoke flows on every PR. |
| **2. Event Check-In -> 1-Click Certificate Issuance** | High | Medium | Let Wing Directors mark RSVPs as attended and auto-issue `Event Attendance` certificates without manual CSV roundtrips. |
| **3. Admin Setup & Health Status Banner** | High | Low | Surface `/api/health` (`seedDiagnostic`, `resendConfigured`, `supabaseKeyKind`) inside `/admin` for instant ops visibility. |
| **4. Event Capacity & Waitlist State** | Medium | Low | Prevent overbooking on `/events/[slug]` once `attendeeCount >= capacity`. |
| **5. Periodic GitHub Repo Sync Cron** | Medium | Low–Medium | Refresh `github_stars` / `github_forks` / `last_synced_at` via Cloudflare Cron Trigger or scheduled API job. |

---

## 8. Numbered Approval Checklist (Approve Item-by-Item Before Implementation)

Reply with the numbers you approve (e.g. `Approve 1, 2, 3, 6, 9`):

- [ ] **1.** Enforce `AXON_SESSION_SECRET` in production + add `exp` claim to signed session tokens (`src/lib/auth.ts`).
- [ ] **2.** Harden file uploads: disallow raw inline SVG execution / add `Content-Security-Policy: sandbox` (`upload/route.ts`, `media/[...path]/route.ts`).
- [ ] **3.** Enforce `isPublic` & `PENDING_APPLICANT` checks on `GET /api/portfolio` (`src/app/api/portfolio/route.ts`).
- [ ] **4.** Fix OTP request email enumeration + fail cleanly when `RESEND_API_KEY` is missing (`src/app/api/auth/otp/request/route.ts`).
- [ ] **5.** Add static seed fallback to `/talent` and `/api/og` when Supabase is unconfigured.
- [ ] **6.** Delete dead component `src/components/PortfolioActions.tsx` and consolidate `/api/auth/password`.
- [ ] **7.** Gate `/login` quick-select role shortcuts behind non-production / `?demo=1`.
- [ ] **8.** Make `checkRateLimit` atomic via Postgres RPC and enforce event capacity on RSVPs.
- [ ] **9.** Split `db.ts`, `AdminPanelClient.tsx`, and `MemberDashboardClient.tsx` into modular files + migrate to ESLint flat config (`next lint` -> ESLint CLI).
- [ ] **10.** Bump `wrangler.jsonc` `compatibility_date` and configure Vitest + GitHub Actions CI (`typecheck`, `lint`, `build:cf`).
- [ ] **11.** Add recommended feature add-ons (specify which of Add-Ons #2–#5 you want).
