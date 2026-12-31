# What sets this apart (only after requirements pass)

Table stakes among public entries: WhatsApp-style UI, RAG with citations, MCP ranking, cost dashboard, PII removal, evals. Build these well, then add, in this order:

## 1. Gap and conflict desk
- Unanswered and thumbs-down questions are grouped. Admin writes and approves an answer; it becomes a chunk marked "admin addendum, <date>"; golden tests rerun and the result is shown.
- `scripts/kb-audit.ts` lists dates, fees and durations per topic and flags conflicting values, within the KB and against the guide. Show conflicts to the admin. Never silently pick one.

## 2. What-if job ranking
Scoring is a pure function. "What if I learn X?" chips re-rank the fetched jobs in the browser, instantly, with no model call. Label it a simulation; never add X to the resume profile.

## 3. Skill gap to Alumnx programme
For a missing skill, show the programme only if a KB section actually mentions that skill, with the quote. No match, no suggestion. Dashboard funnel: resume, jobs shown, gap viewed, programme viewed.

## 4. Budget governor
Poll `/v1/usage` (cached). Show remaining budget to admin. Below 20%: answer cache first, skip AI sentiment. At 0 or on 429: quote the best KB passage and say the assistant is in limited mode.

## Stretch, only if everything above is deployed by 3 Jan noon
- Scanned resumes: OCR locally (tesseract.js), since the key takes text only.
- WhatsApp Cloud API adapter over the same agent core, off by default. It never replaces the web app.
