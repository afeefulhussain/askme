# AXON — Together We Transmit (`https://askme.pk`)

Official full-stack institutional portal for **AXON**, an independent student technology, creative engineering, and leadership organization originating at the **Innovation & Manufacturing Auxiliary Center (IMAC), University of Engineering & Technology (UET) Lahore**.

---

## Architecture & Tech Stack

- **Runtime & Deployment**: **Cloudflare Workers** via **`@opennextjs/cloudflare` (`1.20.19+`)**, `wrangler.jsonc` (`nodejs_compat`, `global_fetch_strictly_public`), and `open-next.config.ts`.
- **Framework**: **Next.js `15.5.29`** (App Router, async Server Components/Route params) + **React `19`** + **TypeScript** + **Zod Validation**.
- **Minimalist Dual-Theme UI (`next-themes`)**:
  - **Light Mode**: Crisp white/off-white editorial surface (`#FFFFFF` / `#FAFAFA`), dark charcoal ink (`#0A0D14`), `1px` hairline borders (`#E2E8F0`), and restrained cyan accents (`#0284C7`).
  - **Dark Mode**: Terminal Void surface (`#0A0D14` / `#0D121D`), crisp light typography (`#F8FAFC`), `1px` borders (`#1E2738`), and controlled AXON Cyan (`#00F0FF`) & Circuit Green (`#10B981`).
  - Toggleable from the top navigation bar, dashboard header, and individual member portfolios (`/portfolio/[slug]`).
- **Database, Storage & Rate Limiting (Zero Ephemeral Files)**:
  - **PostgreSQL (Supabase)** with connection-pooled HTTP requests, B-tree/functional indexes, explicit `DB_PROJECTIONS`, and Row-Level Security (`supabase/schema.sql`).
  - Tables: `wings`, `users`, `wing_assignments`, `member_profiles`, `applications`, `events`, `event_rsvps`, `projects`, `blogs`, `certificates`, `endorsements`, `tasks`, `finance_records`, `audit_logs`, `inquiries`, `otp_challenges`, `rate_limits`, and `background_jobs`.
  - **Object Storage**: **Supabase Storage** (`avatars`, `onboarding-avatars`, `project-covers`, `event-posters`, `resumes` buckets created by `supabase/schema.sql`) or optional **Cloudflare R2** (`AXON_MEDIA` binding streamed via `GET /api/media/[...path]`) for member avatars, onboarding photos, event posters, project covers, and recruiter resume PDFs.
  - **Sliding-Window Rate Limiting**: PostgreSQL-backed (`rate_limits`) across login, OTP dispatch/verify, onboarding, event RSVPs, file uploads, and contact inquiries.
- **Transactional Emails via HTTP (`axon@askme.pk`)**:
  - Direct **Resend HTTP REST API** (`src/lib/email.ts`, zero Node TCP sockets) offloaded via Cloudflare Workers `ctx.waitUntil()` (`src/lib/cloudflare.ts`) on:
    1. New membership application confirmation (`POST /api/applications`)
    2. Super Admin member approval, Member ID assignment & login instructions (`PATCH /api/applications`)
    3. Event RSVP pass confirmation (`POST /api/events/rsvp`)
    4. Contact inquiry routing directly to `axon@askme.pk` (`POST /api/contact`)
    5. Email 6-digit OTP verification & newly published event notices.
- **Authentication & Governance**:
  - Salted `crypto.scrypt` password login + 6-digit Email OTP login, signed into `HttpOnly` HMAC-SHA256 cookies (`AXON_SESSION_SECRET`).
  - Auto-seeded **29 AXON Council & Wing Leadership** accounts (`@askme.pk`) via `ensureDatabaseSeeded()`.
  - **Strict Password Governance**: Only **`SUPER_ADMIN` (`afeef@askme.pk`)** can set or reset any user's password via `/admin` (`PATCH /api/admin/users/password` & `/api/auth/password`); regular members and wing officers can edit all their profile details anytime from `/dashboard`.

---

## Setup & Local Development

1. Install dependencies & configure `.env.local`:

```bash
cp .env.example .env.local
npm install
```

2. Apply PostgreSQL schema & Storage buckets in your **Supabase SQL Editor**:
   - Paste and execute [`supabase/schema.sql`](./supabase/schema.sql).
   - Verify tables & run `npm run db:seed` (initial seed also triggers automatically on the first request via `ensureDatabaseSeeded()`).

3. Run locally:

```bash
npm run dev
npm run typecheck
npm run lint
npm run build
```

---

## Cloudflare Workers Production Deployment (`askme.pk`)

1. Ensure Cloudflare DNS records for `askme.pk` are configured:
   - Point apex domain `askme.pk` (and `www.askme.pk` redirect rule) to your Cloudflare Workers route / Custom Domain.
   - Add Resend SPF (`TXT`), DKIM (`TXT`), and DMARC DNS records for `askme.pk` so emails from `axon@askme.pk` deliver without spam filtering.

2. Upload runtime secrets to Cloudflare Workers via Wrangler:

```bash
npx wrangler secret put NEXT_PUBLIC_SUPABASE_URL
npx wrangler secret put NEXT_PUBLIC_SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put AXON_SESSION_SECRET
npx wrangler secret put RESEND_API_KEY
```

3. Build & deploy with `@opennextjs/cloudflare`:

```bash
npm run build:cf
npm run deploy
```

4. Optional R2 Media Bucket:
   - If you prefer Cloudflare R2 over Supabase Storage for uploaded images/PDFs, create `npx wrangler r2 bucket create axon-media`, uncomment `"r2_buckets"` in `wrangler.jsonc`, and set `AXON_MEDIA_PUBLIC_URL=https://askme.pk/api/media`.
