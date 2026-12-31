# Architecture

```mermaid
flowchart TD
  U[User: chat web app] --> G[Guard: validate, rate limit, redact personal data]
  G --> R{Cached or small talk?}
  R -- yes --> OUT
  R -- no --> K[Hybrid KB search: BM25 + embeddings]
  K --> A[Agent: Gemini with tools, max 3 model calls]
  A <--> T1[search_kb]
  A <--> T2[find_jobs: MCP read-only + our scoring]
  A <--> T3[get_resume_profile]
  A --> V{Verifier: citations, numbers, dates, links}
  V -- pass --> OUT[Reply with sources]
  V -- fail --> N[Honest 'not in the knowledge base' + log gap]
  N --> OUT
  N --> D[Admin: gap and conflict desk]
  D -- approved answer --> K
  A --> L[(Trace: tokens, cost, latency)]
  L --> B[Budget governor]
  B -- low budget --> K
  L --> DB[Dashboard]
```

## Choices
- **Retrieve first.** KB chunks go in the first model call, so most answers take one call.
- **No vector database.** The KB is small: embeddings are built once into `data/kb.index.json` and searched in memory.
- **Model proposes, code decides.** Ranking scores, citation checks and tool permissions are code.
- **Verify, then deliver.** Show "typing…", then send the checked message.
- **Degrade, don't die.** Full model, then cache, then the best KB passage quoted with no model call.
- **Postgres** stores chats, feedback, traces and gaps.
- **One agent.** No multi-agent setup: it costs more calls and is harder to test.

## Layout
`src/app` pages and routes; `src/components/{chat,dashboard}`; `src/server/{agent,llm,kb,resume,jobs,guard,db}`; `evals/`; `scripts/`.
