import crypto from "node:crypto";
import type { ScoredJob } from "@/server/jobs/scoring";
import { setDefaultTraceSink, type LlmTraceRecord } from "@/server/llm/client";
import type { ResumeProfile } from "@/server/resume/profile";
import { getSql, isDatabaseConfigured } from "./index";

export type MessageStatus = "sending" | "sent" | "processing" | "answered" | "error";
export type SentimentLabel = "happy" | "neutral" | "not_happy";

export interface SourceCitation {
  chunkId: string;
  section: string;
  title: string;
  quote: string;
  score: number;
}

export interface MessageTraceSummary {
  routeTaken: string;
  sources: SourceCitation[];
  verifierStatus: "pass" | "fail" | "skipped";
  verifierNotes?: string;
  inputTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
  totalTokens: number;
  latencyMs: number;
}

export interface MessageAttachment {
  name: string;
  format: "pdf" | "docx";
  sizeBytes: number;
  isSample?: boolean;
}

export interface ChatMessageRecord {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system";
  content: string;
  status: MessageStatus;
  routeTaken?: string | null;
  sources?: SourceCitation[] | null;
  jobs?: ScoredJob[] | null;
  attachment?: MessageAttachment | null;
  verifierStatus?: "pass" | "fail" | "skipped" | null;
  verifierNotes?: string | null;
  tokensUsed?: {
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
  } | null;
  latencyMs?: number | null;
  feedbackValue?: SentimentLabel | null;
  feedbackThumb?: "up" | "down" | null;
  feedbackRating?: number | null;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  sessionId: string;
  title: string;
  questionCategory?: string | null;
  userSentiment?: SentimentLabel | null;
  userSentimentAt?: string | null;
  aiSentiment?: SentimentLabel | null;
  aiSentimentConfidence?: number | null;
  aiSentimentReason?: string | null;
  aiEvaluatedAt?: string | null;
  lastMessagePreview?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredTraceRecord extends LlmTraceRecord {
  id: string;
  createdAt: string;
}

export interface MemoryStore {
  conversations: Map<string, ConversationRecord>;
  messages: Map<string, ChatMessageRecord[]>;
  profiles: Map<string, { profile: ResumeProfile; redactedCount: number; updatedAt: string }>;
  traces: StoredTraceRecord[];
  gaps: Array<{
    id: string;
    conversationId: string | null;
    messageId: string | null;
    question: string;
    reason: string;
    status: "open" | "resolved" | "dismissed";
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    sessionId: string;
    eventType: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

const globalForMemory = globalThis as unknown as {
  __cairnMemoryStore?: MemoryStore;
};

export function getMemoryStore(): MemoryStore {
  if (!globalForMemory.__cairnMemoryStore) {
    globalForMemory.__cairnMemoryStore = {
      conversations: new Map(),
      messages: new Map(),
      profiles: new Map(),
      traces: [],
      gaps: [],
      events: [],
    };
  }
  return globalForMemory.__cairnMemoryStore;
}

export function resetMemoryStoreForTests(): void {
  globalForMemory.__cairnMemoryStore = undefined;
}

export async function listConversationsForSession(
  sessionId: string,
): Promise<ConversationRecord[]> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    return Array.from(store.conversations.values())
      .filter((c) => c.sessionId === sessionId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => {
        const msgs = store.messages.get(c.id) ?? [];
        const last = msgs[msgs.length - 1];
        return {
          ...c,
          lastMessagePreview: last ? last.content.slice(0, 90) : null,
        };
      });
  }

  const sql = getSql();
  const rows = (await sql`
    SELECT
      c.id,
      c.session_id,
      c.title,
      c.question_category,
      c.user_sentiment,
      c.ai_sentiment,
      c.created_at,
      c.updated_at,
      (
        SELECT m.content
        FROM messages m
        WHERE m.conversation_id = c.id
        ORDER BY m.created_at DESC
        LIMIT 1
      ) AS last_message_preview
    FROM conversations c
    WHERE c.session_id = ${sessionId}
    ORDER BY c.updated_at DESC
  `) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    sessionId: String(r.session_id),
    title: String(r.title ?? "New conversation"),
    questionCategory: r.question_category ? String(r.question_category) : null,
    userSentiment: (r.user_sentiment as SentimentLabel | null) ?? null,
    aiSentiment: (r.ai_sentiment as SentimentLabel | null) ?? null,
    lastMessagePreview: r.last_message_preview
      ? String(r.last_message_preview).slice(0, 90)
      : null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  }));
}

export async function createConversationForSession(
  sessionId: string,
  title = "New conversation",
): Promise<ConversationRecord> {
  const cleanTitle = title.trim().slice(0, 80) || "New conversation";
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const nowIso = new Date().toISOString();
    const conv: ConversationRecord = {
      id: crypto.randomUUID(),
      sessionId,
      title: cleanTitle,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.conversations.set(conv.id, conv);
    store.messages.set(conv.id, []);
    return conv;
  }

  const sql = getSql();
  const rows = (await sql`
    INSERT INTO conversations (session_id, title)
    VALUES (${sessionId}, ${cleanTitle})
    RETURNING id, session_id, title, question_category, user_sentiment, ai_sentiment, created_at, updated_at
  `) as Array<Record<string, unknown>>;

  const r = rows[0]!;
  return {
    id: String(r.id),
    sessionId: String(r.session_id),
    title: String(r.title),
    questionCategory: r.question_category ? String(r.question_category) : null,
    userSentiment: (r.user_sentiment as SentimentLabel | null) ?? null,
    aiSentiment: (r.ai_sentiment as SentimentLabel | null) ?? null,
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function getConversationWithMessages(
  conversationId: string,
  sessionId: string,
): Promise<{
  conversation: ConversationRecord;
  messages: ChatMessageRecord[];
} | null> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const conv = store.conversations.get(conversationId);
    if (!conv || conv.sessionId !== sessionId) {
      return null;
    }
    return {
      conversation: conv,
      messages: [...(store.messages.get(conversationId) ?? [])],
    };
  }

  const sql = getSql();
  const convRows = (await sql`
    SELECT id, session_id, title, question_category, user_sentiment, ai_sentiment, created_at, updated_at
    FROM conversations
    WHERE id = ${conversationId}::uuid AND session_id = ${sessionId}
    LIMIT 1
  `) as Array<Record<string, unknown>>;

  const c = convRows[0];
  if (!c) {
    return null;
  }

  const msgRows = (await sql`
    SELECT
      m.id,
      m.conversation_id,
      m.role,
      m.content,
      m.status,
      m.route_taken,
      m.sources_json,
      m.jobs_json,
      m.attachment_json,
      m.verifier_status,
      m.verifier_notes,
      m.feedback_value,
      m.feedback_thumb,
      m.feedback_rating,
      m.created_at,
      COALESCE(SUM(t.input_tokens), 0) AS input_tokens,
      COALESCE(SUM(t.output_tokens), 0) AS output_tokens,
      COALESCE(SUM(t.thoughts_tokens), 0) AS thoughts_tokens,
      COALESCE(SUM(t.total_tokens), 0) AS total_tokens,
      COALESCE(SUM(t.latency_ms), 0) AS latency_ms
    FROM messages m
    LEFT JOIN llm_traces t ON t.message_id = m.id
    WHERE m.conversation_id = ${conversationId}::uuid
    GROUP BY m.id
    ORDER BY m.created_at ASC
  `) as Array<Record<string, unknown>>;

  return {
    conversation: {
      id: String(c.id),
      sessionId: String(c.session_id),
      title: String(c.title),
      questionCategory: c.question_category ? String(c.question_category) : null,
      userSentiment: (c.user_sentiment as SentimentLabel | null) ?? null,
      aiSentiment: (c.ai_sentiment as SentimentLabel | null) ?? null,
      createdAt: new Date(String(c.created_at)).toISOString(),
      updatedAt: new Date(String(c.updated_at)).toISOString(),
    },
    messages: msgRows.map((m) => ({
      id: String(m.id),
      conversationId: String(m.conversation_id),
      role: m.role as "user" | "assistant" | "system",
      content: String(m.content),
      status: m.status as MessageStatus,
      routeTaken: m.route_taken ? String(m.route_taken) : null,
      sources: Array.isArray(m.sources_json)
        ? (m.sources_json as SourceCitation[])
        : null,
      jobs: Array.isArray(m.jobs_json) ? (m.jobs_json as ScoredJob[]) : null,
      attachment:
        m.attachment_json && typeof m.attachment_json === "object"
          ? (m.attachment_json as MessageAttachment)
          : null,
      verifierStatus: (m.verifier_status as "pass" | "fail" | "skipped" | null) ?? null,
      verifierNotes: m.verifier_notes ? String(m.verifier_notes) : null,
      tokensUsed: {
        inputTokens: Number(m.input_tokens ?? 0),
        outputTokens: Number(m.output_tokens ?? 0),
        thoughtsTokens: Number(m.thoughts_tokens ?? 0),
        totalTokens: Number(m.total_tokens ?? 0),
      },
      latencyMs: Number(m.latency_ms ?? 0),
      feedbackValue: (m.feedback_value as SentimentLabel | null) ?? null,
      feedbackThumb: (m.feedback_thumb as "up" | "down" | null) ?? null,
      feedbackRating: m.feedback_rating !== null ? Number(m.feedback_rating) : null,
      createdAt: new Date(String(m.created_at)).toISOString(),
    })),
  };
}

export async function appendChatMessage(params: {
  id?: string;
  conversationId: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  content: string;
  status: MessageStatus;
  routeTaken?: string;
  sources?: SourceCitation[];
  jobs?: ScoredJob[];
  attachment?: MessageAttachment;
  verifierStatus?: "pass" | "fail" | "skipped";
  verifierNotes?: string;
  tokensUsed?: {
    inputTokens: number;
    outputTokens: number;
    thoughtsTokens: number;
    totalTokens: number;
  };
  latencyMs?: number;
  updateTitleIfDefault?: string;
  questionCategory?: string;
}): Promise<ChatMessageRecord> {
  const id = params.id ?? crypto.randomUUID();
  const nowIso = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const conv = store.conversations.get(params.conversationId);
    if (!conv || conv.sessionId !== params.sessionId) {
      throw new Error("Conversation not found for session");
    }
    if (
      params.updateTitleIfDefault &&
      conv.title === "New conversation"
    ) {
      conv.title = params.updateTitleIfDefault.slice(0, 80);
    }
    if (params.questionCategory) {
      conv.questionCategory = params.questionCategory;
    }
    conv.updatedAt = nowIso;

    const msg: ChatMessageRecord = {
      id,
      conversationId: params.conversationId,
      role: params.role,
      content: params.content,
      status: params.status,
      routeTaken: params.routeTaken ?? null,
      sources: params.sources ?? null,
      jobs: params.jobs ?? null,
      attachment: params.attachment ?? null,
      verifierStatus: params.verifierStatus ?? null,
      verifierNotes: params.verifierNotes ?? null,
      tokensUsed: params.tokensUsed ?? null,
      latencyMs: params.latencyMs ?? null,
      createdAt: nowIso,
    };
    const list = store.messages.get(params.conversationId) ?? [];
    list.push(msg);
    store.messages.set(params.conversationId, list);
    return msg;
  }

  const sql = getSql();
  const rows = (await sql`
    INSERT INTO messages (
      id,
      conversation_id,
      role,
      content,
      status,
      route_taken,
      sources_json,
      jobs_json,
      attachment_json,
      verifier_status,
      verifier_notes
    ) VALUES (
      ${id}::uuid,
      ${params.conversationId}::uuid,
      ${params.role},
      ${params.content},
      ${params.status},
      ${params.routeTaken ?? null},
      ${params.sources ? JSON.stringify(params.sources) : null}::jsonb,
      ${params.jobs ? JSON.stringify(params.jobs) : null}::jsonb,
      ${params.attachment ? JSON.stringify(params.attachment) : null}::jsonb,
      ${params.verifierStatus ?? null},
      ${params.verifierNotes ?? null}
    )
    RETURNING id, created_at
  `) as Array<Record<string, unknown>>;

  await sql`
    UPDATE conversations
    SET
      updated_at = NOW(),
      title = CASE
        WHEN title = 'New conversation' AND ${params.updateTitleIfDefault ?? null}::text IS NOT NULL
        THEN LEFT(${params.updateTitleIfDefault ?? ""}, 80)
        ELSE title
      END,
      question_category = COALESCE(${params.questionCategory ?? null}, question_category)
    WHERE id = ${params.conversationId}::uuid AND session_id = ${params.sessionId}
  `;

  return {
    id: String(rows[0]?.id ?? id),
    conversationId: params.conversationId,
    role: params.role,
    content: params.content,
    status: params.status,
    routeTaken: params.routeTaken ?? null,
    sources: params.sources ?? null,
    jobs: params.jobs ?? null,
    attachment: params.attachment ?? null,
    verifierStatus: params.verifierStatus ?? null,
    verifierNotes: params.verifierNotes ?? null,
    tokensUsed: params.tokensUsed ?? null,
    latencyMs: params.latencyMs ?? null,
    createdAt: new Date(String(rows[0]?.created_at ?? nowIso)).toISOString(),
  };
}

export async function recordKbGap(params: {
  conversationId?: string;
  messageId?: string;
  question: string;
  reason: string;
}): Promise<void> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    store.gaps.push({
      id: crypto.randomUUID(),
      conversationId: params.conversationId ?? null,
      messageId: params.messageId ?? null,
      question: params.question.slice(0, 500),
      reason: params.reason,
      status: "open",
      createdAt: new Date().toISOString(),
    });
    return;
  }

  const sql = getSql();
  await sql`
    INSERT INTO kb_gaps (conversation_id, message_id, question, reason)
    VALUES (
      ${params.conversationId ?? null}::uuid,
      ${params.messageId ?? null}::uuid,
      ${params.question.slice(0, 500)},
      ${params.reason}
    )
  `;
}

export async function deleteSessionData(sessionId: string): Promise<number> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    let deleted = 0;
    for (const [id, conv] of store.conversations.entries()) {
      if (conv.sessionId === sessionId) {
        store.conversations.delete(id);
        store.messages.delete(id);
        deleted++;
      }
    }
    store.events = store.events.filter((e) => e.sessionId !== sessionId);
    store.profiles.delete(sessionId);
    return deleted;
  }

  const sql = getSql();
  const rows = (await sql`
    DELETE FROM conversations
    WHERE session_id = ${sessionId}
    RETURNING id
  `) as Array<Record<string, unknown>>;

  await sql`DELETE FROM analytics_events WHERE session_id = ${sessionId}`;
  await sql`DELETE FROM session_profiles WHERE session_id = ${sessionId}`;
  return rows.length;
}

export async function getSessionResumeProfile(sessionId: string): Promise<{
  profile: ResumeProfile;
  redactedCount: number;
  updatedAt: string;
} | null> {
  if (!isDatabaseConfigured()) {
    return getMemoryStore().profiles.get(sessionId) ?? null;
  }

  const sql = getSql();
  const rows = (await sql`
    SELECT profile_json, redacted_count, updated_at
    FROM session_profiles
    WHERE session_id = ${sessionId}
    LIMIT 1
  `) as Array<Record<string, unknown>>;

  const row = rows[0];
  if (!row) return null;
  return {
    profile: row.profile_json as ResumeProfile,
    redactedCount: Number(row.redacted_count ?? 0),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export async function saveSessionResumeProfile(
  sessionId: string,
  profile: ResumeProfile,
  redactedCount = 0,
): Promise<{ profile: ResumeProfile; redactedCount: number; updatedAt: string }> {
  const nowIso = new Date().toISOString();
  if (!isDatabaseConfigured()) {
    const entry = { profile, redactedCount, updatedAt: nowIso };
    getMemoryStore().profiles.set(sessionId, entry);
    return entry;
  }

  const sql = getSql();
  const rows = (await sql`
    INSERT INTO session_profiles (session_id, profile_json, redacted_count, updated_at)
    VALUES (${sessionId}, ${JSON.stringify(profile)}::jsonb, ${redactedCount}, NOW())
    ON CONFLICT (session_id)
    DO UPDATE SET
      profile_json = EXCLUDED.profile_json,
      redacted_count = EXCLUDED.redacted_count,
      updated_at = NOW()
    RETURNING updated_at
  `) as Array<Record<string, unknown>>;

  return {
    profile,
    redactedCount,
    updatedAt: new Date(String(rows[0]?.updated_at ?? nowIso)).toISOString(),
  };
}

export async function persistLlmTrace(trace: LlmTraceRecord): Promise<void> {
  if (!isDatabaseConfigured()) {
    getMemoryStore().traces.push({
      ...trace,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    });
    return;
  }

  const sql = getSql();
  await sql`
    INSERT INTO llm_traces (
      conversation_id,
      message_id,
      stage,
      model,
      input_tokens,
      output_tokens,
      thoughts_tokens,
      total_tokens,
      estimated_cost_usd,
      latency_ms,
      status,
      error_code
    ) VALUES (
      ${trace.conversationId ?? null}::uuid,
      ${trace.messageId ?? null}::uuid,
      ${trace.stage},
      ${trace.model},
      ${trace.inputTokens},
      ${trace.outputTokens},
      ${trace.thoughtsTokens},
      ${trace.totalTokens},
      ${trace.estimatedCostUsd},
      ${trace.latencyMs},
      ${trace.status},
      ${trace.errorCode ?? null}
    )
  `;
}

setDefaultTraceSink(persistLlmTrace);

export async function recordAnalyticsEvent(
  sessionId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  if (!isDatabaseConfigured()) {
    getMemoryStore().events.push({
      id: crypto.randomUUID(),
      sessionId,
      eventType,
      metadata,
      createdAt: new Date().toISOString(),
    });
    return;
  }

  const sql = getSql();
  await sql`
    INSERT INTO analytics_events (session_id, event_type, metadata)
    VALUES (${sessionId}, ${eventType}, ${JSON.stringify(metadata)}::jsonb)
  `;
}

export async function saveHumanFeedback(params: {
  sessionId: string;
  conversationId: string;
  messageId?: string;
  sentiment: SentimentLabel;
  thumb?: "up" | "down";
  rating?: number;
}): Promise<{ ok: boolean }> {
  const nowIso = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    const conv = store.conversations.get(params.conversationId);
    if (!conv || conv.sessionId !== params.sessionId) {
      throw new Error("Conversation not found for session");
    }
    // Strictly update ONLY Human Provided columns — never touch aiSentiment
    conv.userSentiment = params.sentiment;
    conv.userSentimentAt = nowIso;
    conv.updatedAt = nowIso;

    if (params.messageId) {
      const msgs = store.messages.get(params.conversationId) ?? [];
      const target = msgs.find((m) => m.id === params.messageId);
      if (target) {
        target.feedbackValue = params.sentiment;
        if (params.thumb !== undefined) target.feedbackThumb = params.thumb;
        if (params.rating !== undefined) target.feedbackRating = params.rating;
      }
    }
    return { ok: true };
  }

  const sql = getSql();
  const updated = (await sql`
    UPDATE conversations
    SET
      user_sentiment = ${params.sentiment},
      user_sentiment_at = NOW(),
      updated_at = NOW()
    WHERE id = ${params.conversationId}::uuid AND session_id = ${params.sessionId}
    RETURNING id
  `) as Array<Record<string, unknown>>;

  if (updated.length === 0) {
    throw new Error("Conversation not found for session");
  }

  if (params.messageId) {
    await sql`
      UPDATE messages
      SET
        feedback_value = ${params.sentiment},
        feedback_thumb = COALESCE(${params.thumb ?? null}, feedback_thumb),
        feedback_rating = COALESCE(${params.rating ?? null}::smallint, feedback_rating),
        feedback_at = NOW()
      WHERE id = ${params.messageId}::uuid AND conversation_id = ${params.conversationId}::uuid
    `;
  }

  return { ok: true };
}

export async function saveAiConversationSentiment(params: {
  conversationId: string;
  aiSentiment: SentimentLabel;
  confidence: number;
  reason: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  if (!isDatabaseConfigured()) {
    const conv = getMemoryStore().conversations.get(params.conversationId);
    if (!conv) return;
    // Strictly update ONLY AI Evaluated columns — never touch userSentiment
    conv.aiSentiment = params.aiSentiment;
    conv.aiSentimentConfidence = params.confidence;
    conv.aiSentimentReason = params.reason;
    conv.aiEvaluatedAt = nowIso;
    return;
  }

  const sql = getSql();
  await sql`
    UPDATE conversations
    SET
      ai_sentiment = ${params.aiSentiment},
      ai_sentiment_confidence = ${params.confidence},
      ai_sentiment_reason = ${params.reason},
      ai_evaluated_at = NOW()
    WHERE id = ${params.conversationId}::uuid
  `;
}

export async function listUnevaluatedConversationsForAdmin(
  limit = 20,
): Promise<Array<{ id: string; sessionId: string }>> {
  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    return Array.from(store.conversations.values())
      .filter((c) => !c.aiSentiment && (store.messages.get(c.id)?.length ?? 0) > 0)
      .slice(0, limit)
      .map((c) => ({ id: c.id, sessionId: c.sessionId }));
  }

  const sql = getSql();
  const rows = (await sql`
    SELECT c.id, c.session_id
    FROM conversations c
    WHERE c.ai_sentiment IS NULL
      AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id)
    ORDER BY c.updated_at DESC
    LIMIT ${limit}
  `) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    sessionId: String(r.session_id),
  }));
}
