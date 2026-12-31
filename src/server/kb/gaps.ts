import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getSql, isDatabaseConfigured } from "@/server/db";
import { getMemoryStore } from "@/server/db/chatRepo";
import { clearAnswerCache } from "@/server/agent/cache";
import { extractUrls } from "./chunker";
import {
  getAllKbChunks,
  hybridSearchKb,
  registerKbAddendumChunk,
} from "./search";
import type { KbChunk } from "./types";

export interface GroupedGapItem {
  groupKey: string;
  sampleQuestion: string;
  count: number;
  sources: Array<"unanswered" | "thumbs_down">;
  gapIds: string[];
  latestAt: string;
  status: "open" | "resolved";
  approvedAnswer?: string | null;
  approvedAt?: string | null;
}

export interface KbAddendumRecord {
  id: string;
  question: string;
  answer: string;
  chunkId: string;
  label: string;
  createdAt: string;
}

export interface GoldenEvalResult {
  totalCases: number;
  retrievalPassed: number;
  addendumRetrieved: boolean;
  details: Array<{ id: string; passed: boolean }>;
  ranAt: string;
}

const memoryAddenda: KbAddendumRecord[] = [];

export function resetAddendaForTests(): void {
  memoryAddenda.length = 0;
}

function normalizeGroupKey(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\b(what|is|the|how|does|do|can|i|for|in|a|an|of|to|about)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64) || q.toLowerCase().slice(0, 40);
}

export async function listGroupedGapsAndAddenda(): Promise<{
  groups: GroupedGapItem[];
  addenda: KbAddendumRecord[];
}> {
  interface RawGap {
    id: string;
    question: string;
    source: "unanswered" | "thumbs_down";
    status: "open" | "resolved";
    approvedAnswer?: string | null;
    approvedAt?: string | null;
    createdAt: string;
  }

  const rawGaps: RawGap[] = [];
  const addenda: KbAddendumRecord[] = [];

  if (!isDatabaseConfigured()) {
    const store = getMemoryStore();
    for (const g of store.gaps) {
      rawGaps.push({
        id: g.id,
        question: g.question,
        source: "unanswered",
        status: g.status === "resolved" ? "resolved" : "open",
        createdAt: g.createdAt,
      });
    }
    // Also include thumbs-down / not_happy assistant messages by looking up preceding user question
    for (const [convId, msgs] of store.messages.entries()) {
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i]!;
        if (
          m.role === "assistant" &&
          (m.feedbackThumb === "down" || m.feedbackValue === "not_happy")
        ) {
          const prevUser = [...msgs.slice(0, i)]
            .reverse()
            .find((u) => u.role === "user");
          if (prevUser) {
            rawGaps.push({
              id: `msg-${m.id}`,
              question: prevUser.content,
              source: "thumbs_down",
              status: "open",
              createdAt: m.createdAt,
            });
          }
          void convId;
        }
      }
    }
    addenda.push(...memoryAddenda);
  } else {
    const sql = getSql();
    const gapRows = (await sql`
      SELECT id, question, status, approved_answer, approved_at, created_at
      FROM kb_gaps
      ORDER BY created_at DESC
      LIMIT 100
    `) as Array<Record<string, unknown>>;

    for (const r of gapRows) {
      rawGaps.push({
        id: String(r.id),
        question: String(r.question),
        source: "unanswered",
        status: r.status === "resolved" ? "resolved" : "open",
        approvedAnswer: r.approved_answer ? String(r.approved_answer) : null,
        approvedAt: r.approved_at ? new Date(String(r.approved_at)).toISOString() : null,
        createdAt: new Date(String(r.created_at)).toISOString(),
      });
    }

    const downRows = (await sql`
      SELECT
        m.id AS assistant_id,
        m.created_at,
        (
          SELECT u.content
          FROM messages u
          WHERE u.conversation_id = m.conversation_id
            AND u.role = 'user'
            AND u.created_at <= m.created_at
          ORDER BY u.created_at DESC
          LIMIT 1
        ) AS user_question
      FROM messages m
      WHERE m.role = 'assistant'
        AND (m.feedback_thumb = 'down' OR m.feedback_value = 'not_happy')
      ORDER BY m.created_at DESC
      LIMIT 50
    `) as Array<Record<string, unknown>>;

    for (const d of downRows) {
      if (d.user_question) {
        rawGaps.push({
          id: `msg-${String(d.assistant_id)}`,
          question: String(d.user_question),
          source: "thumbs_down",
          status: "open",
          createdAt: new Date(String(d.created_at)).toISOString(),
        });
      }
    }

    const addRows = (await sql`
      SELECT id, question, answer, chunk_id, label, created_at
      FROM kb_addenda
      ORDER BY created_at DESC
      LIMIT 50
    `) as Array<Record<string, unknown>>;

    for (const a of addRows) {
      const rec: KbAddendumRecord = {
        id: String(a.id),
        question: String(a.question),
        answer: String(a.answer),
        chunkId: String(a.chunk_id),
        label: String(a.label),
        createdAt: new Date(String(a.created_at)).toISOString(),
      };
      addenda.push(rec);
      // Ensure runtime search index has persisted DB addenda loaded
      registerKbAddendumChunk({
        id: rec.chunkId,
        section: rec.label,
        title: `Admin Addendum: ${rec.question.slice(0, 60)}`,
        content: `Question: ${rec.question}\nAnswer (${rec.label}): ${rec.answer}`,
        sourceFile: "admin-addendum",
        urls: extractUrls(rec.answer),
        isAddendum: true,
        addedAt: rec.createdAt,
      });
    }
  }

  const groupMap = new Map<string, GroupedGapItem>();
  for (const item of rawGaps) {
    const key = normalizeGroupKey(item.question);
    const existing = groupMap.get(key);
    if (!existing) {
      groupMap.set(key, {
        groupKey: key,
        sampleQuestion: item.question,
        count: 1,
        sources: [item.source],
        gapIds: [item.id],
        latestAt: item.createdAt,
        status: item.status,
        approvedAnswer: item.approvedAnswer ?? null,
        approvedAt: item.approvedAt ?? null,
      });
    } else {
      existing.count++;
      if (!existing.sources.includes(item.source)) {
        existing.sources.push(item.source);
      }
      existing.gapIds.push(item.id);
      if (item.createdAt > existing.latestAt) {
        existing.latestAt = item.createdAt;
      }
      if (item.status === "open") {
        existing.status = "open";
      }
    }
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => {
    if (a.status !== b.status) return a.status === "open" ? -1 : 1;
    return b.count - a.count;
  });

  return { groups, addenda };
}

export async function runGoldenKbChecks(
  newQuestion?: string,
  newChunkId?: string,
): Promise<GoldenEvalResult> {
  const evalPath = path.join(process.cwd(), "evals", "kb.json");
  const raw = JSON.parse(fs.readFileSync(evalPath, "utf8")) as {
    cases: Array<{
      id: string;
      type: string;
      question: string;
      expectedSection?: string;
    }>;
  };

  const answerable = raw.cases.filter((c) => c.type === "answerable");
  const details: Array<{ id: string; passed: boolean }> = [];
  let retrievalPassed = 0;

  for (const item of answerable) {
    const hits = await hybridSearchKb(item.question, {
      topK: 4,
      useEmbeddings: false,
    });
    const ok = hits.some((h) =>
      h.chunk.section.startsWith(item.expectedSection ?? ""),
    );
    if (ok) retrievalPassed++;
    details.push({ id: item.id, passed: ok });
  }

  let addendumRetrieved = true;
  if (newQuestion && newChunkId) {
    const hits = await hybridSearchKb(newQuestion, {
      topK: 4,
      useEmbeddings: false,
    });
    addendumRetrieved = hits.some((h) => h.chunk.id === newChunkId);
  }

  return {
    totalCases: answerable.length,
    retrievalPassed,
    addendumRetrieved,
    details,
    ranAt: new Date().toISOString(),
  };
}

export async function approveGapAddendum(params: {
  question: string;
  answer: string;
  gapIds?: string[];
}): Promise<{
  addendum: KbAddendumRecord;
  chunk: KbChunk;
  golden: GoldenEvalResult;
}> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const label = `admin addendum, ${dateStr}`;
  const chunkId = `addendum-${crypto.randomBytes(4).toString("hex")}`;
  const createdAt = new Date().toISOString();

  const chunk: KbChunk = {
    id: chunkId,
    section: label,
    title: `Admin Addendum: ${params.question.slice(0, 60)}`,
    content: `Question: ${params.question}\nAnswer (${label}): ${params.answer}`,
    sourceFile: "admin-addendum",
    urls: extractUrls(params.answer),
    isAddendum: true,
    addedAt: createdAt,
  };

  registerKbAddendumChunk(chunk);
  clearAnswerCache();

  const addendum: KbAddendumRecord = {
    id: crypto.randomUUID(),
    question: params.question.trim(),
    answer: params.answer.trim(),
    chunkId,
    label,
    createdAt,
  };

  if (!isDatabaseConfigured()) {
    memoryAddenda.unshift(addendum);
    const store = getMemoryStore();
    for (const g of store.gaps) {
      if (
        (params.gapIds && params.gapIds.includes(g.id)) ||
        normalizeGroupKey(g.question) === normalizeGroupKey(params.question)
      ) {
        g.status = "resolved";
      }
    }
  } else {
    const sql = getSql();
    await sql`
      INSERT INTO kb_addenda (id, question, answer, chunk_id, label)
      VALUES (${addendum.id}::uuid, ${addendum.question}, ${addendum.answer}, ${chunkId}, ${label})
    `;
    const uuidIds = (params.gapIds ?? []).filter((id) =>
      /^[0-9a-f-]{36}$/i.test(id),
    );
    if (uuidIds.length > 0) {
      for (const gid of uuidIds) {
        await sql`
          UPDATE kb_gaps
          SET status = 'resolved', approved_answer = ${addendum.answer}, approved_at = NOW()
          WHERE id = ${gid}::uuid
        `;
      }
    }
  }

  const golden = await runGoldenKbChecks(addendum.question, chunkId);
  void getAllKbChunks;

  return { addendum, chunk, golden };
}
