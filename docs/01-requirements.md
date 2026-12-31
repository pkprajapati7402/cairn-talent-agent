# Requirements

The participant guide wins. Items marked VERIFY come from other participants' public READMEs, not from an official page.

## Official (alumnx.com/fde-talent-hunt)
- One AI agent, individual entry.
- Architecture submission (agent, tools, process flow) by 2 Jan.
- Final: GitHub repo, deployed app, 2 to 3 minute video, by 3 Jan 23:59:59 IST.
- Top 10 get an interview call.

## Official (alumnx-ai-labs/fde-talent-hunt-key-instructions)
- Gemini SDK with base URL `https://fde-talent-hunt-geminikeys.onrender.com`.
- Start with `gemini-3.5-flash-lite`. Embeddings: `gemini-embedding-001`.
- US$0.55 a month, 30 requests a minute, replies up to 4096 tokens including thinking, requests up to 200 KB.
- `GET /v1/usage` with `Authorization: Bearer <key>` returns remaining budget.

## VERIFY against the guide
1. WhatsApp-style chat as a web app (not the real WhatsApp API).
2. Answers grounded only in the Alumnx knowledge base; say so when it has no answer.
3. PDF and Word resume upload and analysis.
4. Jobs from the Alumnx Jobs MCP (`search_jobs_by_keyword`, `search_jobs_by_resume`), ranked with our own logic, with portal links.
5. Dashboard: question types, sentiment with "Human Provided" and "AI Evaluated" shown separately, feedback, tokens and cost per question, conversation and stage, user behaviour.
6. MCP guide part 5: our own agent connects to Alumnx Jobs.
