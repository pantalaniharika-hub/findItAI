# FindIt AI — The Lost & Found Detective

**Tagline:** *Lost Items. Found Connections.*

A real, production-oriented Next.js 14+ (App Router, TypeScript) & Supabase application that connects lost-item reports with found-item reports using **Google Gemini multimodal AI**, **Supabase pgvector**, **Row Level Security**, **Supabase Realtime**, and **Resend** email notifications.

---

## Architecture

```mermaid
flowchart LR
  U[Next.js 14 App Router UI<br/>Light & Dark Mode] -->|Auth PKCE / Google OAuth| SA[Supabase Auth]
  U -->|Validated Image Upload| ST[Supabase Storage<br/>item-images]
  U -->|API Routes /api/*| API[Next.js Server Route Handlers]
  API -->|6 Modular Agents| AG[lib/agents/*<br/>Zod-validated JSON]
  AG -->|GEMINI_MODEL & GEMINI_EMBEDDING_MODEL| GM[Google Gemini API]
  AG -->|pgvector HNSW Search & RLS| PG[(Supabase PostgreSQL + pgvector)]
  AG -->|Email Alerts| RS[Resend API]
  PG -->|Realtime Subscriptions| U
```

---

## Six-Agent Pipeline (`/lib/agents`)

Every report runs through real, typed, Zod-validated agent modules with persisted `agent_runs` logs streamed live via Supabase Realtime:

1. **Vision Agent (`visionAgent.ts`)** — Inspects uploaded images via Gemini Multimodal and extracts `object_type`, `colours`, `material`, `brand_or_logo`, `shape`, `visible_text`, `condition`, `unique_marks`, and `confidence` without inventing unseen details.
2. **Item Analysis Agent (`itemAnalysisAgent.ts`)** — Merges visual JSON and user text into a canonical description, normalized category, keywords, and generates a 768-dimensional embedding via `GEMINI_EMBEDDING_MODEL` stored in `pgvector`.
3. **Matching Agent (`matchingAgent.ts`)** — Queries `match_items_by_embedding` (HNSW cosine index), filters chronology, computes weighted scores from `lib/matching/weights.ts`, runs direct dual-image Gemini visual comparisons on top candidates, and records plain-English explanations & mismatches.
4. **Verification Agent (`verificationAgent.ts`)** — Reads ONLY the owner's `item_private_details` server-side to generate 3–5 non-leaking questions (expected answers stay server-side). Evaluates claimant answers semantically, enforces a **3-attempt limit**, and locks failed claims.
5. **Notification Agent (`notificationAgent.ts`)** — Composes privacy-safe alerts and delivers them via Supabase Realtime `notifications` + Resend email (`RESEND_API_KEY`).
6. **Recovery Coordinator Agent (`recoveryAgent.ts`)** — Proposes pickup location & time slots after verification passes, unlocks contact details & in-app chat only inside `/handovers/[matchId]`, and marks items `returned` after dual-side confirmation.

---

## Environment Variables

Copy `.env.example` to `.env.local` and supply all credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_MODEL=gemini-2.0-flash
GEMINI_EMBEDDING_MODEL=text-embedding-004


APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

---

## Local Setup & Database Migrations

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Run Supabase migrations** in your Supabase SQL Editor (in order):
   - `supabase/migrations/202612091001_pgvector_schema.sql`
   - `supabase/migrations/202612091002_rls_realtime_storage.sql`
3. **Configure Google OAuth (optional):**
   - Add `https://<project-ref>.supabase.co/auth/v1/callback` in Google Cloud Console Authorized Redirect URIs.
   - Add `http://localhost:3000/auth/callback` and your production `/auth/callback` in Supabase Auth Redirect URLs.
4. **Optional real-pipeline seed script:**
   ```bash
   npm run seed
   ```
5. **Run locally:**
   ```bash
   npm run dev
   ```

---

## Verification & Deployment

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Deploy to **Vercel** by importing the repository, setting all variables from `.env.example` in Vercel Project Settings, and updating `APP_URL` / `NEXT_PUBLIC_APP_URL` plus Supabase Redirect URLs to your Vercel domain.
