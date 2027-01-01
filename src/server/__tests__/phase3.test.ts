import zlib from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import type { GenerateContentResponse } from "@google/genai";
import { clearAnswerCache, runChatTurn } from "@/server/agent/chatAgent";
import {
  createConversationForSession,
  resetMemoryStoreForTests,
  saveSessionResumeProfile,
} from "@/server/db/chatRepo";
import {
  assertAllowedMcpTool,
  callAlumnxJobsMcp,
  filterAllowedDiscoveredTools,
  ForbiddenMcpToolError,
  McpUnavailableError,
  normalizeMcpToolOutput,
  type McpSessionLike,
} from "@/server/jobs/mcpClient";
import { rankJobsForProfile, scoreJobForProfile } from "@/server/jobs/scoring";
import { createLlmClient } from "@/server/llm/client";
import {
  MAX_RESUME_BYTES,
  parseResumeBuffer,
  ResumeParseError,
} from "@/server/resume/parse";
import {
  extractResumeProfileDeterministic,
  redactResumeText,
} from "@/server/resume/profile";
import { SAMPLE_FICTIONAL_RESUME_TEXT } from "@/server/resume/sampleResume";

function buildMinimalZip(
  entries: Array<{ name: string; data: Buffer; compress?: boolean; fakeUncompressedSize?: number }>,
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress ? zlib.deflateRawSync(entry.data) : entry.data;
    const declaredUncompressed = entry.fakeUncompressedSize ?? entry.data.length;

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(declaredUncompressed, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(declaredUncompressed, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);

    localParts.push(local, payload);
    centralParts.push(central);
    offset += local.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

describe("Phase 3: resume parsing, security limits, and PII redaction", () => {
  it("rejects non-PDF/DOCX magic bytes, empty files, oversized files, and corrupt PDFs", async () => {
    await expect(parseResumeBuffer(Buffer.alloc(0))).rejects.toMatchObject({
      code: "EMPTY_FILE",
    });

    await expect(
      parseResumeBuffer(Buffer.from("plain text pretending to be pdf")),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_TYPE" });

    const oversized = Buffer.alloc(MAX_RESUME_BYTES + 10);
    oversized.write("%PDF-", 0, "ascii");
    await expect(parseResumeBuffer(oversized)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
    });

    await expect(
      parseResumeBuffer(Buffer.from("%PDF-1.7\ncorrupted-stream")),
    ).rejects.toBeInstanceOf(ResumeParseError);
  });

  it("extracts DOCX in memory and blocks zip-bomb size limits", async () => {
    const docxBuffer = buildMinimalZip([
      {
        name: "word/document.xml",
        compress: true,
        data: Buffer.from(
          `<w:document><w:body><w:p><w:r><w:t>Jane Roe</w:t></w:r></w:p><w:p><w:r><w:t>Skills: TypeScript, RAG, PostgreSQL</w:t></w:r></w:p></w:body></w:document>`,
        ),
      },
    ]);

    const parsed = await parseResumeBuffer(docxBuffer);
    expect(parsed.format).toBe("docx");
    expect(parsed.text).toContain("Skills: TypeScript, RAG, PostgreSQL");

    const zipBomb = buildMinimalZip([
      {
        name: "word/document.xml",
        compress: true,
        data: Buffer.from("<w:document/>"),
        fakeUncompressedSize: 25 * 1024 * 1024,
      },
    ]);
    await expect(parseResumeBuffer(zipBomb)).rejects.toMatchObject({
      code: "ZIP_BOMB_DETECTED",
    });
  });

  it("redacts personal identifiers from resumes and extracts profile cleanly", () => {
    const redaction = redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT);
    expect(redaction.redactedText).not.toContain("Aarav Menon");
    expect(redaction.redactedText).not.toContain("aarav.menon.sample@example.invalid");
    expect(redaction.redactedText).not.toContain("90000 12345");
    expect(redaction.redactedText).not.toContain("aarav-menon-fictional");
    expect(redaction.redactedText).not.toContain("42 Lakeview Road");
    expect(redaction.redactedCount).toBeGreaterThanOrEqual(5);

    const profile = extractResumeProfileDeterministic(redaction.redactedText, true);
    expect(profile.skills).toEqual(
      expect.arrayContaining(["Python", "TypeScript", "Next.js", "RAG", "MCP", "PostgreSQL"]),
    );
    expect(profile.yearsExperience).toBe(2.5);
    expect(profile.experienceLevel).toBe("early");
    expect(profile.isSample).toBe(true);
  });
});

describe("Phase 3: MCP client runtime discovery and post_job rejection", () => {
  it("always rejects post_job and unknown tools before any connection", async () => {
    expect(() => assertAllowedMcpTool("post_job")).toThrow(ForbiddenMcpToolError);
    expect(() => assertAllowedMcpTool("delete_job")).toThrow(ForbiddenMcpToolError);

    const connector = vi.fn();
    await expect(
      callAlumnxJobsMcp({
        mcpUrl: "https://api.alumnx.com/mcp/sample",
        toolName: "post_job",
        connector,
      }),
    ).rejects.toBeInstanceOf(ForbiddenMcpToolError);
    expect(connector).not.toHaveBeenCalled();

    const filtered = filterAllowedDiscoveredTools([
      { name: "search_jobs_by_keyword", inputSchema: { type: "object" } },
      { name: "search_jobs_by_resume", inputSchema: { type: "object" } },
      { name: "post_job", inputSchema: { type: "object" } },
    ]);
    expect(filtered.allowed.map((t) => t.name)).toEqual([
      "search_jobs_by_keyword",
      "search_jobs_by_resume",
    ]);
    expect(filtered.blockedCount).toBe(1);
  });

  it("discovers tool schemas at runtime, sends redacted skills only, and parses returned jobs", async () => {
    const callToolSpy = vi.fn(async (params: { name: string; arguments?: Record<string, unknown> }) => {
      expect(params.name).toBe("search_jobs_by_resume");
      expect(typeof params.arguments?.resume_text).toBe("string");
      expect(String(params.arguments?.resume_text)).not.toContain("@example");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              jobs: [
                {
                  id: "job-1",
                  title: "Forward Deployed AI Engineer",
                  company: "Alumnx Partner Co",
                  location: "Hyderabad / Remote",
                  skills: ["Python", "RAG", "MCP", "Kubernetes"],
                  description: "Build customer RAG and MCP workflows with 2+ years experience.",
                  url: "https://alumnx.com/jobs/job-1",
                },
              ],
            }),
          },
        ],
      };
    });

    const mockSession: McpSessionLike = {
      listTools: async () => ({
        tools: [
          {
            name: "post_job",
            description: "Creates a real job posting",
            inputSchema: { type: "object", properties: { title: { type: "string" } } as Record<string, object> },
          },
          {
            name: "search_jobs_by_resume",
            description: "Match jobs from resume",
            inputSchema: {
              type: "object",
              properties: { resume_text: { type: "string" } } as Record<string, object>,
              required: ["resume_text"],
            },
          },
        ],
      }),
      callTool: callToolSpy,
      close: async () => {},
    };

    const redaction = redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT);
    const profile = extractResumeProfileDeterministic(redaction.redactedText, true);

    const out = await callAlumnxJobsMcp({
      mcpUrl: "https://api.alumnx.com/mcp/sample",
      toolName: "search_jobs_by_resume",
      profile,
      connector: async () => mockSession,
    });

    expect(out.blockedToolCount).toBe(1);
    expect(out.discoveredTools.map((t) => t.name)).toEqual(["search_jobs_by_resume"]);
    expect(out.jobs).toHaveLength(1);
    expect(out.jobs[0]?.title).toBe("Forward Deployed AI Engineer");
  });

  it("throws McpUnavailableError cleanly when MCP server is down", async () => {
    await expect(
      callAlumnxJobsMcp({
        mcpUrl: "https://api.alumnx.com/mcp/sample",
        toolName: "search_jobs_by_keyword",
        keyword: "AI Engineer",
        connector: async () => {
          throw new Error("ECONNREFUSED");
        },
      }),
    ).rejects.toBeInstanceOf(McpUnavailableError);
  });

  it("parses real Alumnx MCP markdown blocks cleanly into structured jobs", () => {
    const resumeMarkdown = [
      "Here are jobs matching your resume's skills and experience:",
      "",
      "1. **Founding Backend Engineer** at Cnvrted",
      "   Experience: 3+ yrs | Location: Bangalore, India | Skills: Postgres, Vector Search, LLM Pipelines, Rag, MCP",
      "   Apply: https://alumnx.com/jobs/fc6984e5",
      "",
      "2. **Forward Deployed Engineer - AI**",
      "   Mode: hybrid | Location: Bengaluru, India | Chennai, India | India | Experience: 3-7 yrs",
      "   Apply: https://alumnx.com/jobs/c9d276a8",
    ].join("\n");

    const parsed = normalizeMcpToolOutput(
      { content: [{ type: "text", text: resumeMarkdown }] },
      "search_jobs_by_resume",
    );

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      id: "fc6984e5",
      title: "Founding Backend Engineer",
      company: "Cnvrted",
      location: "Bangalore, India",
      skills: ["Postgres", "Vector Search", "LLM Pipelines", "Rag", "MCP"],
      url: "https://alumnx.com/jobs/fc6984e5",
    });
    expect(parsed[1]).toMatchObject({
      id: "c9d276a8",
      title: "Forward Deployed Engineer - AI",
      company: "Alumnx Partner",
      location: "Bengaluru, India · Chennai, India",
      jobType: "hybrid",
      url: "https://alumnx.com/jobs/c9d276a8",
    });
  });
});

describe("Phase 3: pure job scoring and chat tool integration", () => {
  it("scores and ranks jobs deterministically with skill alias normalization", () => {
    const profile = extractResumeProfileDeterministic(
      redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT).redactedText,
      true,
    );

    const strongJob = scoreJobForProfile(
      {
        id: "j1",
        title: "AI Engineer (RAG & MCP)",
        company: "Acme AI",
        location: "Remote",
        skills: ["Python", "TS", "Retrieval Augmented Generation", "MCP", "Postgres"],
        description: "2+ years building LLM agents and RAG.",
        url: "https://alumnx.com/jobs/j1",
        sourceTool: "search_jobs_by_resume",
      },
      profile,
    );

    const weakJob = scoreJobForProfile(
      {
        id: "j2",
        title: "Principal Embedded Firmware Lead",
        company: "ChipCo",
        location: "Bengaluru",
        skills: ["C", "VHDL", "RTOS", "CAN Bus"],
        description: "10+ years in firmware.",
        url: "https://alumnx.com/jobs/j2",
        sourceTool: "search_jobs_by_keyword",
      },
      profile,
    );

    expect(strongJob.score).toBeGreaterThan(80);
    expect(strongJob.matchedSkills).toEqual(
      expect.arrayContaining(["Python", "TS", "Retrieval Augmented Generation", "MCP", "Postgres"]),
    );
    expect(strongJob.missingSkills).toEqual([]);
    expect(weakJob.score).toBeLessThan(25);

    const ranked = rankJobsForProfile([weakJob, strongJob], profile);
    expect(ranked[0]?.id).toBe("j1");
    expect(ranked[1]?.id).toBe("j2");
  });

  it("lets the chat agent invoke find_jobs and attach ranked job cards", async () => {
    resetMemoryStoreForTests();
    clearAnswerCache();
    process.env.ALUMNX_MCP_URL = "https://api.alumnx.com/mcp/sample";

    const profile = extractResumeProfileDeterministic(
      redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT).redactedText,
      true,
    );
    await saveSessionResumeProfile("sess-jobs-1", profile, 5);
    const conv = await createConversationForSession("sess-jobs-1");

    let step = 0;
    const mockClient = createLlmClient({
      apiKey: "test-key",
      baseUrl: "https://fde-talent-hunt-geminikeys.onrender.com",
      defaultModel: "gemini-3.5-flash-lite",
      defaultEmbeddingModel: "gemini-embedding-001",
      dailyBudgetUsd: 0.1,
      log: () => {},
      backend: {
        models: {
          generateContent: async () => {
            step++;
            if (step === 1) {
              return {
                text: "",
                functionCalls: [{ name: "find_jobs", args: { keyword: "AI Engineer", useResume: true } }],
                candidates: [{ content: { role: "model", parts: [{ text: "finding jobs" }] } }],
                usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10, totalTokenCount: 110 },
              } as unknown as GenerateContentResponse;
            }
            return {
              text: "Here are the top matching roles from Alumnx Jobs: https://alumnx.com/jobs/ai-1",
              functionCalls: [],
              usageMetadata: { promptTokenCount: 140, candidatesTokenCount: 25, totalTokenCount: 165 },
            } as unknown as GenerateContentResponse;
          },
          embedContent: async () => ({ embeddings: [] }),
        },
      },
    });

    const mockMcp: McpSessionLike = {
      listTools: async () => ({
        tools: [
          {
            name: "search_jobs_by_resume",
            inputSchema: { type: "object", properties: { resume: { type: "string" } } as Record<string, object> },
          },
          {
            name: "search_jobs_by_keyword",
            inputSchema: { type: "object", properties: { keyword: { type: "string" } } as Record<string, object> },
          },
          {
            name: "post_job",
            inputSchema: { type: "object", properties: {} as Record<string, object> },
          },
        ],
      }),
      callTool: async () => ({
        content: [
          {
            type: "text",
            text: JSON.stringify([
              {
                id: "ai-1",
                title: "AI Engineer",
                company: "Alumnx Labs Partner",
                location: "Hyderabad",
                skills: ["Python", "RAG", "TypeScript"],
                description: "Build RAG chatbots.",
                url: "https://alumnx.com/jobs/ai-1",
              },
            ]),
          },
        ],
      }),
      close: async () => {},
    };

    const result = await runChatTurn({
      sessionId: "sess-jobs-1",
      conversationId: conv.id,
      message: "Find AI Engineer jobs matching my resume",
      llmClient: mockClient,
      mcpConnector: async () => mockMcp,
    });

    expect(result.assistantMessage.routeTaken).toBe("mcp_jobs(2)");
    expect(result.assistantMessage.jobs).toHaveLength(1);
    expect(result.assistantMessage.jobs?.[0]?.score).toBeGreaterThan(70);
  });

  it("guides user through conversational resume upload prompt -> profile -> key skills follow-up", async () => {
    resetMemoryStoreForTests();
    clearAnswerCache();

    const conv = await createConversationForSession("sess-flow-1");

    // 1. User asks to review resume before uploading any resume
    const promptTurn = await runChatTurn({
      sessionId: "sess-flow-1",
      conversationId: conv.id,
      message: "Can you review my resume and suggest relevant job opportunities?",
    });
    expect(promptTurn.assistantMessage.routeTaken).toBe("resume_prompt");
    expect(promptTurn.assistantMessage.content.toLowerCase()).toContain(
      "upload your resume in pdf or word",
    );

    // 2. User uploads/loads redacted profile
    const profile = extractResumeProfileDeterministic(
      redactResumeText(SAMPLE_FICTIONAL_RESUME_TEXT).redactedText,
      true,
    );
    await saveSessionResumeProfile("sess-flow-1", profile, 5);

    // 3. User asks follow-up about key skills to highlight (works even in deterministic advisor mode)
    const followupTurn = await runChatTurn({
      sessionId: "sess-flow-1",
      conversationId: conv.id,
      message: "Can you also share the key skills I should highlight for these roles?",
    });
    expect(followupTurn.assistantMessage.routeTaken).toBe("resume_advisor");
    expect(followupTurn.assistantMessage.content).toContain("highlight");
    expect(followupTurn.assistantMessage.content).toContain("Python");
  });
});
