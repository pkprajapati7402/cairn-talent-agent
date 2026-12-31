# Alumnx assistant: agent rules

Solo hiring-challenge entry. Deadline 3 Jan 2027 23:59 IST. Working and reliable beats large.

## Source of truth
1. `docs/participant-guide.md` overrides everything. If it conflicts with any other doc, tell me and follow the guide.
2. `docs/01-requirements.md` to `docs/06-deploy-and-video.md`.
3. `kb/` is the only source of facts about Alumnx.

## Stack
Next.js (App Router, latest stable), TypeScript strict, Tailwind v4, HeroUI v3 (open source), `@google/genai`, official MCP TypeScript SDK, Neon Postgres, Zod, Vitest, Playwright. One app, deployed on Vercel.
Check the installed package docs before using any API. Do not write library APIs from memory.

## Hard rules
- Never call, expose or register the `post_job` MCP tool. It creates real submissions.
- Secrets live only in server env vars. Never log or commit them.
- Every model call goes through `src/server/llm/client.ts`, which sets the base URL, counts tokens and cost, and enforces limits.
- The key supports text, function calling and text embeddings only. Never send files or images.
- Organisers can read all requests. Redact personal data before any model call. Test with fictional resumes only.
- Do not add paid or Pro component source to this public repo.
- No fake data in the product. Seed data is labelled "sample".

## Working method
- One phase at a time. At the end run typecheck, lint and tests, report real results, commit, and wait for me.
- Never say something works unless you ran it. Never weaken a test to make it pass.
- Add one line to `DECISIONS.md` for each design choice: what, why, what was rejected.
- Ask before adding a dependency or a service.
