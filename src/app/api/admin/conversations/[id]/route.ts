import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRedactedAdminConversationDetail } from "@/server/db/analyticsRepo";
import { isAdminRequest } from "@/server/guard/adminAuth";

export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const detail = await getRedactedAdminConversationDetail(id);
  if (!detail) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  return NextResponse.json(detail);
}
