# FindIt AI — The Lost & Found Detective

**Tagline:** *Lost Items. Found Connections.*

A real, production-oriented Next.js 14+ (App Router, JavaScript) & Supabase application that connects lost-item reports with found-item reports using **Google Gemini multimodal AI**, **Supabase pgvector**, **Row Level Security**, **Supabase Realtime**, and **one-time QR handovers**.

**Live Demo:** https://findit-detective.vercel.app

---

## Tech Stack

- **Framework & UI:** Next.js 14+ (App Router, JavaScript `.js` / `.jsx`), React 18, Tailwind CSS, Lucide React icons
- **Backend & Database:** Supabase PostgreSQL, `pgvector` (HNSW semantic search), Row Level Security (RLS), Supabase Storage (`item-images`), Supabase Realtime
- **Authentication:** Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`) with Google OAuth & Email/Password
- **AI & Validation:** Google Gemini (`gemini-2.5-flash` & `gemini-embedding-001`) with timeouts & retries, Zod schemas
- **Testing & Deployment:** Vitest, ESLint (`next lint`), Vercel

---

## Architecture

```mermaid
flowchart LR
  U[Next.js 14 App Router UI<br/>Separate Before/After Sign-In Navbars] -->|Auth PKCE / Google OAuth| SA[Supabase Auth]
  U -->|Validated Image Upload| ST[Supabase Storage<br/>item-images]
  U -->|API Routes /api/*| API[Next.js Server Route Handlers]
  API -->|6 Modular Agents + Retries| AG[lib/agents/*.js<br/>Zod-validated JSON]
  AG -->|GEMINI_MODEL & GEMINI_EMBEDDING_MODEL| GM[Google Gemini API]
  AG -->|pgvector HNSW Search & RLS| PG[(Supabase PostgreSQL + pgvector)]
  PG -->|Realtime Subscriptions| U
```

---

## End-to-End Data Flow

1. **Report Ingestion & Smart Watching:** Users submit a Lost report (with isolated `item_private_details`) or Found report (with required photo). The pipeline runs Vision → Item Analysis → `pgvector` + text-only fallback matching against all open reports (`status IN ('open', 'match_found', 'verifying')`). If no match meets threshold, the report stays `open` under **Smart Watching** and automatically matches future incoming reports.
2. **Explainable Matching:** Candidate pairs display High/Medium/Low confidence badges, green/amber attribute comparison cards, factor breakdown bars, plain-English AI explanations, and a *"Why not a higher score?"* discrepancy note.
3. **Private Ownership Verification:** Lost owners answer 3–5 non-leaking questions one at a time. Answers are evaluated semantically server-side, logged in a verification audit trail, and guarded by a **3-attempt limit with a 30-minute temporary lock**.
4. **One-Time QR Handover:** After verification passes, the owner receives a single-use HMAC-SHA256 `FINDIT-QR-...` QR code (`QrCodeBox`). The item holder scans or enters it at meetup to mark both sides confirmed and close the case as `Returned`.

---

## Six-Agent Pipeline (`/lib/agents`)

Every report runs through modular, Zod-validated Node.js agent modules with persisted `agent_runs` logs (input summary, output summary, duration, status) streamed live via Supabase Realtime:

1. **Vision Agent (`visionAgent.js`)** — Inspects uploaded images via Gemini Multimodal (`object_type`, `colours`, `material`, `brand_or_logo`, `shape`, `visible_text`, `condition`, `unique_marks`, `confidence`) or logs a clean text-only skip when no photo is provided.
2. **Item Analysis Agent (`itemAnalysisAgent.js`)** — Merges visual JSON and text into a normalized category, keywords, distinguishing features, canonical description, and 768-dimensional `pgvector` embedding (with deterministic fallback if AI is unavailable).
3. **Matching Agent (`matchingAgent.js`)** — Queries `match_items_by_embedding` (or text-only fallback over active open reports), filters chronology, computes weighted scores from `lib/matching/weights.js`, runs dual-image Gemini comparisons, and persists explanations + mismatches.
4. **Verification Agent (`verificationAgent.js`)** — Reads ONLY the owner's `item_private_details` server-side to generate 3–5 non-leaking questions and judges answers semantically with a 3-attempt temporary lock + audit trail.
5. **Notification Agent (`notificationAgent.js`)** — Sends privacy-safe Supabase Realtime alerts to waiting owners and finders without exposing private clues.
6. **Recovery Coordinator Agent (`recoveryAgent.js`)** — Proposes safe pickup locations and time slots, enables post-verification contact sharing & chat, and completes return via one-time QR verification.

---

## Privacy & Security Design

- **Row Level Security (RLS)** enabled on all 8 tables (`profiles`, `items`, `item_private_details`, `matches`, `verifications`, `handovers`, `notifications`, `agent_runs`) and `storage.objects`.
- **Zero Private Detail Leakage:** `item_private_details` and `expected_answers` are readable only by `owner_id` / server-side `service_role`, never returned in `/api/matches`, finder views, or `AgentActivityTimeline`.
- **Anti-Brute-Force Lock & One-Time QR:** Verification enforces 3 attempts with a 30-minute cooldown lock + audit log; handover QR tokens use constant-time HMAC-SHA256 validation (`lib/qr.js`) and reject replay once redeemed.

---

## Key Screens

- `/` — Public landing hero, 3-step workflow, and 6-agent architecture overview (with separate before/after sign-in navbars).
- `/dashboard` — Authenticated user profile, stats, and reports list.
- `/report/lost` & `/report/found` — Multi-step guided reporting with drag-and-drop Supabase Storage upload.
- `/items/[id]` — Item overview, Smart Watching status, and live **Agent Activity** timeline.
- `/matches` — Explainable match cards with High/Medium/Low confidence, green/amber attribute comparison, and *"Why not a higher score?"* notes.
- `/verify/[matchId]` — One-question-at-a-time verification wizard with privacy shield, 3-attempt temporary lock, and audit log.
- `/handovers/[matchId]` — One-time QR handover code display/scanner, schedule coordinator, and Realtime chat.
- `/admin` — Staff analytics (return rate, average recovery time, top categories, top locations) and manual overrides.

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

Live production deployment: https://findit-detective.vercel.app
