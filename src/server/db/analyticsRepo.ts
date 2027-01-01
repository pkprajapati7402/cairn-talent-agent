import { getEnvReadiness } from "@/server/env";
import { redactPersonalData } from "@/server/guard/redact";
import {
  getBudgetGovernorStatus,
  type BudgetGovernorStatus,
} from "@/server/llm/budgetGovernor";
import { getLlmClient, type RelayUsageResponse } from "@/server/llm/client";
import { getMemoryStore, type SentimentLabel } from "./chatRepo";
import { getSql, isDatabaseConfigured } from "./index";

export interface SentimentCounts {
  happy: number;
  neutral: number;
  not_happy: number;
  total: number;
}

export interface DashboardGuardrails {
  verifierPassCount: number;
  verifierFailCount: number;
  verifierPassRatePct: number | null;
  cacheHits: number;
  zeroLlmReplies: number;
  llmReplies: number;
  avgLatencyMs: number | null;
}

export interface DashboardReadiness {
  llmMode: "google_ai_studio" | "alumnx_relay" | "unconfigured";
  model: string;
  mcpConfigured: boolean;
  dbMode: "postgres" | "memory";
}

export interface AdminRedactedConversationDetail {
  id: string;
  title: string;
  questionCategory: string;
  userSentiment: SentimentLabel | null;
  aiSentiment: SentimentLabel | null;
  aiConfidence: number | null;
  aiReason: string | null;
  updatedAt: string;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    routeTaken: string | null;
    verifierStatus: string | null;
    verifierNotes: string | null;
    sourcesCount: number;
    jobsCount: number;
    feedbackThumb: string | null;
    feedbackRating: number | null;
    feedbackValue: string | null;
    latencyMs: number | null;
    totalTokens: number;
    createdAt: string;
  }>;
}

export interface DashboardAnalytics {
  generatedAt: string;
  storageMode: "postgres" | "memory";
  readiness: DashboardReadiness;
  guardrails: DashboardGuardrails;
  summary: {
    totalConversations: number;
    totalMessages: number;
    totalModelCalls: number;
    totalTokens: number;
    totalEstimatedCostUsd: number;
    humanFeedbackRatePct: number;
    openKbGaps: number;
  };
  relayUsage: RelayUsageResponse | null;
  budgetGovernor: BudgetGovernorStatus;
  funnel: {
    resumeLoaded: number;
    jobsShown: number;
    gapViewed: number;
    programmeViewed: number;
  };
  questionTypes: Array<{
    category: string;
    conversations: number;
    sharePct: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  sentiment: {
    humanProvided: SentimentCounts & {
      thumbsUp: number;
      thumbsDown: number;
      ratedCount: number;
      avgRating: number | null;
    };
    aiEvaluated: SentimentCounts & {
      avgConfidence: number | null;
    };
    comparison: {
      bothCount: number;
      agreeCount: number;
      agreementPct: number | null;
      humanOnlyCount: number;
      aiOnlyCount: number;
      neitherCount: number;
    };
  };
  tokensByStage: Array<{
    stage: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    avgLatencyMs: number;
  }>;
  recentQueries: Array<{
    id: string;
    conversationId: string | null;
    stage: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    latencyMs: number;
    status: string;
    createdAt: string;
  }>;
  conversations: Array<{
    id: string;
    title: string;
    questionCategory: string;
    messageCount: number;
    userSentiment: SentimentLabel | null;
    aiSentiment: SentimentLabel | null;
    aiConfidence: number | null;
    aiReason: string | null;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    updatedAt: string;
  }>;
  behaviour: {
    events: Array<{ eventType: string; count: number }>;
    routes: Array<{ route: string; count: number }>;
    avgMessagesPerConversation: number;
  };
}

function emptySentimentCounts(): SentimentCounts {
  return { happy: 0, neutral: 0, not_happy: 0, total: 0 };
}

function bumpSentiment(counts: SentimentCounts, s: SentimentLabel | null | undefined): void {
  if (s === "happy" || s === "neutral" || s === "not_happy") {
    counts[s]++;
    counts.total++;
  }
}

function detectReadiness(storageMode: "postgres" | "memory"): DashboardReadiness {
  const env = getEnvReadiness();
  const rawBase = (process.env.GEMINI_BASE_URL ?? "").toLowerCase();
  const llmMode: DashboardReadiness["llmMode"] = !env.llmConfigured
    ? "unconfigured"
    : rawBase.includes("generativelanguage.googleapis.com")
      ? "google_ai_studio"
      : "alumnx_relay";
  return {
    llmMode,
    model: (process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite").trim(),
    mcpConfigured: env.mcpConfigured,
    dbMode: storageMode,
  };
}

function summarizeReplyMetrics(params: {
  verifierPassCount: number;
  verifierFailCount: number;
  routes: Array<{ route: string; count: number }>;
  latencies: number[];
}): DashboardGuardrails {
  let cacheHits = 0;
  let zeroLlmReplies = 0;
  let llmReplies = 0;

  for (const r of params.routes) {
    if (r.route === "cache") {
      cacheHits += r.count;
      zeroLlmReplies += r.count;
    } else if (
      r.route === "kb_fallback" ||
      r.route === "resume_prompt" ||
      r.route === "resume_advisor" ||
      r.route === "rejection"
    ) {
      zeroLlmReplies += r.count;
    } else {
      llmReplies += r.count;
    }
  }

  const verifiedTotal = params.verifierPassCount + params.verifierFailCount;
  const verifierPassRatePct =
    verifiedTotal > 0
      ? Math.round((params.verifierPassCount / verifiedTotal) * 100)
      : null;

  const avgLatencyMs =
    params.latencies.length > 0
      ? Math.round(
          params.latencies.reduce((sum, ms) => sum + ms, 0) / params.latencies.length,
        )
      : null;

  return {
    verifierPassCount: params.verifierPassCount,
    verifierFailCount: params.verifierFailCount,
    verifierPassRatePct,
    cacheHits,
    zeroLlmReplies,
    llmReplies,
    avgLatencyMs,
  };
}

async function safeGetRelayUsage(): Promise<RelayUsageResponse | null> {
  if (!getEnvReadiness().llmConfigured) return null;
  try {
    return await getLlmClient().getRelayUsage();
  } catch {
    return null;
  }
}

export async function getDashboardAnalytics(): Promise<DashboardAnalytics> {
  const [relayUsage, budgetGovernor] = await Promise.all([
    safeGetRelayUsage(),
    getBudgetGovernorStatus(),
  ]);

  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const convs = Array.from(store.conversations.values());
    const allMsgs = Array.from(store.messages.values()).flat();
    const traces = store.traces;

    const totalTokens = traces.reduce((s, t) => s + t.totalTokens, 0);
    const totalCost = traces.reduce((s, t) => s + t.estimatedCostUsd, 0);

    const humanProvided = {
      ...emptySentimentCounts(),
      thumbsUp: 0,
      thumbsDown: 0,
      ratedCount: 0,
      avgRating: null as number | null,
    };
    const aiEvaluated = {
      ...emptySentimentCounts(),
      avgConfidence: null as number | null,
    };

    let ratingSum = 0;
    for (const m of allMsgs) {
      if (m.feedbackThumb === "up") humanProvided.thumbsUp++;
      if (m.feedbackThumb === "down") humanProvided.thumbsDown++;
      if (typeof m.feedbackRating === "number") {
        humanProvided.ratedCount++;
        ratingSum += m.feedbackRating;
      }
    }
    if (humanProvided.ratedCount > 0) {
      humanProvided.avgRating = Number((ratingSum / humanProvided.ratedCount).toFixed(2));
    }

    let confSum = 0;
    let confCount = 0;
    let bothCount = 0;
    let agreeCount = 0;
    let humanOnlyCount = 0;
    let aiOnlyCount = 0;
    let neitherCount = 0;

    const categoryMap = new Map<
      string,
      { conversations: number; totalTokens: number; estimatedCostUsd: number }
    >();

    const convRows = convs
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => {
        bumpSentiment(humanProvided, c.userSentiment);
        bumpSentiment(aiEvaluated, c.aiSentiment);
        if (typeof c.aiSentimentConfidence === "number") {
          confSum += c.aiSentimentConfidence;
          confCount++;
        }
        if (c.userSentiment && c.aiSentiment) {
          bothCount++;
          if (c.userSentiment === c.aiSentiment) agreeCount++;
        } else if (c.userSentiment) {
          humanOnlyCount++;
        } else if (c.aiSentiment) {
          aiOnlyCount++;
        } else {
          neitherCount++;
        }

        const convTraces = traces.filter((t) => t.conversationId === c.id);
        const cInTokens = convTraces.reduce((s, t) => s + t.inputTokens, 0);
        const cOutTokens = convTraces.reduce((s, t) => s + t.outputTokens, 0);
        const cTokens = convTraces.reduce((s, t) => s + t.totalTokens, 0);
        const cCost = convTraces.reduce((s, t) => s + t.estimatedCostUsd, 0);
        const cat = c.questionCategory ?? "other";
        const prevCat = categoryMap.get(cat) ?? {
          conversations: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
        };
        categoryMap.set(cat, {
          conversations: prevCat.conversations + 1,
          totalTokens: prevCat.totalTokens + cTokens,
          estimatedCostUsd: Number((prevCat.estimatedCostUsd + cCost).toFixed(8)),
        });

        return {
          id: c.id,
          title: redactPersonalData(c.title).text,
          questionCategory: cat,
          messageCount: (store.messages.get(c.id) ?? []).length,
          userSentiment: c.userSentiment ?? null,
          aiSentiment: c.aiSentiment ?? null,
          aiConfidence: c.aiSentimentConfidence ?? null,
          aiReason: c.aiSentimentReason
            ? redactPersonalData(c.aiSentimentReason).text
            : null,
          inputTokens: cInTokens,
          outputTokens: cOutTokens,
          totalTokens: cTokens,
          estimatedCostUsd: Number(cCost.toFixed(6)),
          updatedAt: c.updatedAt,
        };
      });

    if (confCount > 0) {
      aiEvaluated.avgConfidence = Number((confSum / confCount).toFixed(2));
    }

    const stageMap = new Map<
      string,
      {
        calls: number;
        inputTokens: number;
        outputTokens: number;
        thoughtsTokens: number;
        totalTokens: number;
        estimatedCostUsd: number;
        latencySum: number;
      }
    >();
    for (const t of traces) {
      const prev = stageMap.get(t.stage) ?? {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thoughtsTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        latencySum: 0,
      };
      stageMap.set(t.stage, {
        calls: prev.calls + 1,
        inputTokens: prev.inputTokens + t.inputTokens,
        outputTokens: prev.outputTokens + t.outputTokens,
        thoughtsTokens: prev.thoughtsTokens + t.thoughtsTokens,
        totalTokens: prev.totalTokens + t.totalTokens,
        estimatedCostUsd: Number((prev.estimatedCostUsd + t.estimatedCostUsd).toFixed(8)),
        latencySum: prev.latencySum + t.latencyMs,
      });
    }

    const routeMap = new Map<string, number>();
    let verifierPassCount = 0;
    let verifierFailCount = 0;
    for (const m of allMsgs) {
      if (m.role === "assistant" && m.routeTaken) {
        routeMap.set(m.routeTaken, (routeMap.get(m.routeTaken) ?? 0) + 1);
      }
      if (m.role === "assistant" && m.verifierStatus === "pass") verifierPassCount++;
      if (m.role === "assistant" && m.verifierStatus === "fail") verifierFailCount++;
    }

    const routeList = Array.from(routeMap.entries())
      .map(([route, count]) => ({ route, count }))
      .sort((a, b) => b.count - a.count);

    const eventMap = new Map<string, number>();
    for (const ev of store.events) {
      eventMap.set(ev.eventType, (eventMap.get(ev.eventType) ?? 0) + 1);
    }

    return {
      generatedAt: new Date().toISOString(),
      storageMode: "memory",
      readiness: detectReadiness("memory"),
      guardrails: summarizeReplyMetrics({
        verifierPassCount,
        verifierFailCount,
        routes: routeList,
        latencies: traces.map((t) => t.latencyMs),
      }),
      summary: {
        totalConversations: convs.length,
        totalMessages: allMsgs.length,
        totalModelCalls: traces.length,
        totalTokens,
        totalEstimatedCostUsd: Number(totalCost.toFixed(6)),
        humanFeedbackRatePct:
          convs.length > 0
            ? Math.round((humanProvided.total / convs.length) * 100)
            : 0,
        openKbGaps: store.gaps.filter((g) => g.status === "open").length,
      },
      relayUsage,
      budgetGovernor,
      funnel: {
        resumeLoaded:
          (eventMap.get("resume_uploaded") ?? 0) +
          (eventMap.get("sample_resume_loaded") ?? 0),
        jobsShown: eventMap.get("jobs_matched") ?? 0,
        gapViewed: eventMap.get("gap_viewed") ?? 0,
        programmeViewed: eventMap.get("programme_viewed") ?? 0,
      },
      questionTypes: Array.from(categoryMap.entries())
        .map(([category, v]) => ({
          category,
          conversations: v.conversations,
          sharePct:
            convs.length > 0 ? Math.round((v.conversations / convs.length) * 100) : 0,
          totalTokens: v.totalTokens,
          estimatedCostUsd: Number(v.estimatedCostUsd.toFixed(6)),
        }))
        .sort((a, b) => b.conversations - a.conversations),
      sentiment: {
        humanProvided,
        aiEvaluated,
        comparison: {
          bothCount,
          agreeCount,
          agreementPct:
            bothCount > 0 ? Math.round((agreeCount / bothCount) * 100) : null,
          humanOnlyCount,
          aiOnlyCount,
          neitherCount,
        },
      },
      tokensByStage: Array.from(stageMap.entries()).map(([stage, v]) => ({
        stage,
        calls: v.calls,
        inputTokens: v.inputTokens,
        outputTokens: v.outputTokens,
        thoughtsTokens: v.thoughtsTokens,
        totalTokens: v.totalTokens,
        estimatedCostUsd: Number(v.estimatedCostUsd.toFixed(6)),
        avgLatencyMs: v.calls > 0 ? Math.round(v.latencySum / v.calls) : 0,
      })),
      recentQueries: [...traces]
        .reverse()
        .slice(0, 30)
        .map((t) => ({
          id: t.id,
          conversationId: t.conversationId ?? null,
          stage: t.stage,
          model: t.model,
          inputTokens: t.inputTokens,
          outputTokens: t.outputTokens,
          thoughtsTokens: t.thoughtsTokens,
          totalTokens: t.totalTokens,
          estimatedCostUsd: Number(t.estimatedCostUsd.toFixed(6)),
          latencyMs: t.latencyMs,
          status: t.status,
          createdAt: t.createdAt,
        })),
      conversations: convRows.slice(0, 50),
      behaviour: {
        events: Array.from(eventMap.entries())
          .map(([eventType, count]) => ({ eventType, count }))
          .sort((a, b) => b.count - a.count),
        routes: Array.from(routeMap.entries())
          .map(([route, count]) => ({ route, count }))
          .sort((a, b) => b.count - a.count),
        avgMessagesPerConversation:
          convs.length > 0
            ? Number((allMsgs.length / convs.length).toFixed(1))
            : 0,
      },
    };
  }

  // Postgres analytics queries
  const sql = getSql();
  const [
    convRows,
    msgStats,
    stageRows,
    traceRows,
    routeRows,
    eventRows,
    gapRows,
  ] = await Promise.all([
    sql`
      SELECT
        c.id,
        c.title,
        COALESCE(c.question_category, 'other') AS question_category,
        c.user_sentiment,
        c.ai_sentiment,
        c.ai_sentiment_confidence,
        c.ai_sentiment_reason,
        c.updated_at,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id)::int AS message_count,
        COALESCE((SELECT SUM(t.input_tokens) FROM llm_traces t WHERE t.conversation_id = c.id), 0)::int AS input_tokens,
        COALESCE((SELECT SUM(t.output_tokens) FROM llm_traces t WHERE t.conversation_id = c.id), 0)::int AS output_tokens,
        COALESCE((SELECT SUM(t.total_tokens) FROM llm_traces t WHERE t.conversation_id = c.id), 0)::int AS total_tokens,
        COALESCE((SELECT SUM(t.estimated_cost_usd) FROM llm_traces t WHERE t.conversation_id = c.id), 0)::float8 AS estimated_cost_usd
      FROM conversations c
      ORDER BY c.updated_at DESC
      LIMIT 100
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT
        COUNT(*)::int AS total_messages,
        COUNT(*) FILTER (WHERE feedback_thumb = 'up')::int AS thumbs_up,
        COUNT(*) FILTER (WHERE feedback_thumb = 'down')::int AS thumbs_down,
        COUNT(*) FILTER (WHERE feedback_rating IS NOT NULL)::int AS rated_count,
        AVG(feedback_rating)::float8 AS avg_rating,
        COUNT(*) FILTER (WHERE role = 'assistant' AND verifier_status = 'pass')::int AS verifier_pass_count,
        COUNT(*) FILTER (WHERE role = 'assistant' AND verifier_status = 'fail')::int AS verifier_fail_count
      FROM messages
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT
        stage,
        COUNT(*)::int AS calls,
        COALESCE(SUM(input_tokens), 0)::int AS input_tokens,
        COALESCE(SUM(output_tokens), 0)::int AS output_tokens,
        COALESCE(SUM(thoughts_tokens), 0)::int AS thoughts_tokens,
        COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
        COALESCE(SUM(estimated_cost_usd), 0)::float8 AS estimated_cost_usd,
        COALESCE(AVG(latency_ms), 0)::int AS avg_latency_ms
      FROM llm_traces
      GROUP BY stage
      ORDER BY total_tokens DESC
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT id, conversation_id, stage, model, input_tokens, output_tokens, thoughts_tokens, total_tokens, estimated_cost_usd::float8, latency_ms, status, created_at
      FROM llm_traces
      ORDER BY created_at DESC
      LIMIT 30
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT route_taken AS route, COUNT(*)::int AS count
      FROM messages
      WHERE role = 'assistant' AND route_taken IS NOT NULL
      GROUP BY route_taken
      ORDER BY count DESC
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT event_type, COUNT(*)::int AS count
      FROM analytics_events
      GROUP BY event_type
      ORDER BY count DESC
    ` as Promise<Array<Record<string, unknown>>>,
    sql`
      SELECT COUNT(*)::int AS open_gaps
      FROM kb_gaps
      WHERE status = 'open'
    ` as Promise<Array<Record<string, unknown>>>,
  ]);

  const humanProvided = {
    ...emptySentimentCounts(),
    thumbsUp: Number(msgStats[0]?.thumbs_up ?? 0),
    thumbsDown: Number(msgStats[0]?.thumbs_down ?? 0),
    ratedCount: Number(msgStats[0]?.rated_count ?? 0),
    avgRating:
      msgStats[0]?.avg_rating !== null && msgStats[0]?.avg_rating !== undefined
        ? Number(Number(msgStats[0].avg_rating).toFixed(2))
        : null,
  };
  const aiEvaluated = {
    ...emptySentimentCounts(),
    avgConfidence: null as number | null,
  };

  let confSum = 0;
  let confCount = 0;
  let bothCount = 0;
  let agreeCount = 0;
  let humanOnlyCount = 0;
  let aiOnlyCount = 0;
  let neitherCount = 0;

  const categoryMap = new Map<
    string,
    { conversations: number; totalTokens: number; estimatedCostUsd: number }
  >();

  const mappedConvs = convRows.map((r) => {
    const userSent = (r.user_sentiment as SentimentLabel | null) ?? null;
    const aiSent = (r.ai_sentiment as SentimentLabel | null) ?? null;
    const conf =
      r.ai_sentiment_confidence !== null && r.ai_sentiment_confidence !== undefined
        ? Number(r.ai_sentiment_confidence)
        : null;

    bumpSentiment(humanProvided, userSent);
    bumpSentiment(aiEvaluated, aiSent);
    if (conf !== null) {
      confSum += conf;
      confCount++;
    }
    if (userSent && aiSent) {
      bothCount++;
      if (userSent === aiSent) agreeCount++;
    } else if (userSent) {
      humanOnlyCount++;
    } else if (aiSent) {
      aiOnlyCount++;
    } else {
      neitherCount++;
    }

    const cat = String(r.question_category ?? "other");
    const cTokens = Number(r.total_tokens ?? 0);
    const cCost = Number(r.estimated_cost_usd ?? 0);
    const prev = categoryMap.get(cat) ?? {
      conversations: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    };
    categoryMap.set(cat, {
      conversations: prev.conversations + 1,
      totalTokens: prev.totalTokens + cTokens,
      estimatedCostUsd: Number((prev.estimatedCostUsd + cCost).toFixed(8)),
    });

    return {
      id: String(r.id),
      title: redactPersonalData(String(r.title ?? "Conversation")).text,
      questionCategory: cat,
      messageCount: Number(r.message_count ?? 0),
      userSentiment: userSent,
      aiSentiment: aiSent,
      aiConfidence: conf,
      aiReason: r.ai_sentiment_reason
        ? redactPersonalData(String(r.ai_sentiment_reason)).text
        : null,
      inputTokens: Number(r.input_tokens ?? 0),
      outputTokens: Number(r.output_tokens ?? 0),
      totalTokens: cTokens,
      estimatedCostUsd: Number(cCost.toFixed(6)),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  });

  if (confCount > 0) {
    aiEvaluated.avgConfidence = Number((confSum / confCount).toFixed(2));
  }

  const totalModelCalls = stageRows.reduce((s, r) => s + Number(r.calls ?? 0), 0);
  const totalTokens = stageRows.reduce((s, r) => s + Number(r.total_tokens ?? 0), 0);
  const totalCost = stageRows.reduce(
    (s, r) => s + Number(r.estimated_cost_usd ?? 0),
    0,
  );
  const totalMessages = Number(msgStats[0]?.total_messages ?? 0);

  const eventCountMap = new Map<string, number>();
  for (const e of eventRows) {
    eventCountMap.set(String(e.event_type), Number(e.count ?? 0));
  }

  const mappedRoutes = routeRows.map((r) => ({
    route: String(r.route),
    count: Number(r.count ?? 0),
  }));

  return {
    generatedAt: new Date().toISOString(),
    storageMode: "postgres",
    readiness: detectReadiness("postgres"),
    guardrails: summarizeReplyMetrics({
      verifierPassCount: Number(msgStats[0]?.verifier_pass_count ?? 0),
      verifierFailCount: Number(msgStats[0]?.verifier_fail_count ?? 0),
      routes: mappedRoutes,
      latencies: traceRows.map((t) => Number(t.latency_ms ?? 0)),
    }),
    summary: {
      totalConversations: mappedConvs.length,
      totalMessages,
      totalModelCalls,
      totalTokens,
      totalEstimatedCostUsd: Number(totalCost.toFixed(6)),
      humanFeedbackRatePct:
        mappedConvs.length > 0
          ? Math.round((humanProvided.total / mappedConvs.length) * 100)
          : 0,
      openKbGaps: Number(gapRows[0]?.open_gaps ?? 0),
    },
    relayUsage,
    budgetGovernor,
    funnel: {
      resumeLoaded:
        (eventCountMap.get("resume_uploaded") ?? 0) +
        (eventCountMap.get("sample_resume_loaded") ?? 0),
      jobsShown: eventCountMap.get("jobs_matched") ?? 0,
      gapViewed: eventCountMap.get("gap_viewed") ?? 0,
      programmeViewed: eventCountMap.get("programme_viewed") ?? 0,
    },
    questionTypes: Array.from(categoryMap.entries())
      .map(([category, v]) => ({
        category,
        conversations: v.conversations,
        sharePct:
          mappedConvs.length > 0
            ? Math.round((v.conversations / mappedConvs.length) * 100)
            : 0,
        totalTokens: v.totalTokens,
        estimatedCostUsd: Number(v.estimatedCostUsd.toFixed(6)),
      }))
      .sort((a, b) => b.conversations - a.conversations),
    sentiment: {
      humanProvided,
      aiEvaluated,
      comparison: {
        bothCount,
        agreeCount,
        agreementPct:
          bothCount > 0 ? Math.round((agreeCount / bothCount) * 100) : null,
        humanOnlyCount,
        aiOnlyCount,
        neitherCount,
      },
    },
    tokensByStage: stageRows.map((r) => ({
      stage: String(r.stage),
      calls: Number(r.calls ?? 0),
      inputTokens: Number(r.input_tokens ?? 0),
      outputTokens: Number(r.output_tokens ?? 0),
      thoughtsTokens: Number(r.thoughts_tokens ?? 0),
      totalTokens: Number(r.total_tokens ?? 0),
      estimatedCostUsd: Number(Number(r.estimated_cost_usd ?? 0).toFixed(6)),
      avgLatencyMs: Number(r.avg_latency_ms ?? 0),
    })),
    recentQueries: traceRows.map((t) => ({
      id: String(t.id),
      conversationId: t.conversation_id ? String(t.conversation_id) : null,
      stage: String(t.stage),
      model: String(t.model),
      inputTokens: Number(t.input_tokens ?? 0),
      outputTokens: Number(t.output_tokens ?? 0),
      thoughtsTokens: Number(t.thoughts_tokens ?? 0),
      totalTokens: Number(t.total_tokens ?? 0),
      estimatedCostUsd: Number(Number(t.estimated_cost_usd ?? 0).toFixed(6)),
      latencyMs: Number(t.latency_ms ?? 0),
      status: String(t.status),
      createdAt: new Date(String(t.created_at)).toISOString(),
    })),
    conversations: mappedConvs.slice(0, 50),
    behaviour: {
      events: eventRows.map((e) => ({
        eventType: String(e.event_type),
        count: Number(e.count ?? 0),
      })),
      routes: mappedRoutes,
      avgMessagesPerConversation:
        mappedConvs.length > 0
          ? Number((totalMessages / mappedConvs.length).toFixed(1))
          : 0,
    },
  };
}

export async function getRedactedAdminConversationDetail(
  conversationId: string,
): Promise<AdminRedactedConversationDetail | null> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const conv = store.conversations.get(conversationId);
    if (!conv) return null;
    const msgs = store.messages.get(conversationId) ?? [];
    return {
      id: conv.id,
      title: redactPersonalData(conv.title).text,
      questionCategory: conv.questionCategory ?? "other",
      userSentiment: conv.userSentiment ?? null,
      aiSentiment: conv.aiSentiment ?? null,
      aiConfidence: conv.aiSentimentConfidence ?? null,
      aiReason: conv.aiSentimentReason
        ? redactPersonalData(conv.aiSentimentReason).text
        : null,
      updatedAt: conv.updatedAt,
      messages: msgs.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.attachment
          ? `[Attachment: ${m.attachment.name}]`
          : redactPersonalData(m.content).text,
        routeTaken: m.routeTaken ?? null,
        verifierStatus: m.verifierStatus ?? null,
        verifierNotes: m.verifierNotes
          ? redactPersonalData(m.verifierNotes).text
          : null,
        sourcesCount: Array.isArray(m.sources) ? m.sources.length : 0,
        jobsCount: Array.isArray(m.jobs) ? m.jobs.length : 0,
        feedbackThumb: m.feedbackThumb ?? null,
        feedbackRating: m.feedbackRating ?? null,
        feedbackValue: m.feedbackValue ?? null,
        latencyMs: m.latencyMs ?? null,
        totalTokens: m.tokensUsed?.totalTokens ?? 0,
        createdAt: m.createdAt,
      })),
    };
  }

  const sql = getSql();
  const convRows = (await sql`
    SELECT id, title, COALESCE(question_category, 'other') AS question_category, user_sentiment, ai_sentiment, ai_sentiment_confidence, ai_sentiment_reason, updated_at
    FROM conversations
    WHERE id = ${conversationId}
    LIMIT 1
  `) as Array<Record<string, unknown>>;
  const conv = convRows[0];
  if (!conv) return null;

  const msgRows = (await sql`
    SELECT id, role, content, route_taken, verifier_status, verifier_notes, sources_json, jobs_json, attachment_json, feedback_thumb, feedback_rating, feedback_value, latency_ms, tokens_json, created_at
    FROM messages
    WHERE conversation_id = ${conversationId}
    ORDER BY created_at ASC
  `) as Array<Record<string, unknown>>;

  return {
    id: String(conv.id),
    title: redactPersonalData(String(conv.title ?? "Conversation")).text,
    questionCategory: String(conv.question_category ?? "other"),
    userSentiment: (conv.user_sentiment as SentimentLabel | null) ?? null,
    aiSentiment: (conv.ai_sentiment as SentimentLabel | null) ?? null,
    aiConfidence:
      conv.ai_sentiment_confidence !== null &&
      conv.ai_sentiment_confidence !== undefined
        ? Number(conv.ai_sentiment_confidence)
        : null,
    aiReason: conv.ai_sentiment_reason
      ? redactPersonalData(String(conv.ai_sentiment_reason)).text
      : null,
    updatedAt: new Date(String(conv.updated_at)).toISOString(),
    messages: msgRows.map((m) => {
      const attachment = m.attachment_json as { name?: string } | null;
      const tokens = m.tokens_json as { totalTokens?: number } | null;
      const sources = Array.isArray(m.sources_json) ? m.sources_json : [];
      const jobs = Array.isArray(m.jobs_json) ? m.jobs_json : [];
      return {
        id: String(m.id),
        role: String(m.role),
        content: attachment?.name
          ? `[Attachment: ${attachment.name}]`
          : redactPersonalData(String(m.content ?? "")).text,
        routeTaken: m.route_taken ? String(m.route_taken) : null,
        verifierStatus: m.verifier_status ? String(m.verifier_status) : null,
        verifierNotes: m.verifier_notes
          ? redactPersonalData(String(m.verifier_notes)).text
          : null,
        sourcesCount: sources.length,
        jobsCount: jobs.length,
        feedbackThumb: m.feedback_thumb ? String(m.feedback_thumb) : null,
        feedbackRating:
          m.feedback_rating !== null && m.feedback_rating !== undefined
            ? Number(m.feedback_rating)
            : null,
        feedbackValue: m.feedback_value ? String(m.feedback_value) : null,
        latencyMs:
          m.latency_ms !== null && m.latency_ms !== undefined
            ? Number(m.latency_ms)
            : null,
        totalTokens: Number(tokens?.totalTokens ?? 0),
        createdAt: new Date(String(m.created_at)).toISOString(),
      };
    }),
  };
}
