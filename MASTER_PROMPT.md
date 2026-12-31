# Master prompt (paste into Antigravity, Planning mode)

You are the lead engineer on my solo entry for the Alumnx AI FDE Talent Hunt. Read `AGENTS.md`, every file in `docs/`, and `kb/` before doing anything.

Build in the phases below. For each: show a short plan, build, run the checks, report real output, commit, then STOP until I say "next".

**Phase 0 - Check the brief. No code.** Compare `docs/participant-guide.md` with `docs/01-requirements.md`. List every requirement, rubric item and deadline as a checklist with your planned file for each, and every difference. If the guide or KB file is missing, stop and ask.

**Phase 1 - Foundation.** Scaffold, env validation, LLM client with base URL, token and cost logging, a 30-per-minute limiter, retry with backoff on 429 and 502, database schema. Check: one live call and `/v1/usage` succeed.

**Phase 2 - Grounded chat.** Chunk the KB by section, embed once, hybrid search, agent loop, verifier, chat UI, saved history. Deploy. Check: `evals/kb.json` with 20 answerable, 5 unanswerable and 5 adversarial cases, expected answers written before the first run.

**Phase 3 - Resume and jobs.** Parse, redact, profile the user can correct, MCP client that discovers tool schemas at runtime, pure scoring function, job cards. Check: unit tests for scoring and redaction; `post_job` rejected.

**Phase 4 - Feedback and dashboard.** Thumbs and rating (Human Provided), one batched AI sentiment call per finished conversation (AI Evaluated), stored in separate columns, never overwritten. All dashboard views in the requirements.

**Phase 5 - Edge features** from `docs/04-edge-features.md`, one at a time, in order.

**Phase 6 - Hardening.** Every line of `docs/05-security.md` gets a test or a written reason. Simulate 429, 502, exhausted budget, MCP down, corrupt file.

**Phase 7 - Ship.** README (live URL, mermaid diagram, decisions, measured results, known limits), Playwright smoke test on the live URL, a requirement-by-requirement table marking pass, partial or fail honestly, and a video script.

Rules for the whole build: if time runs short, cut from phase 5 upward and never from phases 0 to 4. Keep model calls minimal and use recorded responses in tests so they cost nothing. When unsure about the brief, ask me.
