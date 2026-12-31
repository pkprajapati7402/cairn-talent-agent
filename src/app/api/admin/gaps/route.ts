import { NextRequest, NextResponse } from "next/server";
import { isAdminRequest } from "@/server/guard/adminAuth";
import { runDefaultKbAudit } from "@/server/kb/audit";
import { listGroupedGapsAndAddenda } from "@/server/kb/gaps";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  const [{ groups, addenda }, audit] = await Promise.all([
    listGroupedGapsAndAddenda(),
    Promise.resolve(runDefaultKbAudit()),
  ]);

  return NextResponse.json({
    groups,
    addenda,
    audit,
  });
}
