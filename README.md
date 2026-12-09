# FindIt AI — The Lost & Found Detective

**Tagline:** *Lost Items. Found Connections.*

A real, production-oriented Next.js 14+ (App Router, JavaScript) & Supabase application that connects lost-item reports with found-item reports using **Google Gemini multimodal AI**, **Supabase pgvector**, **Row Level Security**, and **Supabase Realtime**.

**Live Demo:** https://findit-detective.vercel.app

---

## Tech Stack

- **Framework & UI:** Next.js 14+ (App Router, JavaScript `.js` / `.jsx`), React 18, Tailwind CSS, Lucide React icons
- **Backend & Database:** Supabase PostgreSQL, `pgvector` (HNSW semantic search), Row Level Security (RLS), Supabase Storage (`item-images`), Supabase Realtime
- **Authentication:** Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`) with Google OAuth & Email/Password
- **AI & Validation:** Google Gemini (`gemini-2.5-flash` & `gemini-embedding-001`), Zod schemas
- **Testing & Deployment:** Vitest, ESLint (`next lint`), Vercel

---

## Architecture

```mermaid
flowchart LR
  U[Next.js 14 App Router UI<br/>JavaScript & Tailwind CSS] -->|Auth PKCE / Google OAuth| SA[Supabase Auth]
  U -->|Validated Image Upload| ST[Supabase Storage<br/>item-images]
  U -->|API Routes /api/*| API[Next.js Server Route Handlers]
  API -->|6 Modular Agents| AG[lib/agents/*.js<br/>Zod-validated JSON]
  AG -->|GEMINI_MODEL & GEMINI_EMBEDDING_MODEL| GM[Google Gemini API]
  AG -->|pgvector HNSW Search & RLS| PG[(Supabase PostgreSQL + pgvector)]
  PG -->|Realtime Subscriptions| U
```

---

## Six-Agent Pipeline (`/lib/agents`)

Every report runs through modular, Zod-validated Node.js agent modules with persisted `agent_runs` logs streamed live via Supabase Realtime:

1. **Vision Agent (`visionAgent.js`)** — Inspects uploaded images via Gemini Multimodal and extracts `object_type`, `colours`, `material`, `brand_or_logo`, `shape`, `visible_text`, `condition`, `unique_marks`, and `confidence` without inventing unseen details.
2. **Item Analysis Agent (`itemAnalysisAgent.js`)** — Merges visual JSON and user text into a canonical description, normalized category, keywords, and generates a 768-dimensional embedding via `GEMINI_EMBEDDING_MODEL` stored in `pgvector`.
3. **Matching Agent (`matchingAgent.js`)** — Queries `match_items_by_embedding` (HNSW cosine index), filters chronology, computes weighted scores from `lib/matching/weights.js`, runs direct dual-image Gemini visual comparisons on top candidates, and records plain-English explanations & mismatches.
4. **Verification Agent (`verificationAgent.js`)** — Reads ONLY the owner's `item_private_details` server-side to generate 3–5 non-leaking questions (expected answers stay server-side). Evaluates claimant answers semantically, enforces a **3-attempt limit**, and locks failed claims.
5. **Notification Agent (`notificationAgent.js`)** — Composes privacy-safe alerts and delivers them in-app via Supabase Realtime (`notifications` table).
6. **Recovery Coordinator Agent (`recoveryAgent.js`)** — Proposes pickup location & time slots after verification passes, unlocks contact details & in-app chat only inside `/handovers/[matchId]`, and marks items `returned` after dual-side confirmation.

---

## Environment Variables

Copy `.env.example` to `.env.local` and supply your credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key

GEMINI_API_KEY=your-google-gemini-api-key
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001

APP_URL=http://localhost:3000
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
3. **Configure Google OAuth:**
   - Add `https://<project-ref>.supabase.co/auth/v1/callback` in Google Cloud Console Authorized Redirect URIs.
   - Add `http://localhost:3000/auth/callback` and `https://findit-detective.vercel.app/auth/callback` in Supabase Auth Redirect URLs.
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
npm run lint
npm test
npm run build
```

Deployed on **Vercel** (`techie4/findit-ai` → https://findit-detective.vercel.app) with environment variables configured in Vercel Project Settings and `APP_URL` set to the live domain.
