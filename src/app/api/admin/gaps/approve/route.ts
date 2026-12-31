import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminRequest } from "@/server/guard/adminAuth";
import { isSameOriginWrite } from "@/server/guard/rateLimit";
import { approveGapAddendum } from "@/server/kb/gaps";

export const dynamic = "force-dynamic";

const approveSchema = z.object({
  question: z.string().trim().min(3).max(500),
  answer: z.string().trim().min(5).max(3000),
  gapIds: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  if (!isSameOriginWrite(req)) {
    return NextResponse.json({ error: "Cross-origin write rejected" }, { status: 403 });
  }
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid addendum payload" },
      { status: 400 },
    );
  }

  const result = await approveGapAddendum(parsed.data);
  return NextResponse.json({
    ok: true,
    ...result,
  });
}
