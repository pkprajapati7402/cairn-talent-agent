# Cairn — Alumnx AI Labs FDE Assistant

A grounded WhatsApp-style conversational assistant for **Alumnx AI Labs** that answers questions strictly from the Alumnx Knowledge Base, parses and redacts PDF/DOCX resumes in memory, discovers and queries the Alumnx Jobs MCP server with custom skill/role ranking, and tracks feedback, separated sentiment, and token/cost telemetry on a password-protected admin dashboard.

- **Live Deployed URL:** *Pending Vercel deployment* (production Next.js build verified locally; deploy steps below)
- **Video Walkthrough Script:** [docs/video-script.md](docs/video-script.md)
- **Security Matrix:** [docs/05-security-audit.md](docs/05-security-audit.md)
- **Architecture Decisions:** [DECISIONS.md](DECISIONS.md)

---

## Architecture

```mermaid
flowchart TD
  U["User: WhatsApp-style Web App (Desktop 1440px / Mobile 360px)"] --> G["Guard: Signed httpOnly Session, Rate Limit, PII Redact, Same-Origin"]
  G --> R{"Small talk or Cache hit?"}
  R -- "yes (0 calls)" --> OUT["Reply + Status Ticks + Message Info"]
  R -- "no" --> K["Hybrid KB Search: BM25 + gemini-embedding-001"]
  K --> BG{"Budget Governor (<20% or 0/429)?"}
  BG -- "limited mode" --> FB["Quote Best KB Passage (0 calls)"] --> OUT
  BG -- "normal / conserve" --> A["Single Agent Loop (Gemini via relay, max 3 calls)"]
  A <--> T1["search_kb"]
  A <--> T2["get_resume_profile (redacted skills)"]
  A <--> T3["find_jobs (MCP allowlist: search_* only, post_job blocked)"]
  T3 --> SC["Pure Scoring Function (0-100) + What-If Browser Sim"]
  A --> V{"Deterministic Verifier: citations, URLs, rupee figures"}
  V -- "pass" --> OUT
  V -- "fail / abstain" --> GAP["Honest Refusal + Log KB Gap"] --> OUT
  GAP --> DESK["Admin Gap & Conflict Desk + KB Audit"]
  DESK -- "admin addendum + golden rerun" --> K
  OUT --> FBK["Human Feedback (Happy/Neutral/Not happy, Thumbs, 1-5 Stars)"]
  OUT --> SENT["1 Batched AI Sentiment Call / Finished Chat"]
  FBK --> DB["Neon Postgres (separate columns, never overwritten)"]
  SENT --> DB
  A --> DB
  DB --> DASH["Password-Protected /admin Dashboard"]
```

---

## Key Technical Decisions

1. **Single-agent loop (max 3 calls) + retrieve-first**: Injects top KB passages on call 1 so most questions take a single Gemini call, protecting the US\$0.55/month relay budget.
2. **Code-enforced deterministic verifier**: Checks KB citations, KB/portal URL allowlist, and rupee amounts in TypeScript instead of spending a second LLM-as-judge call on every reply.
3. **No external vector DB**: Section-chunked [kb/alumnx-overview.md](kb/alumnx-overview.md) into `data/kb.index.json` (25 chunks) with BM25 + optional `gemini-embedding-001` cosine blend and automatic BM25 fallback.
4. **In-memory resume parsing + mandatory PII redaction**: Uses `unpdf` for PDFs (<= 15 pages) and a custom `node:zlib` ZIP/XML reader for DOCX (<= 16 MB unzipped zip-bomb limit). Names, emails, phones, addresses, and personal links are stripped before any model or MCP call.
5. **Runtime MCP schema discovery with strict `post_job` block**: Connects via `@modelcontextprotocol/sdk`, inspects `listTools()`, strips non-allowlisted tools, and throws `ForbiddenMcpToolError` before connecting if `post_job` is requested.
6. **Pure browser What-If simulation**: `scoreJobForProfile` / `rankJobsForProfile` run with zero side effects in both Node and the browser.
7. **Separated sentiment columns**: `user_sentiment` (Human Provided) and `ai_sentiment` (AI Evaluated) live in separate Postgres columns and never overwrite each other.
8. **Three-tier Budget Governor**: Polls `/v1/usage` (cached), switches to cache-first + skips AI sentiment below 20%, and degrades to direct KB quotes at `$0` or on `429`.

---

## Local Setup & Commands

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:** Copy `.env.example` to `.env.local` and fill in your credentials:
   - `GEMINI_FDE_TALENT_HUNT_KEY`
   - `ALUMNX_MCP_URL`
   - `DATABASE_URL` (Neon Postgres)
   - `SESSION_SECRET` (32+ chars) and `ADMIN_PASSWORD`
3. **Optional — build KB embeddings once & apply DB schema** (when keys are set):
   ```bash
   npx tsx scripts/build-kb-index.ts   # or run via Vercel build/local script
   ```
4. **Run locally:**
   ```bash
   npm run dev
   ```
5. **Verify everything:**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run secret-scan
   npm run audit:deps
   npm run build
   npm run test:e2e
   ```
   To run the Playwright smoke test against a deployed URL:
   ```bash
   BASE_URL=https://your-app.vercel.app npm run test:e2e
   ```

---

## Measured Results

All checks below were executed against the repository codebase:

| Check | Measured Output |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | Pass (0 errors) |
| `npm run lint` (`eslint .`) | Pass (0 errors, 0 warnings) |
| `npm test` (`vitest run`) | **6 test files passed, 43 tests passed** (mocked LLM/MCP/DB at \$0 cost) |
| `evals/kb.json` (30 cases) | **20/20** answerable retrieval + keyword match; **5/5** unanswerable abstention; **5/5** adversarial guard block |
| `auditKbTexts` (`scripts/kb-audit.ts`) | **47** date/fee/duration facts extracted; **2** conflicts surfaced explicitly (`6 weeks` vs `5 weeks` quote; Guide vs KB dates) |
| `npm run secret-scan` | **0 secrets** across tracked files |
| `npm run audit:deps` (`npm audit --audit-level=high`) | **0 vulnerabilities** |
| `npm run build` (`next build`) | Pass (0 warnings, 22 routes compiled) |
| `npm run test:e2e` (Playwright smoke) | **3 passed** against local `next start` production server (`1440×900` desktop, `360×800` mobile, `/admin` dashboard); live Vercel URL run pending deployment |

---

## Known Limits

1. **External credentials pending:** `.env.local` still has placeholders for `GEMINI_FDE_TALENT_HUNT_KEY`, `ALUMNX_MCP_URL`, and `DATABASE_URL`. Live Gemini responses, `gemini-embedding-001` vectors in `data/kb.index.json`, live Neon Postgres persistence, live Alumnx Jobs MCP results, and live Vercel deployment require filling those values.
2. **Text-based PDFs & DOCX only:** Per relay policy (text/function calling/embeddings only), scanned image-only PDFs are rejected with an actionable message; OCR (`tesseract.js`) was intentionally deferred as stretch scope.
3. **In-memory local fallback:** When `DATABASE_URL` is a placeholder locally, conversations/traces/profiles run in an in-memory store for dev/testing; production requires Neon Postgres (`src/server/db/schema.sql`).

---

## Requirement-by-Requirement Status

| Requirement | Status | Evidence / Notes |
|---|---|---|
| WhatsApp-style chat web app (desktop + mobile, ticks, tails, search, Message Info) | **Pass** | `src/components/chat/*`; verified via build & Playwright E2E |
| Grounded KB answers + honest "not in KB" refusal | **Pass** | Hybrid search + `verifier.ts` + 30-case `evals/kb.json` |
| LLM relay client (`baseUrl`, 30 rpm limiter, 429/502 backoff, token/cost logging) | **Partial** | Unit-tested (`phase1.test.ts`, `phase6.test.ts`); live `/v1/usage` & Gemini call await `GEMINI_FDE_TALENT_HUNT_KEY` |
| Saved conversation history across sessions (Postgres + signed cookie) | **Partial** | Schema + SQL queries + session isolation tested; live Neon connection awaits `DATABASE_URL` |
| PDF & DOCX resume upload, in-memory parse, PII redaction, editable profile | **Pass** | `parse.ts`, `profile.ts`, `ResumeProfileModal.tsx`, `phase3.test.ts` |
| Alumnx Jobs MCP (`search_jobs_by_keyword`, `search_jobs_by_resume`), custom ranking, `post_job` blocked | **Partial** | Runtime schema discovery, pure scoring, Job Cards, and `post_job` rejection tested; live MCP calls await `ALUMNX_MCP_URL` |
| Feedback (`Happy`/`Neutral`/`Not happy`, thumbs, rating) + 1 batched AI sentiment call (never overwritten) | **Pass** | `sentiment.ts`, `chatRepo.ts`, `phase4.test.ts` |
| Admin dashboard (question types, separated sentiment, stage/query/conv tokens & cost, behaviour) | **Pass** | `/admin`, `AdminDashboard.tsx`, `analyticsRepo.ts`, `phase4.test.ts` |
| Edge features (Gap & Conflict Desk + audit, What-If ranking, Skill-Gap to Programme + funnel, Budget Governor) | **Pass** | Implemented in order, verified in `phase5.test.ts` |
| Security hardening (`docs/05-security.md`, CSP, CI, failure simulations) | **Pass** | Documented in `docs/05-security-audit.md`, verified in `phase6.test.ts` |
| Live Vercel deployment + 2–3 min recorded video | **Partial** | Video script in `docs/video-script.md`; live Vercel deploy & video recording pending user credentials/recording |
