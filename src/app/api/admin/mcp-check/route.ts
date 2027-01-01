import { NextRequest, NextResponse } from "next/server";
import { isConfiguredValue } from "@/server/env";
import { isAdminRequest } from "@/server/guard/adminAuth";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import {
  defaultMcpConnector,
  filterAllowedDiscoveredTools,
} from "@/server/jobs/mcpClient";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  const mcpUrl = process.env.ALUMNX_MCP_URL;
  if (!isConfiguredValue(mcpUrl)) {
    return NextResponse.json(
      { ok: false, error: "ALUMNX_MCP_URL is not configured." },
      { status: 503 },
    );
  }

  const started = Date.now();
  try {
    const session = await defaultMcpConnector(mcpUrl);
    try {
      const listed = await session.listTools();
      const { allowed, blockedCount } = filterAllowedDiscoveredTools(listed.tools);
      return NextResponse.json({
        ok: true,
        latencyMs: Date.now() - started,
        discoveredTools: allowed.map((t) => t.name),
        blockedCount,
        postJobBlocked: true,
      });
    } finally {
      await session.close().catch(() => {});
    }
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : "MCP ping failed",
      },
      { status: 502 },
    );
  }
}
