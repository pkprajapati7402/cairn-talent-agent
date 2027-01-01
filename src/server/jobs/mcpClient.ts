import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { isConfiguredValue } from "@/server/env";
import type { ResumeProfile } from "@/server/resume/profile";

export const ALLOWED_MCP_TOOLS = new Set([
  "search_jobs_by_keyword",
  "search_jobs_by_resume",
]);

export const FORBIDDEN_MCP_TOOLS = new Set(["post_job"]);

export class ForbiddenMcpToolError extends Error {
  readonly toolName: string;

  constructor(toolName: string) {
    super(
      `MCP tool "${toolName}" is blocked by security policy. Only read-only job search tools are permitted.`,
    );
    this.name = "ForbiddenMcpToolError";
    this.toolName = toolName;
  }
}

export class McpUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "McpUnavailableError";
  }
}

export interface DiscoveredMcpTool {
  name: string;
  description?: string;
  inputSchema: {
    type: string;
    properties?: Record<string, object>;
    required?: string[];
  };
}

export interface RawJobListing {
  id: string;
  title: string;
  company: string;
  location: string;
  jobType?: string;
  skills: string[];
  description: string;
  url: string;
  postedAt?: string;
  sourceTool: "search_jobs_by_keyword" | "search_jobs_by_resume";
}

export interface McpSessionLike {
  listTools: () => Promise<{
    tools: Array<{
      name: string;
      description?: string;
      inputSchema: {
        type: string;
        properties?: Record<string, object>;
        required?: string[];
      };
    }>;
  }>;
  callTool: (params: {
    name: string;
    arguments?: Record<string, unknown>;
  }) => Promise<{
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  }>;
  close: () => Promise<void>;
}

export type McpConnector = (mcpUrl: string) => Promise<McpSessionLike>;

export function assertAllowedMcpTool(toolName: string): void {
  const normalized = toolName.trim();
  if (FORBIDDEN_MCP_TOOLS.has(normalized) || !ALLOWED_MCP_TOOLS.has(normalized)) {
    throw new ForbiddenMcpToolError(normalized);
  }
}

export function filterAllowedDiscoveredTools(
  tools: Array<{
    name: string;
    description?: string;
    inputSchema: {
      type: string;
      properties?: Record<string, object>;
      required?: string[];
    };
  }>,
): { allowed: DiscoveredMcpTool[]; blockedCount: number } {
  const allowed: DiscoveredMcpTool[] = [];
  let blockedCount = 0;

  for (const tool of tools) {
    if (ALLOWED_MCP_TOOLS.has(tool.name) && !FORBIDDEN_MCP_TOOLS.has(tool.name)) {
      allowed.push({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      });
    } else {
      blockedCount++;
    }
  }

  return { allowed, blockedCount };
}

export function buildArgumentsFromSchema(
  tool: DiscoveredMcpTool,
  values: { keyword?: string; resumeSummary?: string; skills?: string[] },
): Record<string, unknown> {
  const props = tool.inputSchema.properties ?? {};
  const propKeys = Object.keys(props);
  const args: Record<string, unknown> = {};

  if (tool.name === "search_jobs_by_keyword") {
    const keywordVal = (values.keyword ?? "").trim() || "AI Engineer";
    const preferredKeys = ["keyword", "query", "keywords", "search", "q", "term"];
    const targetKey =
      preferredKeys.find((k) => propKeys.includes(k)) ??
      tool.inputSchema.required?.[0] ??
      propKeys[0] ??
      "keyword";
    args[targetKey] = keywordVal;
    if (propKeys.includes("topN")) {
      args.topN = 15;
    }
    return args;
  }

  if (tool.name === "search_jobs_by_resume") {
    const resumeText =
      (values.resumeSummary ?? "").trim() ||
      `Skills: ${(values.skills ?? []).join(", ")}`;
    const preferredTextKeys = [
      "resume_text",
      "resume",
      "resumeText",
      "text",
      "content",
      "summary",
      "profile",
      "query",
    ];
    const skillsKey = ["skills", "skill_list"].find((k) => propKeys.includes(k));
    const textKey =
      preferredTextKeys.find((k) => propKeys.includes(k)) ??
      tool.inputSchema.required?.[0] ??
      propKeys[0] ??
      "resume";

    if (skillsKey && textKey === skillsKey && values.skills) {
      args[skillsKey] = values.skills;
    } else {
      args[textKey] = resumeText;
      if (skillsKey && values.skills && skillsKey !== textKey) {
        args[skillsKey] = values.skills;
      }
    }
    if (propKeys.includes("topN")) {
      args.topN = 15;
    }
    return args;
  }

  return args;
}

function sanitizePortalUrl(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) {
    return "https://alumnx.com/jobs";
  }
  const trimmed = raw.trim();
  const withProto =
    trimmed.startsWith("/")
      ? `https://alumnx.com${trimmed}`
      : trimmed;
  try {
    const u = new URL(withProto);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    // fallback below
  }
  return "https://alumnx.com/jobs";
}

function coerceJobObject(
  item: Record<string, unknown>,
  idx: number,
  sourceTool: RawJobListing["sourceTool"],
): RawJobListing {
  const rawSkills = item.skills ?? item.required_skills ?? item.tags ?? [];
  const skills = Array.isArray(rawSkills)
    ? rawSkills.map((s) => String(s).trim()).filter(Boolean)
    : typeof rawSkills === "string"
      ? rawSkills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const title = String(
    item.title ?? item.job_title ?? item.role ?? item.position ?? `Job Opening #${idx + 1}`,
  ).trim();
  const company = String(
    item.company ?? item.company_name ?? item.organization ?? "Alumnx Partner",
  ).trim();
  const location = String(
    item.location ?? item.city ?? item.work_mode ?? "Remote / India",
  ).trim();
  const description = String(
    item.description ?? item.summary ?? item.details ?? item.requirements ?? "",
  ).trim();
  const url = sanitizePortalUrl(
    item.url ?? item.link ?? item.job_url ?? item.apply_url ?? item.portal_url,
  );
  const id = String(item.id ?? item.job_id ?? item._id ?? `${sourceTool}-${idx}-${title.slice(0, 20)}`);

  return {
    id,
    title,
    company,
    location,
    jobType: item.job_type ? String(item.job_type) : item.type ? String(item.type) : undefined,
    skills,
    description,
    url,
    postedAt: item.posted_at ? String(item.posted_at) : undefined,
    sourceTool,
  };
}

function parseAlumnxMarkdownBlock(block: string): Record<string, unknown> | null {
  const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  const firstLine = lines[0] ?? "";
  const urlMatch = block.match(/https?:\/\/[^\s)]+/);
  const looksLikeJobEntry =
    Boolean(urlMatch) ||
    /^\d+\.\s+/.test(firstLine) ||
    (/\*\*[^*]+\*\*/.test(firstLine) && /engineer|developer|scientist|intern|analyst|architect/i.test(block));
  if (!looksLikeJobEntry) {
    return null;
  }

  const headerWithoutIndex = firstLine.replace(/^\d+\.\s*/, "").trim();
  let title = headerWithoutIndex.replace(/\*\*/g, "").trim();
  let company: string | undefined;

  const boldAtCompanyMatch = headerWithoutIndex.match(/^\*\*(.+?)\*\*\s+at\s+(.+)$/i);
  if (boldAtCompanyMatch?.[1] && boldAtCompanyMatch[2]) {
    title = boldAtCompanyMatch[1].trim();
    company = boldAtCompanyMatch[2].trim();
  } else {
    const plainAtCompanyMatch = headerWithoutIndex.replace(/\*\*/g, "").match(/^(.+?)\s+at\s+([^|]+)$/i);
    if (plainAtCompanyMatch?.[1] && plainAtCompanyMatch[2]) {
      title = plainAtCompanyMatch[1].trim();
      company = plainAtCompanyMatch[2].trim();
    }
  }

  let location: string | undefined;
  let mode: string | undefined;
  let skills: string[] | undefined;

  for (const line of lines.slice(1)) {
    if (/^Apply:/i.test(line)) continue;
    const segments = line.split("|").map((seg) => seg.trim()).filter(Boolean);
    const locationParts: string[] = [];

    for (const seg of segments) {
      const modeMatch = seg.match(/^Mode:\s*(.+)$/i);
      if (modeMatch?.[1]) {
        mode = modeMatch[1].trim();
        continue;
      }
      const locMatch = seg.match(/^Location:\s*(.+)$/i);
      if (locMatch?.[1]) {
        locationParts.push(locMatch[1].trim());
        continue;
      }
      const skillsMatch = seg.match(/^Skills:\s*(.+)$/i);
      if (skillsMatch?.[1]) {
        skills = skillsMatch[1]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        continue;
      }
      // Subsequent unprefixed pipe segments before Experience:/Skills: are multi-location continuations (e.g. "| Chennai, India | Mumbai, India")
      if (!/^(Experience|Mode|Skills|Apply):/i.test(seg) && locationParts.length > 0) {
        if (!locationParts.includes(seg) && seg !== "India") {
          locationParts.push(seg);
        } else if (seg === "India" && !locationParts[0]?.includes("India")) {
          locationParts.push(seg);
        }
      }
    }

    if (locationParts.length > 0) {
      location = locationParts.join(" · ");
    }
  }

  const jobUrl = urlMatch ? urlMatch[0] : "https://alumnx.com/jobs";
  const idMatch = jobUrl.match(/\/jobs\/([a-z0-9_-]+)/i);

  return {
    id: idMatch?.[1],
    title: title.slice(0, 120),
    company,
    location,
    job_type: mode,
    skills,
    description: lines.slice(1).join(" | "),
    url: jobUrl,
  };
}

export function normalizeMcpToolOutput(
  result: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  },
  sourceTool: RawJobListing["sourceTool"],
): RawJobListing[] {
  const candidates: Array<Record<string, unknown>> = [];

  const collectFromValue = (val: unknown) => {
    if (!val) return;
    if (Array.isArray(val)) {
      for (const el of val) {
        if (el && typeof el === "object" && !Array.isArray(el)) {
          candidates.push(el as Record<string, unknown>);
        }
      }
      return;
    }
    if (typeof val === "object") {
      const obj = val as Record<string, unknown>;
      for (const key of ["jobs", "results", "data", "items", "listings"]) {
        if (Array.isArray(obj[key])) {
          collectFromValue(obj[key]);
          return;
        }
      }
      if ("title" in obj || "job_title" in obj || "role" in obj) {
        candidates.push(obj);
      }
    }
  };

  if (result.structuredContent) {
    collectFromValue(result.structuredContent);
  }

  for (const part of result.content ?? []) {
    if (part.type === "text" && part.text) {
      try {
        const parsed = JSON.parse(part.text) as unknown;
        collectFromValue(parsed);
      } catch {
        // Parse Alumnx MCP markdown blocks (e.g. "1. **Title** at Company\n   Mode: ... | Location: ... | Skills: ...\n   Apply: https://...")
        const blocks = part.text
          .split(/\r?\n\r?\n/)
          .map((block) => block.trim())
          .filter(Boolean);
        for (const block of blocks) {
          const parsedBlock = parseAlumnxMarkdownBlock(block);
          if (parsedBlock) {
            candidates.push(parsedBlock);
          }
        }
      }
    }
  }

  return candidates.map((c, idx) => coerceJobObject(c, idx, sourceTool));
}

export async function defaultMcpConnector(mcpUrl: string): Promise<McpSessionLike> {
  const url = new URL(mcpUrl);

  const tryStreamable = async (): Promise<McpSessionLike> => {
    const client = new Client(
      { name: "cairn-alumnx-agent", version: "0.1.0" },
      { capabilities: {} },
    );
    const transport = new StreamableHTTPClientTransport(url);
    await client.connect(transport, { timeout: 12_000 });
    return client as unknown as McpSessionLike;
  };

  const trySse = async (): Promise<McpSessionLike> => {
    const client = new Client(
      { name: "cairn-alumnx-agent", version: "0.1.0" },
      { capabilities: {} },
    );
    const transport = new SSEClientTransport(url);
    await client.connect(transport, { timeout: 12_000 });
    return client as unknown as McpSessionLike;
  };

  try {
    return await tryStreamable();
  } catch {
    return await trySse();
  }
}

export async function callAlumnxJobsMcp(params: {
  mcpUrl?: string;
  toolName: string;
  keyword?: string;
  profile?: ResumeProfile;
  connector?: McpConnector;
}): Promise<{
  jobs: RawJobListing[];
  discoveredTools: DiscoveredMcpTool[];
  blockedToolCount: number;
}> {
  // Enforce allowlist before any network connection
  assertAllowedMcpTool(params.toolName);

  const mcpUrl = params.mcpUrl ?? process.env.ALUMNX_MCP_URL;
  if (!isConfiguredValue(mcpUrl)) {
    throw new McpUnavailableError(
      "ALUMNX_MCP_URL is not configured yet. Add your personal Alumnx Jobs MCP link to .env.local.",
    );
  }

  const connector = params.connector ?? defaultMcpConnector;
  let session: McpSessionLike;
  try {
    session = await connector(mcpUrl);
  } catch (err) {
    throw new McpUnavailableError(
      `Could not connect to Alumnx Jobs MCP server: ${
        err instanceof Error ? err.message : "connection failed"
      }`,
    );
  }

  try {
    const listed = await session.listTools();
    const { allowed, blockedCount } = filterAllowedDiscoveredTools(listed.tools);
    const targetTool = allowed.find((t) => t.name === params.toolName);
    if (!targetTool) {
      throw new McpUnavailableError(
        `MCP server did not advertise allowlisted tool "${params.toolName}".`,
      );
    }

    // Build redacted resume summary (skills/roles/experience only — never personal PII)
    const resumeSummary = params.profile
      ? [
          `Target Roles: ${params.profile.roles.join(", ")}`,
          `Experience Level: ${params.profile.experienceLevel}${
            params.profile.yearsExperience !== null
              ? ` (${params.profile.yearsExperience} years)`
              : ""
          }`,
          `Skills: ${params.profile.skills.join(", ")}`,
          params.profile.domains.length > 0
            ? `Domains: ${params.profile.domains.join(", ")}`
            : "",
          `Summary: ${params.profile.summary}`,
        ]
          .filter(Boolean)
          .join("\n")
      : undefined;

    const args = buildArgumentsFromSchema(targetTool, {
      keyword: params.keyword,
      resumeSummary,
      skills: params.profile?.skills,
    });

    const result = await session.callTool({
      name: targetTool.name,
      arguments: args,
    });

    if (result.isError) {
      throw new McpUnavailableError(
        `Alumnx Jobs MCP tool "${targetTool.name}" returned an error.`,
      );
    }

    const jobs = normalizeMcpToolOutput(
      result,
      targetTool.name as RawJobListing["sourceTool"],
    );

    return {
      jobs,
      discoveredTools: allowed,
      blockedToolCount: blockedCount,
    };
  } finally {
    await session.close().catch(() => {});
  }
}
